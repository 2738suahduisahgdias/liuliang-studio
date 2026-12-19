"""Compare a mapped single-camera source to its clean cut. Optional NumPy."""
from pathlib import Path
import argparse
import json
import subprocess
import numpy as np


def decode(path, audio=False):
    options = (['-vn','-ac','1','-ar','12000','-f','s16le'] if audio else
               ['-an','-vf','scale=36:64:flags=area,format=gray','-fps_mode','passthrough','-f','rawvideo'])
    data = subprocess.check_output(['ffmpeg','-nostdin','-v','error','-xerror','-threads','4',
                                    '-i',str(path),*options,'-'])
    return np.frombuffer(data, '<i2' if audio else 'u1').reshape(-1 if audio else (-1,36*64))


def correlation(a, b):
    a, b = a.astype(float), b.astype(float)
    a -= a.mean()
    b -= b.mean()
    den = ((a*a).sum() * (b*b).sum())**0.5
    return round(float((a*b).sum()/den), 6) if den else None


def compare(src, cut, fps, rows):
    # Decode continuously so jumps in the source time map cannot hide omitted frames.
    x, y = decode(src, True), decode(cut, True)
    u, v = decode(src), decode(cut)
    if len(v) != rows[-1]['end_frame']:
        raise ValueError('实际解码净剪总帧数不符')
    out = []
    for row in rows:
        a,b,c,d = (row[k] for k in ('start_frame','end_frame','source_start','source_end'))
        sx, sy = x[round(c*12000/fps):round(d*12000/fps)], y[round(a*12000/fps):round(b*12000/fps)]
        if abs(len(sx)-len(sy))>1 or len(u)<d:
            raise ValueError(f"声画覆盖不足，段 {row['id']}")
        n = min(len(sx),len(sy))
        r = correlation(sx[:n],sy[:n])
        mae = np.abs(u[c:d].astype('i2')-v[a:b]).mean(axis=1)
        out.append(dict(id=row['id'], mono_corr=r, luma_MAE_mean=round(float(mae.mean()),4),
                        luma_MAE_max=round(float(mae.max()),4), worst_cut_frame=int(mae.argmax()+a)))
    return dict(method='逐段 12 kHz 单声道零延迟相关系数，逐帧 36×64 灰度绝对误差（8 位），仅用于定位复核',
                source_frames=len(u), cut_frames=len(v), results=out)


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('timeline',type=Path)
    args=p.parse_args()
    m=json.loads(args.timeline.read_text(encoding='utf-8'))
    root=args.timeline.parent
    print(json.dumps(compare(root/m['source'], root/m['clean'], m['fps'],m['segments']),ensure_ascii=False,indent=2))
