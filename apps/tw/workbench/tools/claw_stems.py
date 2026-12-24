"""Offline separation of the non-vocal stem. Output and percent are local only."""
from pathlib import Path
import os, subprocess, sys
import numpy as np
import torch
from demucs.apply import apply_model
from demucs.pretrained import get_model

def separate(src, target, progress):
    torch.set_num_threads(min(4,os.cpu_count() or 1))
    if not (Path(torch.hub.get_dir())/'checkpoints/955717e8-8726e21a.th').is_file():
        raise RuntimeError('offline model unavailable')
    model=get_model('htdemucs').cpu().eval()
    rate=model.samplerate
    assert rate==44100
    raw=target.with_suffix('.f32')
    subprocess.run(['ffmpeg','-nostdin','-v','error','-protocol_whitelist','file,pipe','-format_whitelist',
        'mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,avi','-i',str(src),'-map','0:a:0','-ac','2',
        '-ar',str(rate),'-f','f32le',str(raw)],check=True)
    audio=np.memmap(raw,mode='r',dtype='<f4').reshape(-1,2)
    # Context at chunk boundaries is discarded, preserving the source timeline.
    length=len(audio); step=rate*7; pad=rate//3
    if length<rate//4:raise ValueError('no usable audio')
    peak=0
    with subprocess.Popen(['ffmpeg','-nostdin','-v','error','-f','f32le','-ar',str(rate),'-ac','2',
                           '-i','pipe:0','-c:a','libmp3lame','-b:a','192k',str(target)],stdin=subprocess.PIPE) as enc:
        for start in range(0,length,step):
            a=max(0,start-pad);b=min(start+step+pad,length)
            x=torch.from_numpy(audio[a:b].copy()).T.contiguous()
            mean=x.mean();scale=x.std().clamp_min(1e-5)
            with torch.inference_mode():
                stems=apply_model(model,((x-mean)/scale)[None],shifts=0,split=False,device='cpu')[0]
                mix=sum(stems[i] for i,s in enumerate(model.sources) if s!='vocals')*scale
                part=mix[:,start-a:start-a+step].T.contiguous()
                peak=max(peak,part.abs().max().item())
                enc.stdin.write(part.clamp(-1,1).numpy().tobytes())
            progress.write_text(str(min(100,(start+step)*100//length)))
        enc.stdin.close()
        if enc.wait()!=0 or peak<0.001:raise ValueError('no usable instrumental audio')
    raw.unlink()

if __name__=='__main__':
    separate(*map(Path,sys.argv[1:]))
