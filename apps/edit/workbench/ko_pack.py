"""口播包装。时间坐标为净剪秒数，只接收来自服务器的任务与镜寻标识。"""
import bisect
import functools
import math
import re
import shutil
import sys
import tempfile
import unicodedata
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

import custom
import jx_index
import jx_mix
import workflow
from workflow import HERE, WORK, save, load, sha, need, probe

_PRE = WORK / '.agents/skills/video-edit-review/scripts/run.cjs'
_END = '。！？；，、：,.!?:;…》）”」】％%'
_START = '《（“「【'
_FF = ['ffmpeg', '-hide_banner', '-nostdin', '-n', '-loglevel', 'error',
       '-xerror', '-filter_complex_threads', '3', '-filter_threads', '3']
_LOCAL = ['-protocol_whitelist', 'file']
_LOCKED = [*_LOCAL, '-format_whitelist', 'mov', '-threads', '3', '-i']


def _num(n, maxval=86400):
    need(type(n) in (float, int) and 0 <= n <= maxval, '选段时码或音量无效。')
    return n


def _width(text):
    return sum(1 if unicodedata.east_asian_width(c) in 'FW' else .58 for c in text)


def _split(text, capacity):
    """Prefer clause boundaries, keep ASCII units and punctuation together."""
    units = [0.]
    for ch in text:
        units.append(units[-1]+_width(ch))
    n, start = len(text), 0
    while units[n] - units[start] > capacity:
        space = units[n] - units[start]
        target = space / math.ceil(space/capacity)
        hi = min(n-1, bisect.bisect_right(units, units[start]+capacity)-1)

        def cost(j):
            a,b = text[j-1],text[j]
            loss = abs(units[j] - units[start] - target)
            if b in _END or a in _START:
                loss += 9
            if a.isascii() and a.isalnum() and b.isascii() and b.isalnum():
                loss += 12
            if a in _END or b in _START:
                loss -= min(2.8,target*.28)
            return loss
        stop = min(range(start+1,hi+1),key=cost)
        yield text[start:stop]
        start = stop
    yield text[start:]


def _srt(frame, fps):
    seconds, ms = divmod(round(frame*1000/fps),1000)
    minutes, s = divmod(seconds,60)
    return f'{minutes//60:02d}:{minutes%60:02d}:{s:02d},{ms:03d}'


def _accent(text, explicit):
    if isinstance(explicit,str) and explicit and explicit in text:
        return explicit
    quoted = re.search('[“「《]([^”」》]{2,11})[”」》]', text)
    if quoted:
        return quoted[1]
    # Only use text visible and contiguous in this cue. No generated quotes.
    m = re.search(r'\d+(?:[,.]\d+)?(?:%|％|倍|秒|分钟|小时|天|年|个|元|万|千)?|'
                  r'[A-Za-z][A-Za-z.\d-]{1,14}(?: [A-Za-z]{2,8})?|'
                  r'第[一二三四五六七八九十]|[\d一二三四五六七八九十]+(?:万|千|百)?多?块钱',text)
    return m[0] if m else ''


def _layout(captions, fps, frames, width, height):
    capacity = 13 if width < height else 20
    rows = []
    for index, cue in enumerate(captions):
        text = ' '.join(cue['text'].split())
        if not text:
            continue
        need(len(text) <= 4096, '单句过长，请核对原稿分句。')
        a, z = round(_num(cue['start'])*fps), min(frames,round(_num(cue['end'])*fps))
        need(0<=a<z<=frames,'字幕没有落在有效净剪画面内。')
        if rows and rows[-1]['last'] > a:
            need(rows[-1]['first']<a,'字幕入点重复或未按净剪时间排序。')
            rows[-1]['last']=a
        # Short spoken phrases are kept intact. Split only if two lines cannot fit.
        parts = [p for p in _split(text,capacity*1.87) if p.strip()]
        length = sum(map(_width,parts))
        cursor, used = a, 0
        explicit = cue.get('key') or cue.get('keyword')
        for part in parts:
            used += _width(part)
            stop = a + round((z-a)*used/length)
            need(stop > cursor, '字幕信息量过大，请核对原句时长。')
            lines = [s.strip() for s in _split(part.strip(), capacity) if s.strip()]
            key=_accent(part.strip(),explicit)
            rows.append(dict(id=len(rows)+1, source=index+1, first=cursor, last=stop,
                             lines=lines, key=key if any(key in line for line in lines) else '',
                             estimated=len(parts)>1))
            cursor = stop
    # Spoken Mandarin often has no numerals, quotes or Latin terms. In that
    # case accent the opening clause once, without inventing a headline.
    if rows and not any(r['key'] for r in rows):
        opening=rows[0]['lines'][0]
        clause=re.split(r'[，：；。！？,;:!?]',opening,1)[0].strip()
        rows[0]['key']=clause if len(clause)>1 else opening
    return rows


@functools.lru_cache(maxsize=32)
def _font(size):
    filename,index=custom.font_path()
    return ImageFont.truetype(filename,size,index=index)


def _plate(row,w,h,size,fx):
    """Supersampled lettering in a narrow transparent strip, away from the eyes."""
    lines = row['lines']
    key = row['key'] if fx != 'none' else ''
    display = (2*w,2*h)
    while True:
        font = _font(size*2)
        line_height = round(size*2.54)
        lengths = [font.getlength(x) for x in lines]
        if max(lengths) <= w*1.81 and len(lines)*line_height <= h*1.76:
            break
        size -= 1
        need(size >= 5,'画幅太小，无法排布当前字幕。')
    top = h - round(len(lines)*line_height/2)
    phrase = Image.new('RGBA',display)
    ink=ImageDraw.Draw(phrase)
    stroke = max(2,round(size*.115))
    accent = (255,199,96,255)
    for i,line in enumerate(lines):
        x,y = round(w-lengths[i]/2),top+round(line_height*(i+.5))
        bounds = font.getbbox(line)
        y -= round((bounds[1]+bounds[3])/2)
        ink.text((x,y),line,font=font,fill='#fffdf8',stroke_width=stroke,stroke_fill='#171319')
        if key and key in line and fx=='keywords':
            x += round(font.getlength(line.partition(key)[0]))
            ink.text((x,y),key,font=font,fill=accent)
    if fx=='focus' and key:
        left=round(w-max(lengths)/2-size*.56)
        right=display[0]-left
        for x,dx in ((left,1),(right,-1)):
            for y,dy in ((top,1),(display[1]-top,-1)):
                bar=round(size*.49)
                ink.line([(x+dx*bar,y),(x,y),(x,y+dy*bar)],fill=accent,width=stroke)
    # Subtle lift on light backgrounds, no solid full-width band.
    shadow=Image.new('RGBA',display,(14,11,19,255))
    shadow.putalpha(phrase.getchannel('A').filter(ImageFilter.GaussianBlur(size*.15)))
    composite=Image.new('RGBA',display)
    composite.alpha_composite(shadow,(0,round(size*.09)))
    composite.alpha_composite(phrase)
    return composite.resize((w,h),Image.Resampling.LANCZOS)


def _subtrack(job, stage, rows, w, h, fps, frames, fx):
    portrait=w<h
    size = max(8,round(w*.061 if portrait else min(h*.058,w*.041)))
    strip = min(h, 2*math.ceil(size*1.82))
    top = 2*round((h*(.77 if portrait else .83)-strip/2)/2)
    top = max(0,min(top,h-strip))
    empty=Image.new('RGBA',(w,strip))
    empty.save(stage/'blank.png')
    events=[]
    for row in rows:
        job.check()
        plate=_plate(row,w,strip,size,fx)
        a,z=row['first'],row['last']
        # A short eased landing for emphasized words. Do not animate every sentence.
        n=min(round(.14*fps), (z-a)//4) if row['key'] and fx!='none' else 0
        for i in range(n+1):
            name=f"s{row['id']}_{i}.png"
            if i<n:
                tile=empty.copy()
                lift=round(size*.28*(1-i/n)**3)
                tile.alpha_composite(plate,(0,lift))
            else:
                tile=plate
            tile.save(stage/name,compress_level=2)
            events.append((a+i,name))
        events.append((z,'blank.png'))
    # Sparse PNG packets preserve the exact edit clock without generating a movie of stills.
    changes = sorted(dict([(0,'blank.png'),*events,(frames,'blank.png')]).items())
    file=stage/'captions.ffconcat'
    with file.open('x',encoding='ascii') as out:
        out.write('ffconcat version 1.0\n')
        for j,(fr,name) in enumerate(changes):
            end=changes[j+1][0] if j+1<len(changes) else frames+1
            out.write(f'file {name}\noption framerate {fps}\nduration {(end-fr)/fps:.9f}\n')
    return file,top


def _write_captions(job, rows, fps):
    d=job.d
    srt=d/'字幕.srt'
    with srt.open('x',encoding='utf-8') as file:
        for r in rows:
            file.write(f"{r['id']}\n{_srt(r['first'],fps)} --> {_srt(r['last'],fps)}\n")
            file.write('\n'.join(r['lines'])+'\n\n')
    save(d/'字幕入点.json',rows)
    if not rows:
        return []
    job.cmd('逐句检查字幕','node',_PRE,srt,output='字幕预检.json')
    return load(d/'字幕预检.json')['issues']


def _broll(selection, i, w, h, fps, n, base):
    path = jx_index.resolve(selection['id'])
    start,end,at = (_num(selection[k]) for k in ('start','end','at'))
    need(0 < end-start <= 90,'补画面需指定有效的原片区间。')
    video,_,fmt = jx_mix._info(path)
    duration = jx_mix._seconds(video,fmt) if video else None
    need(duration and end<=duration+.001,'补画面的出点超出可读视频。')
    a=round(at*fps)
    length=min(n-a,round((end-start)*fps))
    need(length>=1,'补画面落点超出净剪，或不足一帧。')
    # The selected source can be VFR or rotated. Normalize its frame clock first.
    inputs = [*_LOCAL,'-threads','2','-ss',str(start),'-t',str(end-start),'-i',path]
    graph = [
        f'[{i}:v:0]fps={fps}:start_time=0:round=near,'
        f'scale={w}:{h}:force_original_aspect_ratio=increase:force_divisible_by=2:reset_sar=1:'
        'out_color_matrix=bt709:out_transfer=bt709:out_primaries=bt709:out_range=tv:intent=perceptual,'
        f'crop={w}:{h},setsar=1,tpad=stop_mode=clone:stop=1,trim=end_frame={length},'
        f'settb=1/{fps},setpts=N+{a}[br]',
        f'[{base}][br]overlay=enable=\'between(n,{a},{a+length-1})\':eof_action=pass:repeatlast=0[roll]'
    ]
    info=dict(id=selection['id'],start=start,end=end,at=at,first=a,last=a+length,
              audio=False,fit='等比居中填充，检查边缘及内容是否完整')
    return inputs,graph,info


def _mix(selection, i, clean, stage, duration, warnings):
    path = jx_index.resolve_music(selection['id'])
    start, level = _num(selection.get('start',0)), _num(selection.get('volume',.12),1)
    # Use a single contiguous music excerpt. Never stitch or time-stretch the song.
    music = jx_mix._bed(stage,path,start,duration,'voice',warnings)
    length = music['duration']
    voice_lufs,_=jx_mix._meter(stage,clean,duration)
    music_lufs=music['input_lufs']
    need(voice_lufs and voice_lufs > -55,'原片音量过低，请先核实人声后再加音乐。')
    need(music_lufs and music_lufs > -55,'未检测到可用音乐，请更换曲目或入点。')
    # Level is linear, relative to dialogue loudness. Protection at -10 dB.
    gain = min(6,voice_lufs-music_lufs+min(-10,20*math.log10(level)))
    fade=min(1.0,length/3)
    samples=round(duration*48000)
    graph=[
        f'[0:a:0]aresample=48000,aformat=channel_layouts=stereo,'
        f'apad=whole_len={samples},atrim=end_sample={samples},asetpts=N/SR/TB,asplit=2[voice][side]',
        '[side]highpass=f=105,lowpass=f=4700[sc]',
        f'[{i}:a:0]volume={gain:.6f}dB,afade=t=in:d={min(.18,fade):.8f},'
        f'afade=t=out:st={length-fade:.8f}:d={fade:.8f}:curve=qsin,'
        f'apad=whole_len={samples},atrim=end_sample={samples},asetpts=N/SR/TB[bed]',
        '[bed][sc]sidechaincompress=threshold=0.035:ratio=3:attack=15:'
        'release=430:knee=3:link=maximum:detection=rms[duck]',
        '[voice][duck]amix=inputs=2:duration=first:normalize=0,aresample=96000,'
        'alimiter=limit=0.84:level=0:latency=1:attack=5:release=105,'
        f'aresample=48000,apad=whole_len={samples},atrim=end_sample={samples},asetpts=N/SR/TB[mixed]'
    ]
    music.update(id=selection['id'],start=start,volume=level,voice_lufs=voice_lufs,
                 gain_db=round(gain,4),voice_first=True,loop=False)
    return [*_LOCAL,'-i',stage/'bed.wav'],graph,music


def _reserved(timeline,analysis,protected,fps):
    """原片事件按采用区间映射。重复采用、切掉开头或重排后仍避开同一处反应。"""
    if not timeline:
        return
    uncertain=[s for s in (analysis or {}).get('sentences',[]) if s.get('uncertain')]
    for event in [*protected,*uncertain]:
        left,right=event['start']*fps,event['end']*fps
        for seg in timeline['segments']:
            a,b=max(left,seg['source_start']),min(right,seg['source_end'])
            if a<b:
                shift=seg['start_frame']-seg['source_start']
                yield ((a+shift)/fps,(b+shift)/fps)


def _pair(job, captions, options, stage, fps, roll):
    """The clean master and its word clocks stay read-only. Only the pack gets effects."""
    d=job.d
    job.check()
    job.event(4,'按已采用的口播原话匹配字效和提示音')
    skill=workflow.plugin('koubo_fx',workflow.K/'koubo_fx.py')
    timeline=load(d/'时间线.json') if (d/'时间线.json').is_file() else None
    analysis=load(d/'原片识别.json') if (d/'原片识别.json').is_file() else None
    exclude=[(roll['first']/fps,roll['last']/fps)] if roll else []
    protected=job.s.get('koubo',{}).get('protected',[])
    exclude.extend(_reserved(timeline,analysis,protected,fps))
    brief='\n'.join(options.get(k,'') for k in ('brief','style')).strip()
    plan=skill.prepare(d/'净剪.mp4',captions,fps,stage,
                       timeline=timeline,analysis=analysis,exclude=exclude,brief=brief,check=job.check)
    job.check()
    return skill,plan


def _plain_under_effects(rows,events):
    # Only the visible styling changes. Keep the original SRT, keys and correction history.
    return [dict(r,key='') if any(e['source_index']==r['source'] and
             e['start_frame']<r['last'] and r['first']<e['end_frame'] for e in events)
            else r for r in rows]


def package(job,captions,options):
    """Use the new dialogue master. Never resolve paths from browser input."""
    d=job.d
    clean=d/'净剪.mp4'
    output=d/'待审.mp4'
    need(clean.is_file() and not clean.is_symlink(),'缺少本机净剪母带。')
    need(not output.exists() and not (d/'电影记录.json').exists(),'请用新版本保存包装结果。')
    info=probe(clean)
    fps,n=job.s['fps'],job.s['frames']
    w,h=info['width'],info['height']
    need(info['fps']==fps and info['frames']==n and n>0 and w%2==h%2==0,'净剪规格或帧数与任务不一致。')
    fx=options.get('fx','keywords')
    need(fx in ('none','keywords','focus'),'不支持此动效。')
    rows=_layout(captions,fps,n,w,h)
    burn=bool(options.get('captions',True))
    music=options.get('music')
    broll=options.get('broll')
    if music and not _num(music.get('volume',.12),1):
        music=None
    if burn:
        need(rows,'尚无有效字幕，请检查识别结果。')
    job.event(4,f'整理净剪时码，逐句检查 {len(rows)} 条字幕')
    if (d/'字幕.srt').exists():
        job.archive('字幕.srt','字幕入点.json','字幕预检.json')
    issues=_write_captions(job,rows,fps)
    warnings=[]
    if any(r['estimated'] for r in rows):
        warnings.append('长句在原时段内按字宽分配为多条字幕，请核对声画落点。')
    if issues:
        warnings.append(f'字幕预检有 {len(issues)} 条需复看，见字幕预检.json。')
    baseline=custom.audit(clean,w,h,fps,n)
    record=dict(schema='liuliang.koubo-pack.v1',fps=fps,frames=n,size=[w,h],sentences=len(captions),
                captions=len(rows),burned=burn,fx=fx if burn else 'none',issues=len(issues),
                clean_sha256=sha(clean),srt_sha256=sha(d/'字幕.srt'),music=None,broll=None,
                audio_copy=not bool(music),warnings=warnings)
    with tempfile.TemporaryDirectory(dir=d,prefix='包装-') as tmp:
        stage=Path(tmp)
        target=stage/'output.mp4'
        args=[*_FF,*_LOCKED,clean]
        graph=[]
        idx=1
        video='0:v:0'
        if broll:
            job.event(4,'从镜寻读取补画面，保留口播原片的声音')
            ins,filters,record['broll']=_broll(broll,idx,w,h,fps,n,video)
            args+=ins
            graph+=filters
            video='roll'
            idx+=1
        effects=[]
        if burn and fx=='keywords' and job.s.get('kind')=='koubo':
            skill,plan=_pair(job,captions,options,stage,fps,record['broll'])
            record['koubo_fx']=plan
            effects=plan['events']
            warnings.extend(plan['warnings'])
            if effects:
                record['audio_copy']=False
                if not any('授权待核实' in msg for msg in plan['warnings']):
                    warnings.append('口播字效的配套音效授权待核实，公开使用前请核对许可。')
                job.event(4,f'已按原话搭配 {len(effects)} 处口播字效和提示音，配套音效授权待核实')
        if burn:
            job.event(4,'按净剪帧号排字幕，校对画幅和字宽')
            display=_plain_under_effects(rows,effects) if effects else rows
            file,top=_subtrack(job,stage,display,w,h,fps,n,fx)
            args+=[*_LOCAL,'-threads','1','-f','concat','-safe','0','-i',file]
            graph+=[f'[{video}][{idx}:v]overlay=x=0:y={top}:eof_action=pass:repeatlast=0[cap]']
            video='cap'
            idx+=1
        if music:
            job.event(4,'测量配乐响度，按人声动态压低伴奏')
            ins,filters,record['music']=_mix(music,idx,clean,stage,n/fps,warnings)
            filters.insert(-1,f'[duck]asplit=2[preMusic][bedForMix];[preMusic]apad=whole_len={round(n/fps*48000)},atrim=end_sample={round(n/fps*48000)}[musicStem]')
            filters[-1]=filters[-1].replace('[voice][duck]','[voice][bedForMix]')
            args+=ins
            graph+=filters
            idx+=1
        audio='mixed' if music else '0:a:0'
        if effects:
            video,audio=skill.attach(plan,stage,args,graph,idx,video,audio)
        job.check()
        if not graph:
            shutil.copyfile(clean,target)
        else:
            args+=['-filter_complex',';'.join(graph)]
            if burn or broll:
                args+=['-map',f'[{video}]','-c:v','libx264','-pix_fmt','yuv420p','-crf','16',
                       '-threads:v','5','-preset','veryfast','-fps_mode','passthrough']
            else:
                args+=['-map','0:v:0','-c:v','copy']
            if record['audio_copy']:
                args+=['-map','0:a:0','-c:a','copy']
            else:
                args+=['-map',f'[{audio}]','-c:a','aac','-b:a','256k']
            args+=['-map_chapters','-1','-map_metadata','-1','-movflags','+faststart',target]
            job.event(4,f'合成 {n} 帧画面，'+('直接复制净剪音轨' if record['audio_copy'] else '人声优先混音'))
            if music:args+=['-map','[musicStem]','-c:a','pcm_f32le','-ar','48000',stage/'music.wav']
            job.cmd('口播包装',*args)
            if music:(stage/'music.wav').replace(d/'独立配乐.wav')
        job.check()
        check=custom.audit(target,w,h,fps,n)
        if record['audio_copy']:
            need(baseline==check,'包装后音频包或时码发生变化。')
        if broll:
            jx_index.resolve(broll['id'])
        if music:
            jx_index.resolve_music(music['id'])
        need(sha(clean)==record['clean_sha256'],'制作期间净剪文件发生变化。')
        record.update(audio_check=check,output_sha256=sha(target))
        target.rename(output)
        save(d/'电影记录.json',record)
    return record


def _voice_check(job, clean, output):
    """Measure aligned 500 ms slices after downmix. A check, not word recognition."""
    with tempfile.TemporaryDirectory(dir=job.d,prefix='人声核对-') as tmp:
        files=[Path(tmp)/name for name in ('A.f32','B.f32')]
        for media,path in zip((clean,output),files):
            job.cmd('混音人声反查',*_FF,*_LOCKED,media,'-vn','-ac','1','-ar','16000','-f','f32le',path)
        x,y=[np.memmap(path,dtype='<f4',mode='r') for path in files]
        n=min(len(x),len(y),round(16000*job.s['frames']/job.s['fps']))
        step=8000
        rows=[]
        for start in range(0,n,step):
            a=x[start:min(start+step,n)].astype(np.float64)
            b=y[start:min(start+step,n)].astype(np.float64)
            rms=float(np.sqrt((a*a).mean()))
            if len(a)<800 or rms<.003:
                continue
            aa=float(a@a)
            bb=float(b@b)
            ab=float(a@b)
            corr=ab/max(1e-12,math.sqrt(aa*bb))
            rows.append(dict(at=start/16000,rms=round(rms,6),corr=round(corr,6),gain=round(ab/aa,6)))
        need(rows,'未检测到可比对的有效原声。')
        threshold=max(.003,float(np.percentile([r['rms'] for r in rows],75))*.37)
        hot=[r for r in rows if r['rms']>=threshold]
        median=float(np.median([r['corr'] for r in hot]))
        nlow=sum(r['corr']<.75 or r['gain']<.6 for r in hot)
        save(job.d/'人声校验.json',dict(threshold=threshold,rows=rows))
        return dict(median_corr=median,windows=len(hot),low_count=nlow,
                    passed=median>=.88 and nlow<=len(hot)*.08)


def review(job):
    d=job.d
    meta=load(d/'电影记录.json')
    source=d/'净剪.mp4'
    target=d/'待审.mp4'
    job.check()
    need(sha(source)==meta['clean_sha256'] and sha(target)==meta['output_sha256'],'包装结果已更改，需重新核对。')
    args=[sys.executable,'-B',HERE/'quality.py',d,'--fps',job.s['fps'],'--frames',job.s['frames']]
    if meta['audio_copy']:
        args+=['--baseline',source]
    job.event(5,'刘量审片 · 全片解码、画面时码和音轨复核')
    job.cmd('刘量审片',*args)
    result=load(d/'审片结果.json')
    need(result['sha256']==meta['output_sha256'] and result['passed'],'技术审片失败。')
    result['warnings']+=meta['warnings']
    if not meta['audio_copy']:
        job.event(5,'核对混音后的净剪人声位置与强度')
        checked=_voice_check(job,source,target)
        result.update(voice_check=checked,audio_equal=False)
        result['summary']+='，混音人声相关性中位数 %.3f'%checked['median_corr']
        if not checked['passed']:
            result['passed']=False
            result['errors'].append('混音后人声波形偏差较大，需重新核对配乐、音效和人声位置。')
            result['summary']='技术检查未通过。'+result['errors'][-1]
    save(d/'审片结果.json',result)
    need(result['passed'],result['summary'])
    return result
