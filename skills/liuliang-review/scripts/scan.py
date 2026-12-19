"""Local video scan. Read the first real video and all audio streams."""
import hashlib, json, re, subprocess, tempfile
from pathlib import Path
from fractions import Fraction
import numpy as np

def digest(value):
    return hashlib.sha256(json.dumps(value,sort_keys=True,separators=(',',':')).encode()).hexdigest()

def runs(mask):
    edges = np.flatnonzero(np.diff(np.r_[False, mask, False]))
    return [(int(i),int(j)) for i,j in edges.reshape(-1,2)]

def interval(x,y):
    return {'start':round(float(x),6),'end':round(float(y),6)}

def probe(path):
    cmd=['ffprobe','-v','error','-protocol_whitelist','file','-show_packets','-show_streams',
         '-show_data_hash','sha256','-show_entries',
         'packet=stream_index,pts,dts,duration,size,flags,data_hash:stream=index,codec_name,profile,codec_type,time_base,avg_frame_rate,start_time,duration,extradata_hash,width,height,pix_fmt,color_range,color_space,color_transfer,color_primaries,channels,channel_layout,sample_rate,sample_aspect_ratio:stream_disposition=attached_pic:stream_side_data=rotation:format=start_time,duration',
         '-of','json',str(path)]
    info=json.loads(subprocess.check_output(cmd))
    streams=info['streams']
    video=[s for s in streams if s['codec_type']=='video' and not s['disposition'].get('attached_pic')]
    if not video: raise ValueError('没有活动画面轨')
    audio=[s for s in streams if s['codec_type']=='audio']
    for s in video+audio:
        packets=[p for p in info['packets'] if p['stream_index']==s['index']]
        if not packets or any(not p.get('data_hash') for p in packets):
            raise ValueError('媒体包不足，无法校验')
        s['packets']=len(packets)
        s['payload_sha256']=digest([p['data_hash'] for p in packets])
        s['timeline_sha256']=digest([s['time_base'],[(p.get('pts'),p.get('dts'),p.get('duration')) for p in packets]])
    return video,audio,info['format']

def ff(path,s):
    return ['ffmpeg','-nostdin','-hide_banner','-nostats','-xerror','-protocol_whitelist','file',
            '-threads','3','-filter_threads','1','-copyts','-i',str(path),'-map','0:'+str(s['index'])]

def sound(path,s):
    ch,rate=int(s['channels']),int(s['sample_rate'])
    hop=max(1,round(rate*.1))
    h=hashlib.sha256()
    windows=[]; n=0; peak=0.
    cmd=ff(path,s)+['-v','error','-vn','-c:a','pcm_f32le','-f','f32le','pipe:1']
    with subprocess.Popen(cmd,stdout=subprocess.PIPE) as proc:
        while True:
            b=proc.stdout.read(hop*ch*4)
            if not b: break
            h.update(b)
            x=np.frombuffer(b,dtype='<f4').reshape(-1,ch)
            n+=len(x)
            peak=max(peak,float(np.max(np.abs(x))))
            windows.append(np.mean(x*x,axis=0,dtype=np.float64))
        if proc.wait() or not n: raise ValueError('音轨解码失败')
    db=10*np.log10(np.maximum(windows,1e-12))
    s.update(pcm_f32le_sha256=h.hexdigest(),samples=n,peak_dbfs=round(20*np.log10(max(peak,1e-9)),3),
             hop_sec=hop/rate,dbfs=db.round(3).tolist(),
             quiet_pcm=[interval(i*hop/rate,min(j*hop,n)/rate) for i,j in runs(db.max(axis=1)<-60) if (j-i)*hop>=.5*rate])
    return s

def decode(path,v,tmp,origin):
    size='192:108' if v['width']>=v['height'] else '108:192'
    cmd=ff(path,v)+['-an','-vf','scale='+size+':flags=area:out_range=full,format=yuv420p,showinfo=checksum=0',
                     '-fps_mode','passthrough','-f','rawvideo','pipe:1']
    raw=tmp/'sample.yuv'
    with raw.open('xb') as out, tempfile.TemporaryFile() as log:
        try:
            subprocess.run(cmd,stdout=out,stderr=log,check=True)
        except subprocess.CalledProcessError as e:
            log.seek(max(0,log.tell()-1400))
            raise ValueError(log.read().decode(errors='replace')) from e
        log.seek(0)
        ts=[]; tb=None
        for line in log:
            if b'showinfo' not in line: continue
            base=re.search(rb'config in time_base:\s*(\d+/\d+)',line)
            if base: tb=float(Fraction(base[1].decode()))
            match=re.search(rb'n:\s*\d+\s+pts:\s*(-?\d+)\s',line)
            if match and tb: ts.append(int(match[1])*tb-origin)
    if not ts or raw.stat().st_size != len(ts)*31104:
        raise ValueError('解码帧与显示时间戳无法一一对应')
    return np.memmap(raw,dtype=np.uint8,mode='r',shape=(len(ts),31104)),np.asarray(ts)

def analyze(path,tmp):
    path=Path(path).resolve(strict=True)
    if not path.is_file(): raise ValueError('仅限本地视频文件')
    before=path.stat()
    video,audio,fmt=probe(path)
    v=video[0]
    origin=float(fmt.get('start_time',0))
    frames,ts=decode(path,v,tmp,origin)
    gaps=np.diff(ts)
    med=float(np.median(gaps)) if len(gaps) else 0
    ending=float(v.get('start_time',origin))-origin+float(v.get('duration',0))
    if ending<=ts[-1]: ending=ts[-1]+max(0,med)
    times=np.r_[ts,ending]
    motion=np.empty(len(gaps))
    for i in range(0,len(gaps),96):
        x=frames[i:i+97,:20736].astype('i2')
        motion[i:i+len(x)-1]=np.abs(np.diff(x,axis=0)).mean(axis=1)
    holds=[]
    for i,j in runs(motion<.12):
        if times[j+1]-times[i] >= .25-1e-6:
            holds.append(dict(**interval(times[i],times[j+1]),frames=[i,j+1],max_mad=round(float(max(motion[i:j])),5),
                exit_mad=round(float(motion[j]),3) if j<len(motion) else None))
    unexpected=np.where((gaps<=0)|(np.abs(gaps-med)>max(.0001,float(Fraction(v['time_base']))*1.01)))[0]
    v.update(frames=len(ts),display_pts_sha256=hashlib.sha256(ts.round(8).astype('<f8').tobytes()).hexdigest(),
        first_sec=round(float(ts[0]),6),end_sec=round(ending,6),non_increasing=int((gaps<=0).sum()),
        variable_steps=len(unexpected),step_examples=[interval(ts[k],ts[k+1]) for k in unexpected[:20]],
        median_frame_sec=round(med,8),holds=holds)
    tracks=[sound(path,s) for s in audio]
    after=path.stat()
    if (before.st_size,before.st_mtime_ns)!=(after.st_size,after.st_mtime_ns): raise ValueError('检查中原片有变化')
    info=dict(file=str(path),size=before.st_size,mtime_ns=str(before.st_mtime_ns),format=fmt,
              video=v,other_video_count=len(video)-1,audio=tracks)
    return info,frames,times
