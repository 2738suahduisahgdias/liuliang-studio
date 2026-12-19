"""建立或复验一个本地恒帧率单镜包，输入为导演记录和主剪只读交接单。"""
import argparse
import csv
import hashlib
import json
import subprocess as sp
import sys
from fractions import Fraction
from pathlib import Path

FF = ['ffmpeg','-nostdin','-xerror','-v','error','-n']
LOCAL = ['-protocol_whitelist','file','-i']

def require(ok, why):
    if not ok:
        raise ValueError(why)

def load(path):
    return json.loads(path.read_text(encoding='utf-8'))

def fingerprint(path):
    d = hashlib.sha256()
    with path.open('rb') as f:
        for chunk in iter(lambda:f.read(1048576),b''):
            d.update(chunk)
    return d.hexdigest()

def inspect(path, size, fps, count, silent=False):
    # Compare actual presentation timestamps with the CFR grid, including the tail.
    data = json.loads(sp.check_output(['ffprobe','-v','error','-protocol_whitelist','file',
        '-show_entries','stream=codec_type,width,height,avg_frame_rate,time_base,pix_fmt,duration_ts:frame=media_type,best_effort_timestamp',
        '-of','json',str(path)]))
    videos = [s for s in data['streams'] if s['codec_type']=='video']
    audios = [s for s in data['streams'] if s['codec_type']=='audio']
    require(len(videos)==1 and not (silent and audios), f'{path.name} 视频或音轨数量有误')
    v = videos[0]
    require((v['width'],v['height'])==size and Fraction(v['avg_frame_rate'])==fps,
            f'{path.name} 画幅或帧率有误')
    pts = [int(f['best_effort_timestamp']) for f in data['frames'] if f['media_type']=='video']
    unit = Fraction(v['time_base'])
    require(len(pts)==count and pts[0]==0, f'{path.name} 应从 0 开始，要求 {count} 帧，实得 {len(pts)} 帧')
    require(all(abs(p*unit-i/fps)<=unit/2 and (i==0 or p>pts[i-1]) for i,p in enumerate(pts)),
            f'{path.name} 逐帧时间戳偏移')
    require(abs(int(v['duration_ts'])*unit-count/fps)<=unit/2, f'{path.name} 帧尾时长不符')
    return dict(frames=count,pix_fmt=v['pix_fmt'],audio_tracks=len(audios))

def alpha(path, size, count):
    # Require a real alpha plane and look at all pixels, including the handles.
    cmd = FF+LOCAL+[str(path),'-vf','alphaextract','-pix_fmt','gray','-f','rawvideo','-']
    first, last, clear = None, None, False
    n = size[0]*size[1]
    with sp.Popen(cmd,stdout=sp.PIPE) as p:
        for i in range(count):
            frame = p.stdout.read(n)
            if len(frame)!=n:
                break
            clear |= b'\x00' in frame
            if frame.count(0) != n:
                if first is None:
                    first=i
                last=i
        require(not p.stdout.read() and p.wait()==0 and len(frame)==n, '透明通道解码或帧数错误')
    require(clear and first is not None, '透明层须包含可见内容及全透明像素')
    return [first,last+1]

def execute(a):
    plan = a.plan.resolve()
    rec = load(plan)
    root = plan.parent
    handoff = (root/rec['handoff']).resolve()
    job = load(handoff)
    require(job['schema']=='liuliang.shot.v1' and job['shot_id']==rec['shot_id'], '镜号或交接版本不符')
    layer = rec['layer']
    require(layer in ('overlay','picture') and layer in job['editable'] and layer not in job['locked'],
            '未开放该层')
    require(not set(job['editable']).intersection(job['locked']), '开放与锁定冲突')
    start,end,h = (job[k] for k in ('start_frame','end_frame','context_frames'))
    size = (job['width'],job['height'])
    fps = Fraction(str(job['fps']))
    require(all(type(v)==int for v in (start,end,h,*size)) and 0<=h<=start<end and min(size)>0 and fps>0,
            '帧范围、画幅或帧率错误')
    count = end-start
    overlay = layer=='overlay'
    require((not overlay and not h) or job.get('base'), '缺基准片。独立画面预演请设余量 0')
    require(overlay or not h, '独立画面预演只接收无余量镜头，带余量的替换由主剪完成')
    require(all(rec['camera'].get(k) for k in ['version','entry','exit']) and rec['version'] and rec['assets']
            and rec['sound'] and rec['events'], '缺机位、版本、资产或声画记录')
    rows = []
    for e in rec['events']:
        f=e['frame']
        require(type(f)==int and 0<=f<count and e['picture'] and e['sound'], '声画节点越界或缺描述')
        rows.append([f,start+f,h+f,format(float((start+f)/fps),'.6f'),e['picture'],e['sound'],e.get('pan','')])
    media = root/rec['movie']
    files = {'plan':plan,'handoff':handoff,'movie':media}
    for item in rec['assets']:
        require(item['role'] and item['version'],'资产须有用途和版本')
        files['asset/'+item['file']]=root/item['file']
    if overlay:
        files['base'] = base = (handoff.parent/job['base']).resolve()
        require(job.get('base_frames',count+2*h)==count+2*h and job.get('base_start_frame',start-h)==start-h,
                '基准余量或起帧不符')
    if job.get('timeline'):
        files['timeline'] = (handoff.parent/job['timeline']).resolve()
    hashes = {k:fingerprint(v) for k,v in files.items()}
    for name in ('base','timeline'):
        if name+'_sha256' in job:
            require(hashes.get(name)==job[name+'_sha256'], f'{name} 与交接单指纹不符')
    if a.verify:
        old = load(a.verify)
        changes = [k for k in hashes.keys() | old['sha256'].keys() if hashes.get(k)!=old['sha256'].get(k)]
        require(not changes, '旧验收失效，请检查 '+', '.join(changes))
    report = {'shot_id':rec['shot_id'],'version':rec['version'],'layer':layer,'sha256':hashes,
              'movie':inspect(media,size,fps,count,overlay)}
    if overlay:
        report['base']=inspect(base,size,fps,count+2*h)
        if 'speech' in job['locked']:
            require(report['base']['audio_tracks'], '基准缺少锁定口播')
        report['visible_span']=alpha(media,size,count)
    if a.out:
        out = a.out
        out.mkdir(parents=True,exist_ok=False)
        with (out/'声画节点.csv').open('x',encoding='utf-8-sig',newline='') as f:
            writer=csv.writer(f)
            writer.writerow(['镜内帧','成片帧','预演帧','成片秒','画面','声音','声像'])
            writer.writerows(sorted(rows))
        if overlay:
            # Use the same CFR time base on both sides. Do not extend the overlay's last frame.
            graph = (f'[0:v]settb=1/({fps}),setpts=N[b];[1:v]settb=1/({fps}),setpts=N+{h}[o];'
                     '[b][o]overlay=alpha=straight:eof_action=pass:repeatlast=0[v]')
            cmd = FF+LOCAL+[str(base)]+LOCAL+[str(media),'-filter_complex',graph,'-map','[v]','-map','0:a:0?']
        else:
            cmd = FF+LOCAL+[str(media),'-map','0:v','-map','0:a:0?']
        proxy = out/'预演.mp4'
        small = tuple(max(2,round(z*min(1,960/max(size))/2)*2) for z in size)
        sp.run(cmd+['-s:v','%dx%d'%small,
              '-c:v','libx264','-preset','veryfast','-crf','17','-pix_fmt','yuv420p','-c:a','aac',
              '-movflags','+faststart',str(proxy)],check=True)
        report['proxy']=inspect(proxy,small,fps,count+2*h)
        source = report['base'] if overlay else report['movie']
        require(bool(report['proxy']['audio_tracks'])==bool(source['audio_tracks']), '预演丢失声音')
        for f,title in ((h,'首帧'),(h+count-1,'尾帧')):
            sp.run(FF+LOCAL+[str(proxy),'-vf',f'select=eq(n\\,{f})','-frames:v','1',str(out/(title+'.png'))],check=True)
        require(hashes=={k:fingerprint(v) for k,v in files.items()}, '渲染中输入发生变化，不签发核对记录')
        (out/'核对.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
    print(json.dumps(report,ensure_ascii=False,indent=2))

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('plan',type=Path)
    parser.add_argument('--verify',type=Path,help='比较前次核对.json 中的依赖')
    parser.add_argument('--out',type=Path,help='写新目录，生成预演、首尾帧、节点表和核对记录')
    try:
        execute(parser.parse_args())
    except (KeyError,TypeError,ValueError,ZeroDivisionError,OSError,sp.CalledProcessError) as err:
        sys.exit(f'单镜检查中止，{err}')
