"""Source-bounded recording ingestion. Keep the decoded samples unchanged and verifiable."""
from pathlib import Path as P
import json,hashlib,wave,subprocess as sp
import numpy as np
from studio import need,sha,save,read
from film_v3.cinetic import stage

def ingest(cfg,root):
    take=cfg.get('recording')
    if not take:return
    need(not cfg.get('voice') and isinstance(take,dict),'真人原件不能与另一条干声混用')
    p=(root/take['path']).resolve(strict=True)
    need(p.is_file() and take.get('transcript')==cfg['copy'],'实录原文与锁稿不符')
    args=['ffprobe','-v','error','-select_streams','a:0','-show_entries','stream=sample_rate,channels','-of','json',p]
    meta=json.loads(sp.check_output(args))['streams'][0]
    rate,ch=int(meta['sample_rate']),meta['channels']
    start=round(float(take.get('start',0))*rate)
    stop=round(float(take['end'])*rate) if 'end' in take else None
    need(start>=0 and (stop is None or stop>start) and ch in (1,2),'原始录音区间或声道有误')
    sourcehash=sha(p)
    out=P('自然原声.wav')
    need(not out.exists() and not out.is_symlink(),'请用新目录导入录音')
    flt=f'atrim=start_sample={start}'+(f':end_sample={stop}' if stop is not None else '')
    sp.run(['ffmpeg','-v','error','-n','-nostdin','-i',p,'-map','0:a:0','-vn','-af',flt,'-c:a','pcm_s16le',out],check=True)
    with wave.open(str(out)) as f:
        need((f.getframerate(),f.getnchannels())==(rate,ch),'采样率或声道被修改')
        frames=f.getnframes()
        data=f.readframes(frames)
    need(frames>0 and (stop is None or frames==stop-start) and sha(p)==sourcehash,'真人录音越界或原件变更')
    actual=hashlib.sha256(data).hexdigest()
    # Independent decoded PCM comparison, without the trim filter.
    with sp.Popen(['ffmpeg','-v','error','-nostdin','-i',p,'-map','0:a:0','-vn','-f','s16le','-'],stdout=sp.PIPE) as proc:
        try:
            skip=start*ch*2
            while skip>0:
                chunk=proc.stdout.read(min(skip,1048576))
                need(chunk,'缺少原始采样点')
                skip-=len(chunk)
            need(hashlib.sha256(proc.stdout.read(len(data))).hexdigest()==actual,'录音样本发生变化')
        finally:
            if proc.poll() is None:proc.kill()
    cfg['voice']=[str(out.resolve())]
    cfg['voiceOrigin']='recording'
    cfg['recording']=dict(path=str(p),sha256=sourcehash,pcm=actual,rate=rate,channels=ch,first=start,frames=frames,
                          speed=1,transcript=take['transcript'],fileHash=sha(out))

def bindings(cfg):
    r=cfg.get('recording')
    if not r:
        need(cfg.get('voiceOrigin')!='recording','真人标记须有实录导入依据')
        return {}
    need(sha(r['path'])==r['sha256'] and r['transcript']==cfg['copy'] and r['speed']==1 and
         sha(cfg['voice'][0])==r['fileHash'],'原始录音、原文或干声发生变更')
    return {r['path']:r['sha256']}

def evidence(d,movie):
    source=d['voice']
    if not source:return {}
    duration=d['frames']/d['fps']
    voice=stage._decode(source,0,duration+.5)
    stem=stage._decode('声音/人声.wav',0,duration+.5)
    need(len(stem)>=len(voice) and len(voice)>0,'配音截尾')
    def corr(x,y):
        a=x.astype('f8').ravel();b=y.astype('f8').ravel()
        return float((a*b).sum()/np.sqrt((a*a).sum()*(b*b).sum()+1e-20))
    sim=corr(voice,stem[:len(voice)])
    need(sim>.9999 and not np.any(stem[len(voice):]),'呼吸停顿或配音时长发生变化')
    master=stage._decode(movie,0,duration+.5)
    need(len(master)>=len(voice),'编码后配音被截断')
    from scipy.signal import correlate
    def lag(a,b):
        gap=round(.08*stage.RATE)
        x=correlate(a.mean(axis=1),b.mean(axis=1),mode='full',method='fft')
        center=len(b)-1
        return int(np.argmax(x[center-gap:center+gap+1]))-gap
    shifts=[]
    for a,b in zip(np.array_split(master[:len(voice)],3),np.array_split(voice,3)):
        if np.max(np.abs(b))>.001 and len(b)>8000:shifts.append(lag(a,b))
    need(shifts and max(map(abs,shifts))<=stage.RATE/(2*d['fps']),'导出后配音有时移或漂移')
    return dict(origin=d['voiceOrigin'],sha256=sha(source),speed=1,samples48k=len(voice),dryCorrelation=sim,
                masterOffsets48k=shifts,masterCorrelation=corr(master[:len(voice)],voice),source=d.get('recording'))
