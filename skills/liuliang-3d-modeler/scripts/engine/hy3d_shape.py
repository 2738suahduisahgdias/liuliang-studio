"""Local geometry cleanup and shape-based separation, in Blender scene units."""
import bpy, bmesh, math
import numpy as np
from mathutils import Matrix


def vertices(mesh):
    buf=np.empty(len(mesh.vertices)*3,np.float32)
    mesh.vertices.foreach_get('co',buf)
    return buf.reshape(-1,3).astype(float)


def denoise(mesh, dense=True):
    # Isolated high curvature on a smooth face is unlike a long, coherent crease.
    # Limit updates to small neighborhoods, preserve boundary vertices.
    a=vertices(mesh)
    if len(a)<1500 or not dense:
        return 0
    edges=np.empty(2*len(mesh.edges),np.int32)
    mesh.edges.foreach_get('vertices',edges)
    ix=edges.reshape(-1,2)
    i,j=edges,ix[:,::-1].reshape(-1)
    n=len(a)
    lengths=np.linalg.norm(a[i]-a[j],axis=1)
    spacing=max(np.median(lengths),1e-8)
    weights=1/np.maximum(lengths,spacing*.35)
    total=np.maximum(np.bincount(i,weights,minlength=n),1e-8)
    def average(x):
        return np.stack([np.bincount(i,weights*v[j],minlength=n)/total for v in x.T],axis=1)
    normals=np.empty(n*3,np.float32)
    mesh.vertices.foreach_get('normal',normals)
    normals=normals.reshape(-1,3).astype(float)
    rough=np.linalg.norm(normals-average(normals),axis=1)
    skip=(np.bincount(i,minlength=n)<3)|(rough>.4)
    work=a.copy()
    for _ in range(4):
        delta=average(work)-work
        work+=normals*(delta*normals).sum(1)[:,None]*np.where(skip,0,.52)[:,None]
    mesh.vertices.foreach_set('co',work.astype('f').ravel())
    mesh.update()
    return int((np.linalg.norm(work-a,axis=1)>spacing*.08).sum())


def fit_circle(xy):
    if len(xy)<18:return None
    sel=xy
    for _ in range(3):
        x,y,c=np.linalg.lstsq(np.c_[2*sel,np.ones(len(sel))],(sel**2).sum(1),rcond=None)[0]
        r=np.linalg.norm(xy-[x,y],axis=1)
        med=np.median(r)
        err=np.abs(r-med)
        sel=xy[err<=max(.005,1.5*np.median(err))]
        if len(sel)<10:return None
    return np.array([x,y]),med,np.median(err)


def detect(v):
    # Work in units of object height. Search from the top down for a central
    # finial, a flat circular shelf, and a cylindrical band narrower than the body.
    z=v[:,2]
    top=v[z>.915,:2]
    if len(top)<45:return
    center=(np.quantile(top,.02,axis=0)+np.quantile(top,.98,axis=0))*.5
    r=np.linalg.norm(v[:,:2]-center,axis=1)
    body=np.median(r[(z>.27)&(z<.55)])
    knob=np.percentile(r[z>.915],90)
    if not (.19<body<1.7 and .042*body<knob<.39*body):return
    # Approximate radial profile away from the handle and pouring lip.
    az=np.arctan2(v[:,1]-center[1],v[:,0]-center[0])
    belt=(z>.3)&(z<.59)&(abs(np.sin(az))>.58)
    if not np.any(belt):return
    body=np.median(r[belt])
    if np.percentile(abs(r[belt]-body),70)>.15*body:return
    high=(z>.55)&(z<.94)&(r>max(knob*1.55,body*.32))&(r<.88*body)
    if high.sum()<100:return
    crown=np.percentile(z[high],98)
    rim=(abs(z-crown)<.04)&(r<.91*body)&(r>body*.32)
    if rim.sum()<120:return
    rad=np.percentile(r[rim],85)
    ring=rim & (np.abs(r-rad)<rad*.065)
    if ring.sum()<65:return
    result=fit_circle(v[ring,:2])
    if result is None:return
    origin,rad,error=result
    if np.linalg.norm(origin-center)>.115*body or error>rad*.035:return
    center=origin
    r=np.linalg.norm(v[:,:2]-center,axis=1)
    ang=np.arctan2(v[:,1]-center[1],v[:,0]-center[0])
    inner=(abs(r-rad)<.052*rad)&(z>.5)&(z<crown+.025)
    if not .32<rad/body<.92:return
    # Find the strongest narrow ring of vertices below the lip. Per-sector
    # occupancy prevents a single detailed patch from masquerading as a rim.
    heights=np.arange(crown-.115,crown-.026,.003)
    scores=[]
    for h in heights:
        band=inner&(abs(z-h)<.009)
        counts=np.histogram(ang[band],bins=32,range=(-np.pi,np.pi))[0]
        scores.append(np.minimum(counts,250).sum()*(counts>0).mean())
    seam=float(heights[np.argmax(scores)])
    if max(scores)<50:return
    def coverage(h):
        m=(abs(r-rad)<rad*.065)&(abs(z-h)<.012)
        return np.count_nonzero(np.histogram(ang[m],bins=24,range=(-np.pi,np.pi))[0])
    # Cut on the clean neck under the seam, away from the side appendages.
    cut=None
    for h in np.arange(seam-.025,seam-.006,.003):
        close=abs(z-h)<.009
        if coverage(h)>=19 and not np.any(close & (r>rad*1.09)&(r<rad*1.27)):
            cut=float(h);break
    if cut is None or np.any((z>cut)&(r>rad*1.085)&(r<rad*1.22)):return
    if not .04<1-crown<.32:return
    return center,rad,seam,cut,crown,knob,body


def regularize(mesh,v,center,h,cut,body):
    # Fit a robust radial surface below the shoulder. Leave protruding handle
    # and spout intact; suppress short inward/outward deviations on smooth belts.
    radius=np.linalg.norm(v[:,:2]-center,axis=1)
    z=v[:,2]
    levels=np.arange(.03,cut-.045,.006)
    profile=[]
    for level in levels:
        rr=radius[(abs(z-level)<.009)&(radius<body*1.085)]
        profile.append(np.median(rr) if len(rr)>=16 else np.nan)
    profile=np.array(profile)
    good=np.isfinite(profile)
    if good.sum()<25:return {}
    profile=np.interp(levels,levels[good],profile[good])
    # Smooth the fitted profile over a wider interval to avoid horizontal
    # ripples from the discrete, non-uniform vertex sampling.
    kernel=np.exp(-.5*(np.arange(-12,13)/4.0)**2)
    profile=np.convolve(np.pad(profile,12,mode='edge'),kernel/kernel.sum(),'valid')
    target=np.interp(z,levels,profile)
    err=radius-target
    mask=(z>.075)&(z<cut-.105)&(abs(err)<body*.05)
    if mask.sum()<200:return {}
    before=np.abs(err[mask])
    # Dimple walls may fold back on themselves. Redistribute their vertices
    # tangentially before fitting the radius, otherwise inverted faces remain.
    edges=np.empty(len(mesh.edges)*2,np.int32)
    mesh.edges.foreach_get('vertices',edges)
    i,j=edges,edges.reshape(-1,2)[:,::-1].reshape(-1)
    counts=np.maximum(np.bincount(i,minlength=len(v)),1)
    def weight(x):
        return np.clip((x-.042)/.058,0,1)*np.clip((cut-.049-x)/.065,0,1)
    w=weight(z)*np.clip((body*.102-abs(err))/(body*.048),0,1)
    for _ in range(22):
        avg=np.stack([np.bincount(i,weights=a[j],minlength=len(v))/counts for a in v.T],axis=1)
        v+=(avg-v)*(.65*w[:,None])
    z=v[:,2]
    radius=np.linalg.norm(v[:,:2]-center,axis=1)
    target=np.interp(z,levels,profile)
    err=radius-target
    w=weight(z)*np.clip((body*.079-abs(err))/(body*.036),0,1)
    v[:,:2]-=(v[:,:2]-center)*(err*w*.995/np.maximum(radius,1e-8))[:,None]
    mesh.vertices.foreach_set('co',(v*h).astype('f').ravel())
    mesh.update()
    after=np.abs(np.linalg.norm(v[mask,:2]-center,axis=1)-target[mask])
    return {'beltVertices':int(mask.sum()),'radialP95mm':[round(float(np.percentile(a,95)*h*1000),4) for a in (before,after)]}


def separate_lid(obj,params,h,v):
    center,rad,seam,cut,crown,knob,body=params
    m=obj.data
    bm=bmesh.new()
    bm.from_mesh(m)
    def inside(vert):
        return math.hypot(vert.co.x/h-center[0],vert.co.y/h-center[1])<rad*1.15
    faces=[f for f in bm.faces if any(p.co.z>=h*(cut-.015) and inside(p) for p in f.verts)]
    region=set(faces)
    for face in faces:
        region.update(face.edges);region.update(face.verts)
    res=bmesh.ops.bisect_plane(bm,geom=list(region),dist=h*1e-6,plane_co=(0,0,h*cut),plane_no=(0,0,1))
    remove=[p for p in bm.verts if p.co.z>h*(cut+1e-5) and inside(p)]
    bmesh.ops.delete(bm,geom=remove,context='VERTS')
    edge=[e for e in bm.edges if e.is_boundary and all(abs(p.co.z/h-cut)<.0001 and inside(p) for p in e.verts)]
    ring=set(p for e in edge for p in e.verts)
    if len(edge)<30 or len(ring)!=len(edge):
        bm.free();return
    adj={p:[] for p in ring}
    for e in edge:
        a,b=e.verts;adj[a].append(b);adj[b].append(a)
    if any(len(x)!=2 for x in adj.values()):
        bm.free();return
    first=next(iter(ring));loop=[first]
    for _ in range(len(ring)-1):
        nxt=next(q for q in adj[loop[-1]] if len(loop)==1 or q!=loop[-2])
        if nxt==first:bm.free();return
        loop.append(nxt)
    radii=np.array([math.hypot(p.co.x/h-center[0],p.co.y/h-center[1]) for p in loop])
    if np.max(abs(radii-rad))>rad*.1:
        bm.free();return
    angles=np.unwrap([math.atan2(p.co.y/h-center[1],p.co.x/h-center[0]) for p in loop])
    if abs(angles[-1]-angles[0])<5.85:
        bm.free();return
    # Make the artificial inner wall a solid with an annular seat. Closing
    # both halves with discs would leave a false solid surface beneath the lid.
    def section(bm,previous,angles,profile):
        for radius,z in profile:
            row=[bm.verts.new(((center[0]+radius*math.cos(a))*h,(center[1]+radius*math.sin(a))*h,z*h)) for a in angles]
            if previous:
                for k in range(len(row)):
                    bm.faces.new([previous[k-1],previous[k],row[k],row[k-1]])
            else:bm.faces.new(row[::-1])
            previous=row
        bm.faces.new(previous)
    def finish(bm,mesh):
        bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
        nonmanifold=sum(not e.is_manifold for e in bm.edges)
        if bm.calc_volume(signed=True)<0:
            bmesh.ops.reverse_faces(bm,faces=list(bm.faces))
        bm.to_mesh(mesh);bm.free();mesh.update()
        mesh.polygons.foreach_set('use_smooth',np.ones(len(mesh.polygons),dtype=bool))
        return nonmanifold
    rim=rad*.905
    lip=seam-.003
    wall=[(rad,lip-.008),(rad*.996,lip-.003),(rad*.985,lip),(rim+.01,lip),
          (rim+.002,lip-.002),(rim,lip-.008),(rim,cut-.012)]
    for level in np.linspace(cut-.055,.095,34):
        z=v[:,2]
        R=np.linalg.norm(v[abs(z-level)<.015,:2]-center,axis=1)
        if len(R)<10:continue
        inner=min(np.percentile(R,20)*.89,body*.87)
        wall.append((min(inner,rim+(cut-level)*1.4),level))
    wall.extend([(rad*.64,.082),(rad*.54,.078),(rad*.24,.078)])
    section(bm,loop,angles,wall)
    body_edges=finish(bm,m)
    obj.name='Body'
    # Disk edge and foot are fitted to the measured neck; sample the top
    # finial's radial profile directly from the generated geometry.
    lower=seam+.003
    top=crown-.012
    foot=rim-.009
    profile=[(.45*rad,lower-.003),(foot-.025,lower-.003),(foot-.024,lower-.034),
             (foot-.019,lower-.039),(foot-.005,lower-.039),(foot,lower-.035),(foot,lower),
             (rad-.009,lower),(rad-.003,lower+.002),(rad,lower+.006),
             (rad,top-.007),(rad-.003,top-.002),(rad-.009,top),
             (.75*rad,crown-.004),(.48*rad,crown),(.34*rad,crown+.003)]
    r=np.linalg.norm(v[:,:2]-center,axis=1)
    for t in np.linspace(crown+.006,.998,26):
        arr=r[(abs(v[:,2]-t)<.005)&(r<knob*1.36)]
        if len(arr)>5:profile.append((np.median(arr),t))
    profile.append((.19*knob,1.0))
    lidmesh=bpy.data.meshes.new('Lid')
    lid=bpy.data.objects.new('Lid',lidmesh)
    bpy.context.scene.collection.objects.link(lid)
    bm=bmesh.new()
    section(bm,None,np.linspace(0,math.tau,144,endpoint=False),profile)
    lid_edges=finish(bm,lidmesh)
    lid.location=(*list(center*h),h*seam)
    for p in lidmesh.vertices:p.co-=lid.location
    lidmesh.update()
    lid['part']='Lid'
    lid['lift_m']=float(h*.39)
    obj['part']='Body'
    return lid,dict(method='circular-neck-fit',seamHeightRatio=round(seam,4),
            knobRadiusMm=round(knob*h*1000,3),mouthDiameterMm=round(rim*h*2000,2),
            liftMm=round(h*390,2),nonmanifoldEdges=[body_edges,lid_edges],
            inferred='拟合盖沿、盖底、壶口和内壁，尺寸仅用于展示')


def prepare(models,source):
    report={'originalObjects':len(models),'split':False}
    # Split existing disconnected shells on fused imports before inferring a cut.
    if len(models)==1 and len(models[0].data.polygons)<450000:
        bpy.ops.object.select_all(action='DESELECT')
        ob=models[0]
        ob.select_set(True);bpy.context.view_layer.objects.active=ob
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.mesh.separate(type='LOOSE')
        bpy.ops.object.mode_set(mode='OBJECT')
        models[:]=sorted([o for o in bpy.context.scene.objects if o.type=='MESH' and len(o.data.polygons)],key=lambda o:-len(o.data.polygons))
    main=models[0]
    report['islands']=len(models)
    if not source:
        return report
    v=vertices(main.data)
    h=np.ptp(v[:,2])
    if h<=1e-6 or len(v)<1500:return report
    v/=h
    params=detect(v)
    if params is not None:
        center,rad,seam,cut,crown,knob,body=params
        report.update(regularize(main.data,v,center,h,cut,body))
        result=separate_lid(main,params,h,v)
        if result:
            lid,detail=result
            models.append(lid)
            report.update(detail,split=True)
    report['smoothedVertices']=denoise(main.data)
    bpy.context.view_layer.update()
    return report


def check_lift(body,lid):
    """Sample the vertical travel in world coordinates, leaving scene transforms intact."""
    from mathutils.bvhtree import BVHTree
    def world(ob):
        bm=bmesh.new()
        bm.from_mesh(ob.data)
        bm.transform(ob.matrix_world)
        return bm
    fixed=world(body)
    moving=world(lid)
    try:
        target=BVHTree.FromBMesh(fixed)
        step=lid['lift_m']/10
        hits=[]
        for _ in range(11):
            hits.append(len(target.overlap(BVHTree.FromBMesh(moving))))
            moving.transform(Matrix.Translation((0,0,step)))
        return {'samples':len(hits),'intersections':hits}
    finally:
        fixed.free()
        moving.free()
