"""Blender 后台静帧工作进程。只接收工作台生成的本地任务目录。"""
import json
import math
from pathlib import Path
import sys
import os
import bpy
from mathutils import Vector, Matrix

job = Path(sys.argv[sys.argv.index('--')+1]).resolve()
sys.path.insert(0, str(Path(os.environ['LL3D_PBR_DIR'])/'scripts'))
import pbr_skill as pf
sys.path.insert(0,str(Path(__file__).resolve().parent))
from hy3d_shape import prepare, check_lift
import numpy as np

def save(name, data):
    tmp = job/(name+'.tmp')
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2, default=str), encoding='utf8')
    tmp.replace(job/name)

def progress(step):
    save('step.json', {'step':step})
    print('LL3D:', step, flush=True)

def bounds(objects):
    return [ob.matrix_world @ Vector(c) for ob in objects for c in ob.bound_box]

def light(name, loc, energy, width, height, target):
    data = bpy.data.lights.new(name, 'AREA')
    data.shape = 'RECTANGLE'
    data.energy, data.size, data.size_y = energy, width, height
    ob = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(ob)
    ob.location = loc
    ob.rotation_euler = (target-ob.location).to_track_quat('-Z', 'Y').to_euler()

def material(name, color, rough, metallic=0, coat=0, transmission=0):
    mat = bpy.data.materials.new(name)
    # 新建的 4.5 材质需显式初始化节点树，5.x 已自带节点树。
    if mat.node_tree is None:
        mat.use_nodes = True
    mat.use_fake_user=True
    inp = mat.node_tree.nodes.get('Principled BSDF').inputs
    inp['Base Color'].default_value = (*color,1)
    for slot, val in [('Roughness',rough),('Metallic',metallic),('Coat Weight',coat),
                      ('Transmission Weight',transmission)]:
        inp[slot].default_value = val
    return mat

def clay_finish(mat,rgb,detail):
    # Clay colour and relief vary together at submillimetre scale. No image
    # projection: the same grain continues around the back and the inner wall.
    nt=mat.node_tree
    shader=next(n for n in nt.nodes if n.type=='BSDF_PRINCIPLED')
    def node(kind,label,x,y):
        n=nt.nodes.new('ShaderNode'+kind)
        n.label=label;n.location=(x,y)
        return n
    coords=node('TexCoord','局部坐标 · 米',-1450,1000)
    def noise(size,y):
        n=node('TexNoise',str(size)+' mm',-1200,y)
        n.inputs['Scale'].default_value=1000/size
        n.inputs['Detail'].default_value=2.3
        n.inputs['Roughness'].default_value=.62
        nt.links.new(coords.outputs['Object'],n.inputs['Vector'])
        return n.outputs['Fac']
    grain=noise(.53,1130)
    coarse=noise(2.0,710)
    ramp=node('ValToRGB','紫砂 · 颗粒层次',-910,1150)
    cr=ramp.color_ramp
    cr.elements.remove(cr.elements[1])
    for i,(x,mul) in enumerate([(.26,.28),(.405,.73),(.52,1.02),(.665,1.35),(.74,1.85)]):
        el=cr.elements.new(x) if i else cr.elements[0]
        el.position=x
        el.color=(*[min(.83,c*mul) for c in rgb],1)
    nt.links.new(grain,ramp.inputs[0])
    flecks=node('ValToRGB','矿物色差',-905,740)
    for e,pos,val in zip(flecks.color_ramp.elements,[.235,.37],[.22,1]):
        e.position=pos;e.color=(val,val,val,1)
    nt.links.new(coarse,flecks.inputs[0])
    mix=node('Mix','颗粒与矿物',-550,1000)
    mix.data_type='RGBA';mix.blend_type='MULTIPLY'
    ports={i.identifier:i for i in mix.inputs}
    ports['Factor_Float'].default_value=.90
    nt.links.new(ramp.outputs[0],ports['A_Color'])
    nt.links.new(flecks.outputs[0],ports['B_Color'])
    nt.links.new(next(p for p in mix.outputs if p.type=='RGBA'),shader.inputs['Base Color'])
    bump=node('Bump','未上釉的细粒肌理',-400,500)
    bump.inputs['Strength'].default_value=detail
    bump.inputs['Distance'].default_value=.000095
    nt.links.new(grain,bump.inputs['Height'])
    nt.links.new(bump.outputs[0],shader.inputs['Normal'])
    shader.inputs['Specular IOR Level'].default_value=.29


def analyze(photo):
    boxes={'main':[.31,.31,.69,.69],'middle':[.39,.45,.61,.64],
           'left':[.29,.49,.40,.65],'right':[.60,.49,.71,.65],
           'lower':[.40,.63,.60,.77]}
    samples=pf.photo(photo,regions=boxes)['measurements']
    good=[x for x in samples.values() if x.get('usable') and x.get('midtone_hex')]
    if not good:return samples['main'],samples
    colors=np.array([[int(m['midtone_hex'][i:i+2],16) for i in (1,3,5)] for m in good])
    mid=np.median(colors,axis=0)
    main=good[int(np.argmin(np.linalg.norm(colors-mid,axis=1)))]
    return main,samples


def export_parts(scene,models,mat,rgb):
    # Interchange file has portable PBR factors. Full procedural shader stays in Blender.
    proxy=material('PBR',rgb,mat.node_tree.nodes.get('Principled BSDF').inputs['Roughness'].default_value)
    proxy.use_fake_user=False
    bsdf=next(n for n in proxy.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    src=next(n for n in mat.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    for k in ('Metallic','Transmission Weight','Coat Weight'):
        bsdf.inputs[k].default_value=src.inputs[k].default_value
    bpy.ops.object.select_all(action='DESELECT')
    original=[]
    for ob in models:
        original.append(ob.data.materials[0])
        ob.data.materials[0]=proxy
        ob.select_set(True)
    bpy.context.view_layer.objects.active=models[0]
    bpy.ops.export_scene.gltf(filepath=str(job/'parts.glb'),export_format='GLB',
        use_selection=True,export_extras=True,export_animations=False,export_texcoords=False)
    for ob,original_mat in zip(models,original):ob.data.materials[0]=original_mat
    bpy.data.materials.remove(proxy)


def build():
    params = json.loads((job/'settings.json').read_text(encoding='utf8'))
    progress('import')
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(job/'white.glb'))
    scene = bpy.context.scene
    scene.frame_set(1)
    models = [ob for ob in scene.objects if ob.type=='MESH' and len(ob.data.polygons)]
    if not models:
        raise ValueError('Empty geometry')
    # Bake hierarchy transforms on copies of the imported mesh. No source changes.
    for ob in list(scene.objects):
        if ob.type in ('LIGHT','CAMERA'):
            bpy.data.objects.remove(ob, do_unlink=True)
    matrices = [o.matrix_world.copy() for o in models]
    for ob, matrix in zip(models, matrices):
        if ob.data.users>1:
            ob.data = ob.data.copy()
        ob.parent = None
        ob.animation_data_clear()
        ob.data.transform(matrix)
        if matrix.to_3x3().determinant()<0:
            ob.data.flip_normals()
        ob.matrix_world = Matrix.Identity(4)
        ob.data.materials.clear()
        ob.data.update()
    bpy.context.view_layer.update()
    pts = bounds(models)
    lo, hi = (Vector([fn(p[i] for p in pts) for i in range(3)]) for fn in (min,max))
    span = max(hi-lo)
    if not math.isfinite(span) or span<=0:
        raise ValueError('Invalid bounds')
    scale = params['size']/1000
    center = (lo+hi)/2
    center.z = lo.z
    for obj in models:
        obj.data.transform(Matrix.Scale(scale/span,4) @ Matrix.Translation(-center))
        obj.data.update()
    bpy.context.view_layer.update()
    progress('repair')
    geometry=prepare(models,params.get('generated',True))
    print('geometry',geometry,flush=True)
    progress('material')
    audit = pf.inspect()
    uv = pf.fix_uv(mode='auto', shading_hygiene=True)
    sample,samples=analyze(job/'input.jpg')
    color = params['color'] or sample.get('midtone_hex') or '#cccccc'
    def linear(v):
        return v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4
    rgb = [linear(int(color[i:i+2],16)/255) for i in (1,3,5)]
    kind = params['finish']
    if kind == 'auto':
        r,g,b=rgb
        # Reddish earthy midtones + round vessel + measurable local texture.
        signal=max(x.get('gradient_p75') or 0 for x in samples.values())
        if geometry['split'] and r>1.35*g and g>1.15*b and r<.66 and signal>1:
            kind='clay'
        else:
            gloss=sum(x.get('surface_finish_hint','').startswith(('glossy','clearcoat')) for x in samples.values())
            kind='coat' if gloss>=3 else 'matte'
    # Roughness, metalness, clear coat, transmission.
    types = {'clay':(.51,0,0,0),'metal':(.28,1,.05,0),'coat':(.29,0,.55,0),'matte':(.51,0,0,0),
             'ceramic':(.21,0,.29,0),'glass':(.065,0,0,1),'rubber':(.69,0,0,0)}
    if kind not in ('metal','glass'):
        rgb = [min(.84,max(.005,v)) for v in rgb]
    if kind=='clay' and not params['color']:
        # Display midtones include key light; estimate diffuse reflectance.
        rgb=[v*f for v,f in zip(rgb,(.96,.84,.74))]
    mat = material('产品 · '+kind, rgb, *types[kind])
    if kind=='clay':
        clay_finish(mat,rgb,.385)
    for obj in models:
        obj.data.materials.append(mat)
    micro = pf.apply_factory_micro(mat, part_size_m=scale,
        bevel_radius_m=min(.0001,.00055*scale),
        roughness_delta=.009 if kind=='glass' else .025,
        micro_grain_um=5 if kind in ('matte','rubber') else 0,
        ao_cavity_darkening=0 if kind=='glass' else .12)
    if micro['status']!='applied':
        raise RuntimeError('No material nodes created')
    if geometry['split']:
        lid=bpy.data.objects['Lid']
        lidmat=mat.copy()
        lidmat.name='壶盖 · '+kind
        lidmat.use_fake_user=True
        lid.data.materials[0]=lidmat
        geometry['liftCheck']=check_lift(models[0],lid)
    export_parts(scene,models,mat,rgb)
    pts = bounds(models)
    target = Vector((0,0,max(p.z for p in pts)/2))
    cam = bpy.data.objects.new('产品主机位',bpy.data.cameras.new('产品主机位'))
    scene.collection.objects.link(cam)
    scene.camera = cam
    cam.data.type = 'ORTHO'
    cam.data.clip_start = scale*.01
    cam.location = target+Vector((.95,-4.15,1.04))*scale
    cam.rotation_euler = (target-cam.location).to_track_quat('-Z','Y').to_euler()
    bpy.context.view_layer.update()
    view = cam.matrix_world.inverted()
    def frame_scene():
        coords=np.vstack([np.asarray([tuple(corner) for corner in ob.bound_box]) @
              np.array((cam.matrix_world.inverted()@ob.matrix_world).to_3x3()).T+
              np.array((cam.matrix_world.inverted()@ob.matrix_world).translation) for ob in models])
        low=coords.min(0);high=coords.max(0)
        cam.data.ortho_scale=1.145*max((high-low)[:2])
        cam.location+=cam.rotation_euler.to_matrix()@Vector(((high[0]+low[0])/2,(high[1]+low[1])/2,0))
        bpy.context.view_layer.update()
    frame_scene()
    for name, pos, watt, w, h in [
        ('主柔光',(-1.4,-1.5,2.1),92,1.6,2.6), ('轮廓光',(.7,1,1.6),75,.55,1.7),
        ('侧反射',(1.7,-.55,1.1),33,.48,2.4)]:
        light(name,Vector(pos)*scale,watt*scale**2,w*scale,h*scale,target)
    scene.world = bpy.data.worlds.new('柔光棚')
    scene.world.color = (.46,.49,.55)
    bpy.ops.mesh.primitive_plane_add(size=100*scale, location=(0,0,-scale*.0001))
    bpy.context.object.data.materials.append(material('无缝台面',(.76,.78,.82),.67))
    if kind=='clay':
        scene.world.color=(.115,.106,.101)
        scene.view_settings.view_transform='Standard'
        for lamp in [o for o in scene.objects if o.type=='LIGHT']:
            lamp.data.energy*=.39 if lamp.name=='主柔光' else .23
            if lamp.name=='主柔光':
                lamp.location=Vector((-.85,-1.85,1.65))*scale
                lamp.rotation_euler=(target-lamp.location).to_track_quat('-Z','Y').to_euler()
                lamp.data.size=scale*1.25
        light('陶土掠光',Vector((1.25,-1.25,1.05))*scale,15*scale**2,scale*.8,scale*.52,target)
        bpy.data.objects['陶土掠光'].visible_diffuse=False
        floor=bpy.context.object
        ground=next(n for n in floor.data.materials[0].node_tree.nodes if n.type=='BSDF_PRINCIPLED')
        ground.inputs['Base Color'].default_value=(.76,.72,.68,1)
        ground.inputs['Emission Color'].default_value=(.64,.61,.56,1)
        ground.inputs['Emission Strength'].default_value=.56
        floor.visible_diffuse=False
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.use_denoising = True
    scene.cycles.samples = 112
    if kind=='clay':
        scene.cycles.use_adaptive_sampling=True
        scene.cycles.adaptive_threshold=.035
        scene.cycles.adaptive_min_samples=16
    scene.render.resolution_percentage = 100
    scene.render.resolution_x = scene.render.resolution_y = params['resolution']
    scene.render.image_settings.file_format='PNG'
    scene.render.filepath='//render.png'
    scene.render.use_persistent_data=True
    report = dict(blender=bpy.app.version_string,skill='lizi-pbr-skill',
        meshes=audit['mesh_count'],uv=uv['processed'],surface=kind,color=color,linearRgb=rgb,
        colorSource='手动' if params['color'] else '多区取样' if sample.get('midtone_hex') else '中性灰',
        photo=sample,samples=samples,geometry=geometry,micro=micro,lint=pf.lint(),settings=params)
    save('report.json',report)
    if report['lint']['status']!='PASS':
        raise RuntimeError('Material check failed')
    pf.pack()
    bpy.ops.wm.save_as_mainfile(filepath=str(job/'scene.blend'))
    bpy.ops.wm.open_mainfile(filepath=str(job/'scene.blend'),load_ui=False,use_scripts=False)
    report['packed']=pf.lint(check_packed=True)
    save('report.json',report)
    if report['packed']['status']!='PASS':
        raise RuntimeError('Packed file check failed')
    scene=bpy.context.scene
    cam=scene.camera
    models=[ob for ob in scene.objects if ob.type=='MESH' and ob.data.materials and ob.data.materials[0].name!='无缝台面']
    outputs=[('preview',384,48),('render',params['resolution'],112)]
    if geometry['split']:outputs.append(('open',min(768,params['resolution']),112))
    for name, size, samples in outputs:
        if name=='open':
            lid=scene.objects['Lid']
            lift=lid['lift_m']
            lid.location.z+=lift
            lid.location.x-=.14*scale
            lid.rotation_euler.y=-.16
            cam.location=target+Vector((1.55,-3.5,2.24))*scale
            cam.rotation_euler=(target-cam.location).to_track_quat('-Z','Y').to_euler()
            bpy.context.view_layer.update()
            frame_scene()
        progress(name)
        scene.cycles.samples=samples
        scene.render.resolution_x=scene.render.resolution_y=size
        scene.render.filepath=str(job/(name+'-part.png'))
        bpy.ops.render.render(write_still=True)
        (job/(name+'-part.png')).replace(job/(name+'.png'))
    progress('complete')

build()
