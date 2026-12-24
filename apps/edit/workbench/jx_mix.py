"""本机镜寻片段合成。FFmpeg 9，逐片解码，统一 30 fps / 48 kHz。
所有临时文件只放在输出文件相邻的独立目录。最终一次编码 AAC。
"""
from pathlib import Path
import json
import math
import os
import re
import shutil
import subprocess
import tempfile

_FFMPEG = shutil.which('ffmpeg') or '/usr/local/bin/ffmpeg'
_PROBE = shutil.which('ffprobe') or '/usr/local/bin/ffprobe'
_FPS, _RATE = 30, 48000
_FILTERS = {
    'live':'anull',
    'voice':('highpass=f=78,equalizer=f=2700:width_type=q:width=0.94:g=1.8,'
             'acompressor=threshold=0.11:ratio=2.2:attack=14:release=195:makeup=1.26:link=maximum'),
    'ambient':'highpass=f=32',
}
# Integrated programme and music levels in LUFS. Do not lift quiet room tone by
# more than the gain cap, even where it falls far below the nominal target.
_TARGET = {'live':-18, 'voice':-16, 'ambient':-20}
_BED = {'live':-25, 'voice':-26, 'ambient':-29}
_GAIN = {'live':8, 'voice':12, 'ambient':7}


def _execute(args, ttl, folder=None):
    p = subprocess.run(args,cwd=folder,stdin=subprocess.DEVNULL,capture_output=True,
                       env={**os.environ,'LC_ALL':'C',**({'TMPDIR':str(folder)} if folder else {})},
                       text=True,errors='replace',timeout=ttl)
    if p.returncode:
        raise RuntimeError('本地媒体处理失败 '+(p.stderr.strip()[-800:] or str(p.returncode)))
    return p


def _info(path):
    if not path.is_file():
        raise ValueError(f'本地文件不可用 {path.name}')
    probe = _execute([_PROBE,'-v','error','-protocol_whitelist','file','-show_streams',
                      '-show_format','-of','json',path],60)
    data = json.loads(probe.stdout)
    streams = data.get('streams',[])
    video = next((s for s in streams if s['codec_type']=='video' and
                  not s.get('disposition',{}).get('attached_pic')),None)
    audio = next((s for s in streams if s['codec_type']=='audio'),None)
    return video,audio,data.get('format',{})


def _seconds(stream,fmt):
    for info in (stream,fmt):
        try:
            dur = float(info.get('duration',0))
            if dur>0 and math.isfinite(dur): return dur
        except (ValueError,TypeError): pass
    return None


def _dimension(v,hd=False):
    rot = next((float(x['rotation']) for x in v.get('side_data_list',[]) if 'rotation' in x),
               float(v.get('tags',{}).get('rotate',0)))
    w,h = v['width'],v['height']
    if round(rot/90)%2: w,h = h,w
    short,long = (1080,1920) if hd else (720,1280)
    return (short,long) if h>w else (long,short)


def _ff(folder, args, dur, verbose=False):
    return _execute([_FFMPEG,'-nostdin','-v','info' if verbose else 'error','-nostats','-hide_banner',
                     '-filter_threads','3','-filter_complex_threads','3',*args],
                     max(120,round(dur*12+60)),folder)


def _meter(folder,path,dur):
    p = _ff(folder,['-i',path,'-vn','-map','0:a:0','-af',
             'ebur128=peak=true:framelog=quiet','-f','null','-'],dur,True)
    def read(rx):
        m = re.search(rx,p.stderr)
        return float(m[1]) if m and math.isfinite(float(m[1])) else None
    return read(r'I:\s+([-\d.inf]+) LUFS'),read(r'Peak:\s+([-\d.inf]+) dBFS')


def _adjust(level, target, cap):
    if level is None or level < -55: return 0
    return round(max(-32,min(target-level,cap)),2)


def _audio_output(seq,frames,stream,mode,wind=False):
    nsamples = frames*(_RATE//_FPS)
    fade = min(576,nsamples//4)
    clean = 'highpass=f=180,highpass=f=120,lowpass=f=6500,' if wind else ''
    af = ('aresample=48000:async=1:first_pts=0,aformat=sample_fmts=fltp:channel_layouts=stereo,'
          f'apad=whole_len={nsamples},atrim=end_sample={nsamples},asetpts=N/SR/TB,{clean}{_FILTERS[mode]},'
          f'afade=t=in:ss=0:ns={fade}:curve=qsin,afade=t=out:ss={nsamples-fade}:ns={fade}:curve=qsin')
    return ['-map',f'0:{stream["index"]}' if stream else '1:a:0','-af',af,
            '-map_metadata','-1','-map_chapters','-1','-c:a','pcm_f32le','-ar','48000',
            '-ac','2',f'a{seq}.wav']


def _audio_stats(folder,seq,frames,mode,wind=False):
    level,peak = _meter(folder,f'a{seq}.wav',frames/_FPS)
    return dict(input_lufs=level,input_peak_dbtp=peak,
                gain_db=_adjust(level,_TARGET[mode],12 if wind else _GAIN[mode]))


def _groups(rhythm,tracks,infos):
    if rhythm is None: return {}
    if not isinstance(rhythm,dict) or not isinstance(rhythm.get('audio',[]),list):
        raise ValueError('连续同期声应为分组列表')
    groups={}
    for group in rhythm.get('audio',[]):
        if not isinstance(group,dict): raise ValueError('连续同期声分组无效')
        first,count,source,start = (group.get(k) for k in ('first','count','source','start'))
        wind = group.get('wind',False)
        if (any(type(n) is not int for n in (first,count,source)) or
            not 0<=source<len(tracks) or first<0 or count<1 or first+count>len(tracks) or
            type(wind) is not bool or type(start) not in (int,float) or not math.isfinite(start) or start<0):
            raise ValueError('连续同期声的来源、镜头范围、起点或降风噪选项无效')
        frames=sum(t[2] for t in tracks[first:first+count])
        _,audio,fmt=infos[tracks[source][0]]
        if not audio: raise ValueError(f'第 {source+1} 段没有可用的连续同期声')
        available=_seconds(audio,fmt)
        if available and start+frames/_FPS>available+1/_RATE:
            raise ValueError(f'第 {source+1} 段同期声长度不足')
        trim=group.get('trim',0)
        if type(trim) not in (int,float) or not -12<=trim<=0:
            raise ValueError('请将原声音量微调设在 -12 至 0 dB')
        entry=dict(first=first,count=count,source=source,start=start,frames=frames,wind=wind,trim=trim)
        for seq in range(first,first+count):
            if seq in groups: raise ValueError('连续同期声的镜头范围不能重叠')
            groups[seq]=entry
    return groups


def _group_audio(folder,group,tracks,mode):
    # One decode, one gain and two outer fades for the entire span, including across cuts.
    src,_,_,_,_,_,stream,_=tracks[group['source']]
    first,frames,wind=group['first'],group['frames'],group['wind']
    duration=frames/_FPS
    _ff(folder,['-threads','3','-protocol_whitelist','file','-ss',str(group['start']),
                '-t',f'{duration:.8f}','-i',src,*_audio_output(first,frames,stream,mode,wind)],duration)
    stats=_audio_stats(folder,first,frames,mode,wind)
    stats['gain_db']=round(stats['gain_db']+group['trim'],3)
    return {**group,**stats}


def _frame_filter(frame,frames):
    # Positions are percentages of the excess width/height after zoom.
    if frame is None:return ''
    if not isinstance(frame,dict):raise ValueError('请检查取景参数')
    zoom,x,y,end=[frame.get(k) for k in ('zoom','left','top','right')]
    if (any(type(v) not in (int,float) for v in (zoom,x,y,end)) or
        not 100<=zoom<=200 or not all(0<=v<=100 for v in (x,y,end))):
        raise ValueError('取景参数超出范围')
    if zoom==100:return ''
    # Follow a horizontal move gently after the first third. Use even YUV dimensions.
    progress=f'clip((n/{max(1,frames-1)}-0.35)/0.65,0,1)'
    pan=f'({x}+({end-x})*(1-cos(PI*{progress}))/2)/100'
    return (f"crop=trunc(iw*50/{zoom})*2:trunc(ih*50/{zoom})*2:"
            f"'(iw-ow)*{pan}':(ih-oh)*{y}/100,")



def _cut(folder, seq, src, start, frames, w,h,video,audio,mode,skip_audio=False,framing=None,extra=0):
    audio_length=frames
    frames+=extra
    duration = frames/_FPS
    # -ss precedes input for accurate seek. Video autorotation is on by default.
    # Perceptual mapping protects highlights on the phone's HLG base layer.
    vf = (f'fps=fps=30:start_time=0:round=near,{_frame_filter(framing,frames)}scale={w}:{h}:force_original_aspect_ratio=decrease:'
          'force_divisible_by=2:reset_sar=1:out_color_matrix=bt709:out_transfer=bt709:'
          'out_primaries=bt709:out_range=tv:intent=perceptual,format=yuv420p,setsar=1,'
          f'pad={w}:{h}:(ow-iw)/2:(oh-ih)/2:black,tpad=stop_mode=clone:stop_duration=0.25,'
          f'trim=end_frame={frames},setpts=N/(30*TB)')
    inputs = ['-threads','3','-protocol_whitelist','file','-ss',str(start),
              '-t',f'{duration:.8f}','-i',src]
    if not skip_audio and audio is None:
        inputs.extend(['-f','lavfi','-t',f'{duration:.8f}','-i','anullsrc=r=48000:cl=stereo'])
    video_name = f'v{seq}.mp4'
    sound = [] if skip_audio else _audio_output(seq,audio_length,audio,mode)
    _ff(folder,[*inputs,'-map',f'0:{video["index"]}','-vf',vf,
                '-map_metadata','-1','-map_chapters','-1','-c:v','libx264','-crf','17',
                '-preset','veryfast','-threads:v','4','-pix_fmt','yuv420p','-g','60',
                '-color_primaries','bt709','-colorspace','bt709','-color_trc','bt709',
                '-fps_mode','cfr','-video_track_timescale','30000','-movie_timescale','30000',
                video_name,*sound],duration)
    v,_,_ = _info(folder/video_name)
    if not v or int(v.get('nb_frames',0)) != frames:
        raise ValueError(f'第 {seq+1} 段视频解码帧数不足，请检查选段起止点')
    frames=audio_length
    if skip_audio: return dict(frames=frames,audio=True)
    return dict(frames=frames,audio=audio is not None,**_audio_stats(folder,seq,frames,mode))


def _bed(folder,path,offset,duration,mode,warnings):
    _,audio,fmt = _info(path)
    if not audio: raise ValueError('音乐文件没有音轨')
    available = _seconds(audio,fmt)
    if available and offset>=available:
        raise ValueError('音乐起点已超过音轨时长')
    length = min(available-offset,duration) if available else duration
    _ff(folder,['-protocol_whitelist','file','-ss',str(offset),'-t',str(length),'-i',path,
                '-map',f'0:{audio["index"]}','-ar','48000','-ac','2','-c:a','pcm_f32le',
                '-map_metadata','-1','-map_chapters','-1','bed.wav'],length)
    _,a,f = _info(folder/'bed.wav')
    length = _seconds(a,f) if a else None
    if not length: raise ValueError('所选音乐区间没有可解码声音')
    if length<duration-.05: warnings.append('音乐长度不足，末端淡出后保留现场声，不循环拼接')
    level,peak = _meter(folder,'bed.wav',length)
    if peak is None: warnings.append('所选配乐区间没有可检测的信号')
    return dict(offset=offset,duration=length,input_lufs=level,
                gain_db=_adjust(level,_BED[mode],10),sidechain=True)


def _mix(folder,parts,frames,mode,bed,review=False):
    inputs = []
    graph = []
    for i,p in enumerate(parts):
        inputs.extend(['-i',f'a{p["first"]}.wav'])
        graph.append(f"[{i}:a]volume={p['gain_db']}dB[a{i}]")
    n = len(parts)
    graph.append(''.join(f'[a{i}]' for i in range(n))+f'concat=n={n}:v=0:a=1[loc]')
    graph.append('[loc]asplit=2[locationStem][locationForMix]')
    src='locationForMix'
    samples=frames*(_RATE//_FPS)
    if bed:
        inputs.extend(['-i','bed.wav'])
        length = bed['duration']
        fade = min(1.1,length/3)
        graph.append(f'[{n}:a]volume={bed["gain_db"]}dB,afade=t=in:d={min(.2,fade):.7f},'
                     f'afade=t=out:st={length-fade:.7f}:d={fade:.7f}:curve=qsin,'
                     f'apad=whole_len={samples},atrim=end_sample={samples}[bed]')
        graph.append('[locationForMix]asplit=2[main][key]')
        graph.append('[key]highpass=f=110,lowpass=f=4800[sc]')
        ratio = 4.0 if mode=='voice' else 2.6
        graph.append(f'[bed][sc]sidechaincompress=threshold=0.032:ratio={ratio}:attack=18:'
                     'release=570:knee=3:link=maximum:detection=rms[duck]')
        graph.append(f'[duck]asplit=2[preMusic][musicForMix];[preMusic]apad=whole_len={samples},atrim=end_sample={samples}[musicStem]')
        graph.append('[main][musicForMix]amix=inputs=2:duration=first:normalize=0[mix]')
        src='mix'
    # Oversampled look-ahead ceiling with compensated latency. One final AAC pass.
    ceiling='0.66834' if review else '0.79433'  # AAC headroom after oversampling
    graph.append(f'[{src}]aresample=192000,alimiter=limit={ceiling}:level=0:latency=1:'
                 f'attack=5:release=105,aresample=48000,apad=whole_len={samples},'
                 f'atrim=end_sample={samples},asetpts=N/SR/TB[master]')
    stems=['-map','[locationStem]','-c:a','pcm_f32le','location.wav']
    if bed:stems.extend(['-map','[musicStem]','-c:a','pcm_f32le','music.wav'])
    # This folder is created for this mix only. A loudness correction replaces the first pass.
    _ff(folder,['-y',*inputs,'-filter_complex',';'.join(graph),'-map','[master]',
                '-c:a','pcm_f32le','-ar','48000','-ac','2','master.wav',*stems],frames/_FPS)


def _review_mix(folder,sounds,parts,frames,mode,bed):
    # Loudness is measured on the exact source span *after* the wind filter.
    # Static gain keeps dialogue timing and avoids riding the noise between words.
    for sound in sounds:
        level=sound['input_lufs']
        n=sound['first']
        if level is None or level < -54 or sound['input_peak_dbtp'] is None:
            raise ValueError(f'第 {n+1} 镜原声音量过低，需更换原声或镜头')
        sound['gain_db']=round(_adjust(level,_TARGET[mode],25)+sound.get('trim',0),3)
    _mix(folder,sounds,frames,mode,bed,review=True)
    level,_=_meter(folder,'master.wav',frames/_FPS)
    # Measure the actual programme. Rebuild only the floating-point mix, once,
    # with the same sample boundaries and peak protection, then encode AAC once.
    correction=_adjust(level,_TARGET[mode],6)
    if abs(correction)>.8:
        (folder/'master.wav').rename(folder/'first-pass.wav')
        for sound in sounds:
            sound['gain_db']=round(min(29,sound['gain_db']+correction),3)
        _mix(folder,sounds,frames,mode,bed,review=True)
    for sound in sounds:
        first=sound['first']
        for i in range(first,first+sound.get('count',1)):
            parts[i]['gain_db']=sound['gain_db']


def render(clips,output,mode='live',music=None,offset=0,rhythm=None):
    """Cut local clips at absolute seconds. Return measured output and edit settings."""
    if mode not in _FILTERS: raise ValueError('声音模式应为 live、voice 或 ambient')
    clips = list(clips)
    if not 1<=len(clips)<=12: raise ValueError('每次可使用 1 至 12 段本地素材')
    offset=float(offset)
    if not math.isfinite(offset) or offset<0: raise ValueError('音乐起点必须是非负秒数')
    output=Path(output).expanduser().resolve()
    if output.suffix.lower()!='.mp4': raise ValueError('成片路径应以 .mp4 结尾')
    music = Path(music).expanduser().resolve() if music else None
    if music==output: raise ValueError('不能覆盖音乐原件')
    warnings=[]
    tracks=[]
    infos={}
    for seq,c in enumerate(clips):
        src=Path(c['path']).expanduser().resolve()
        if src==output: raise ValueError('不能覆盖原片')
        start,end=float(c['start']),float(c['end'])
        if not math.isfinite(start+end) or start<0 or end<=start:
            raise ValueError(f'第 {seq+1} 段起止时间无效')
        if src not in infos: infos[src]=_info(src)
        video,audio,fmt=infos[src]
        if not video: raise ValueError(f'第 {seq+1} 段没有可用画面')
        if seq==0: w,h=_dimension(video,rhythm is not None)
        if _dimension(video,rhythm is not None)!=(w,h):
            warnings.append(f'第 {seq+1} 段方向不同，按原始比例留边')
        available=_seconds(video,fmt)
        if available and end>available:
            if end>available+.05: warnings.append(f'第 {seq+1} 段终点已限制到片尾')
            end=available
        count=round((end-start)*_FPS)
        if count<=0: raise ValueError(f'第 {seq+1} 段不足一帧或已超过片尾')
        tracks.append((src,start,count,w,h,video,audio,mode))
    import jx_transitions as transitions
    extra=transitions.handles(rhythm,tracks)
    groups=_groups(rhythm,tracks,infos)
    for seq,t in enumerate(tracks):
        if seq not in groups and t[6] is None:
            warnings.append(f'第 {seq+1} 段无原声音轨，已补足等长静音')
    frames=sum(x[2] for x in tracks)
    duration=frames/_FPS
    output.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='.jx-mix-',dir=output.parent) as td:
        folder=Path(td)
        bed=_bed(folder,music,offset,duration,mode,warnings) if music else None
        parts=[]
        sounds=[]
        for i,t in enumerate(tracks):
            framing=rhythm['clips'][i].get('framing') if rhythm and rhythm.get('clips') else None
            part=_cut(folder,i,*t,skip_audio=i in groups,framing=framing,extra=extra[i])
            if framing:part['framing']=framing
            if i in groups:
                group=groups[i]
                if group['first']==i:
                    sounds.append(_group_audio(folder,group,tracks,mode))
                part['group_first']=group['first']
                for k in ('input_lufs','input_peak_dbtp','gain_db'):
                    part[k]=sounds[-1][k]
            else:
                sounds.append(dict(first=i,**part))
            parts.append(part)
        if rhythm and rhythm.get('autoReview') is True:
            _review_mix(folder,sounds,parts,frames,mode,bed)
        else:
            _mix(folder,sounds,frames,mode,bed)
        video_input=transitions.video_input(folder,rhythm,parts,extra,_ff,duration)
        final=folder/'review.mp4'
        _ff(folder,[*video_input,'-i','master.wav',
                    '-map','0:v:0','-map','1:a:0','-c:v','copy','-c:a','aac','-b:a','224k',
                    '-ar','48000','-ac','2','-video_track_timescale','30000','-movie_timescale','30000',
                    '-map_metadata','-1','-map_chapters','-1','-movflags','+faststart',final],duration)
        video,audio,fmt=_info(final)
        if (not video or not audio or int(video.get('nb_frames',0))!=frames
            or abs(_seconds(video,fmt)-duration)>.001 or abs(_seconds(audio,fmt)-duration)>.025
            or (video['width'],video['height'])!=(w,h) or int(audio['sample_rate'])!=_RATE
            or audio['channels']!=2 or video['avg_frame_rate']!='30/1'):
            raise RuntimeError('成片帧数、声画长度或轨道规格检查未通过')
        level,peak=_meter(folder,final,duration)
        if peak is None: warnings.append('成片未检测到有效声音')
        elif peak>-1: warnings.append('编码后真峰值高于 -1 dBTP，请复核峰值')
        (folder/'location.wav').replace(output.parent/'独立现场声.wav')
        if bed:(folder/'music.wav').replace(output.parent/'独立配乐.wav')
        final.replace(output)
    return dict(frames=frames,fps=_FPS,width=w,height=h,duration=round(duration,6),mode=mode,
                music=bed or False,warnings=warnings,parts=parts,lufs=level,true_peak_dbtp=peak,
                sample_rate=_RATE,channels=2,
                **({'audio_groups':[s for s in sounds if 'source' in s]} if rhythm is not None else {}))
