"""从最终编码中解码全部帧，按镜核对低清预演抽帧和实际成片。"""
from pathlib import Path
import subprocess
import json
import numpy as np
from PIL import Image
import sys
sys.path.insert(0,str(Path(__file__).resolve().parent))
from film_plan import SIZES
from scene_lang import mix

def check():
    p=json.loads(Path("program.json").read_text())
    reference=Path("preview-%d.jpg"%p["preview"])
    if Path("特效渲染.json").is_file():
        fx=json.loads(Path("特效渲染.json").read_text())
        if fx.get("previewNumber")==p["preview"] and fx.get("effects"):
            reference=Path("特效预演.png")
    ref=Image.open(reference).convert("L")
    w,h=SIZES[p['ratio']]
    w,h=w//4,h//4
    cols=ref.width//w
    x,y=w//3,h//3
    results=[]
    fails=[]
    notes=[]
    with subprocess.Popen(['ffmpeg','-v','error','-xerror','-nostdin','-i','render.mp4','-an','-vf',
                          f'scale={x}:{y}:flags=area','-pix_fmt','gray','-f','rawvideo','pipe:1'],stdout=subprocess.PIPE) as reader:
        for i,s in enumerate(p['shots']):
            prev=None
            motion=[]
            deviation=[]
            dims=[]
            frames=[round(mix(s["startFrame"],s["endFrame"]-1,u)) for u in (.18,.80)]
            for f in range(s["startFrame"],s["endFrame"]):
                b=reader.stdout.read(x*y)
                if len(b)!=x*y:raise RuntimeError("成片不完整")
                a=np.frombuffer(b,dtype=np.uint8).reshape(y,x).astype('f')
                if f in frames:
                    n=2*i+frames.index(f)
                    X,Y=n%cols*w,n//cols*(h+23)+23
                    sample=np.asarray(ref.crop((X,Y,X+w,Y+h)).resize((x,y)))
                    deviation.append(round(float(abs(a-sample).mean()),2))
                if prev is not None:motion.append(float(abs(a-prev).mean()))
                dims.append(float(a.std()))
                prev=a
            if min(deviation)>43 or max(dims)<2:fails.append(i+1)
            if max(deviation)>30:notes.append(f"第{i+1}镜有预演抽帧与成片差异偏大，需回看")
            longest=0
            run=0
            for value in dims:
                run=run+1 if value<2 else 0
                longest=max(run,longest)
            if longest>=p.get("fps",24)*.2:notes.append(f"第{i+1}镜有{longest}帧接近纯色，请核对是否为有意转场")
            if motion and max(motion)<.1:notes.append(f"第{i+1}镜接近静止，请核对是否为有意定格")
            results.append(dict(镜=i+1,平均帧差=round(float(np.mean(motion or [0])),3),预演灰度平均绝对误差=deviation,
                               最低对比度=round(min(dims),2)))
        if reader.stdout.read(1) or reader.wait():raise RuntimeError("帧数与执行单不符")
    print(json.dumps(dict(帧数=p["frames"],镜头=results,异常镜号=fails,复核提示=notes),ensure_ascii=False))
if __name__=="__main__":check()
