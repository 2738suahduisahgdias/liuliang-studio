"""Local, shot-level expression and framing checks. Never identify a person or save pixels."""
import hashlib
import json
import os
from pathlib import Path
import platform
import subprocess
import tempfile
import threading

import numpy as np

_SRC = Path(__file__).with_name('FaceReview.m')
_LOCK = threading.Lock()


def _observations(batch):
    import mediapipe as mp
    rows=[]
    with mp.solutions.face_mesh.FaceMesh(static_image_mode=True,max_num_faces=6,min_detection_confidence=.7) as mesh, mp.solutions.face_detection.FaceDetection(min_detection_confidence=.7) as detector:
        for image in batch:
            hits=[]
            rgb=np.ascontiguousarray(image[:,:,:3])
            boxes=[(d.location_data.relative_bounding_box,d.score[0]) for d in detector.process(rgb).detections or []]
            for face in mesh.process(rgb).multi_face_landmarks or []:
                pts=face.landmark
                xs=[p.x for p in pts];ys=[p.y for p in pts]
                w=max(xs)-min(xs);h=max(ys)-min(ys)
                if min(w,h)<=0:continue
                cx,cy=min(xs)+w/2,min(ys)+h/2
                matches=[((b.xmin+b.width/2-cx)**2+(b.ymin+b.height/2-cy)**2,i)
                         for i,(b,_) in enumerate(boxes) if b.xmin<=cx<=b.xmin+b.width and b.ymin<=cy<=b.ymin+b.height]
                if not matches:continue
                _,score=boxes.pop(min(matches)[1])
                def gap(a,b,c,d):
                    return abs(pts[a].y-pts[b].y)/max(.00001,abs(pts[c].x-pts[d].x))
                hits.append(dict(x=min(xs),y=min(ys),w=w,h=h,eye1=gap(159,145,33,133),eye2=gap(386,374,362,263),
                    yaw=2*(pts[1].x-min(xs))/w-1,mouth=gap(13,14,61,291),confidence=score))
            rows.append(hits)
    return rows

def _center(f):
    return f['x'] + .5*f['w'], f['y'] + .5*f['h']


def _match(f, others):
    # Only adjacent detections and their sizes, never a face embedding or identity.
    x, y = _center(f)
    def distance(g):
        a, b = _center(g)
        return ((a-x)/f['w'])**2 + ((b-y)/f['h'])**2
    fits = [g for g in others if .48 < g['w']/f['w'] < 2.1 and distance(g) < .72]
    return min(fits, key=distance) if fits else None


def _closed(f):
    if not f or abs(f['yaw']) > .85 or not f.get('eye1') or not f.get('eye2'):
        return False
    return max(f['eye1'], f['eye2']) < .125


def _margin(f):
    return min(f['x'], 1-f['x']-f['w'], f['y'], 1-f['y']-f['h'])


def _edge(rows):
    # Search backward from the cut. Tight portraits may crop hair intentionally.
    # Reject severe clipping, or a face that visibly travels into an edge then vanishes.
    k = next((i for i in range(len(rows)-1, max(-1, len(rows)//2-1), -1) if rows[i]), None)
    if k is None:
        return False
    f = max(rows[k], key=lambda x:x['w']*x['h'])
    if max(f['h'],f['w']) < .20:
        return False
    side = min(f['x'], 1-f['x']-f['w'])
    if side < -.065*f['w'] or f['y'] < -.13*f['h'] or 1-f['y']-f['h'] < -.055*f['h']:
        return True
    if _margin(f) > .085 or k == 0:
        return False
    current = f
    for j in range(k-1, max(-1,k-5), -1):
        old = _match(current, rows[j])
        if not old:
            break
        current = old
        x, y = _center(f)
        px, py = _center(old)
        expanding = f['h'] > 1.15 * old['h']
        outward = (abs(x-.5) - abs(px-.5) > .035 or abs(y-.5) - abs(py-.5) > .035)
        if k < len(rows)-1 and old['w']*old['h'] > .012 and (outward or expanding):
            return True
        if side < .009 and outward and f['w'] > .15:
            return True
    return False


def _motion(rows):
    # Mouth motion only signals a sync risk. Smiles and yawning can look similar.
    movement = 0.
    for i, faces in enumerate(rows):
        for f in faces:
            apertures=[]
            current=f
            for j in range(i,min(len(rows),i+6)):
                if j>i:
                    current = _match(current, rows[j])
                if not current or abs(current['yaw']) > .85:
                    break
                if current.get('mouth') is not None:
                    apertures.append(current['mouth'])
                if len(apertures) >= 3:
                    movement=max(movement,max(apertures)-min(apertures))
    return movement


def _focus_x(row):
    f=max(row,key=lambda box:box['w']*box['h'],default=None)
    if f is None:return None
    return round(min(1.,max(0.,_center(f)[0])),4)


def _arrival(rows,frames,fps):
    """Follow each salient face by geometry backwards from the cut.

    Frame positions, not the number of samples, bound the visible time. A detector
    dropout or a distant passerby should not masquerade as a new foreground subject.
    """
    if frames is None or len(frames)<3:return None
    end=frames[-1]+1
    for i in range(len(rows)-1,0,-1):
        if frames[-1]-frames[i]>.12*fps:break
        for f in sorted(rows[i],key=lambda z:-z['w']*z['h']):
            if max(f['w'],f['h'])<.18 or f['w']*f['h']<.016:continue
            current=f
            first=i;hits=1
            for j in range(i-1,-1,-1):
                match=_match(current,rows[j])
                if match is None:
                    if frames[first]-frames[j]>.32*fps and first-j>2:break
                    continue
                first=j;current=match;hits+=1
            if first==0:continue
            # Earlier stable detections at the same spot, including after a turn away.
            if any(_match(current,row) is not None for row in rows[:first]):continue
            edge=min(current['x'],1-current['x']-current['w'])
            side=edge<.048
            cropped=min(f['x'],1-f['x']-f['w'])<.025
            if hits<2 and not (side and cropped and f['confidence']>=.93 and max(f['w'],f['h'])>=.26):continue
            if frames[first]-frames[0]<.15*fps and not side:continue
            # Even the earliest possible entrance, just after the previous empty
            # sample, must have left insufficient time. Never invent sparse timing.
            upper=(end-frames[first-1]-1)/fps
            limit=.80 if side or cropped else .58
            if upper>=limit:continue
            return dict(firstFrame=int(frames[first]),cutFrame=int(end),samples=hits,
                        visibleSeconds=round((end-frames[first])/fps,3),upperSeconds=round(upper,3),
                        minimumSeconds=limit,fromEdge=side,touchingEdge=cropped)
    return None


def _judge(observations, width, height, positions=None, fps=30):
    rows = [[f for f in frame if f['confidence'] >= .7 and
             min(f['w']*width,f['h']*height) >= max(34,min(width,height)*.125)]
            for frame in observations]
    arrival=_arrival(rows,positions,fps)
    first = max(rows[0],key=lambda f:f['h']*f['w'],default=None)
    closed = False
    if first and _closed(first) and max(first['w'],first['h'])>=.20:
        # Require a very narrow bilateral aperture, or two consecutive reliable observations.
        closed = max(first['eye1'],first['eye2']) < .10 or (len(rows)>1 and _closed(_match(first,rows[1])))
    # Inspect the full interval, independently of the first-frame check. Normal short blinks are fine.
    eyes=[]
    for row in rows:
        f=max(row,key=lambda z:z['h']*z['w'],default=None)
        measurable=f and max(f['h'],f['w'])>=.20 and abs(f['yaw'])<.85 and f.get('eye1') and f.get('eye2')
        eyes.append(bool(_closed(f)) if measurable else None)
    valid=[v for v in eyes if v is not None]
    streak=longest=0
    for b in eyes:
        streak=streak+1 if b else 0
        longest=max(longest,streak)
    sustained=len(valid)>=5 and sum(valid)/len(valid)>=.34 and longest>=3
    clipped = _edge(rows)
    start_clipped = _edge(rows[::-1])
    motion = _motion(rows)
    issues = []
    if arrival:
        reason='人物刚从画边入镜，尚未停稳就切走' if arrival['fromEdge'] or arrival['touchingEdge'] else '人物刚出现就切走，停留时间不足'
        issues.append(reason)
    if closed: issues.append('镜头起点人物疑似闭眼')
    if sustained and not closed: issues.append('镜内人物持续闭眼，表情不完整')
    if clipped: issues.append('镜头末尾主脸贴边出框')
    if start_clipped: issues.append('镜头起点主脸被截断')
    eye = [round(first[k],3) for k in ('eye1','eye2') if first and first.get(k) is not None]
    return dict(faces=sum(bool(row) for row in rows), sampled=len(rows), closed=bool(closed), closedSamples=sum(valid), eyeSamples=len(valid),sustained=bool(sustained),
                lateArrival=bool(arrival),arrival=arrival,faceStartX=_focus_x(rows[0]),faceEndX=_focus_x(rows[-1]),
                clipped=bool(clipped), startClipped=bool(start_clipped), speaking=bool(motion>.24),
                firstEyeAperture=eye, mouthChange=round(motion,3), issues=issues,
                method='Apple Vision · 本机眼睑、嘴部和构图变化')


def assess(frames, positions=None, fps=30):
    """Check ordered RGB samples including the true first and final frames of a single shot."""
    batch = np.asarray(frames)
    if (batch.ndim!=4 or batch.dtype!=np.uint8 or batch.shape[-1]!=3 or not 1<=len(batch)<=64
            or min(batch.shape[1:3])<32 or max(batch.shape[1:3])>4096 or batch.nbytes>128*1024**2):
        raise ValueError('请传入一镜首尾在内的 RGB 画面')
    if positions is not None:
        pos=np.asarray(positions)
        if (pos.shape!=(len(batch),) or pos.dtype.kind not in 'iu' or pos[0]<0 or
                np.any(pos[1:]<=pos[:-1]) or not np.isscalar(fps) or
                not isinstance(fps,(float,int,np.integer,np.floating)) or not np.isfinite(fps) or fps<=0):
            raise ValueError('人脸抽样帧号必须递增，且与传入画面逐一对应')
        positions=pos.tolist()
        fps=float(fps)
    return _judge(_observations(batch), batch.shape[2], batch.shape[1], positions, fps)
