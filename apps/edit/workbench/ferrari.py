"""法拉利。仅从当前任务的主时间线重建软件接力，完整复制双语母版的其余 GOP 和 AAC。"""
import argparse, hashlib, json, os, secrets, shutil, subprocess as sp, sys
from pathlib import Path

ROOT=Path(__file__).resolve().parent
PROJECT=ROOT.parents[1]/'法拉利-真人口播'
MASTER=PROJECT/'刘洋-法拉利拉大粪-中英双语版.mp4'
VFX=PROJECT/'增补/aiupdate/vfx'
OLD=ROOT.parent/'第二阶段/实测'
SK=Path(__file__).resolve().parents[3]/'skills'
K=SK/'liuliang-koubo-edit/scripts'
F=SK/'liuliang-film/scripts'
FF=['ffmpeg','-nostdin','-v','error','-xerror','-n']
START,EDIT,END,OUT,TOTAL=4329,4353,4581,4596,8782
EFFECT='shotcraft-attention-bounce'

def require(ok,text):
    if not ok: raise ValueError(text)

def read(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))

def write(path,doc):
    with path.open('x',encoding='utf8') as f: json.dump(doc,f,ensure_ascii=False,indent=2)

def sha(path):
    h=hashlib.sha256()
    with path.open('rb') as f:
        for b in iter(lambda:f.read(1<<20),b''):h.update(b)
    return h.hexdigest()

def run(*argv,output=None):
    with (output or Path(os.devnull)).open('wb') as out:
        sp.run(list(map(str,argv)),stdout=out,check=True)

def timeline(job):
    source=job/'时间线.json'
    data=read(source)
    original=read(OLD/'口播/时间线.json')
    expected=original['segments']
    require(data['schema']=='liuliang.dialogue.v1' and data['fps']==30 and data['segments']==expected and
            len(expected)==38 and data['round_trip_frames']==TOTAL and data['clean_info']['frames']==TOTAL,
            '不是本片 38 段统一时间线')
    require(sha(job/data['csv'])==data['csv_sha256']==original['csv_sha256'],'原工程剪辑表已变更')
    require((job/data['source']).resolve()==(PROJECT/'工程/src.mov').resolve(),'原片身份不符')
    clean=(job/data['clean']).resolve()
    require(clean.is_file() and clean.parent==job and clean!=MASTER.resolve(),'请使用本次任务从原片重剪的净剪')
    return clean

def render(job,d,ref):
    pid='tools'
    notes=OLD/'口播/听读.json'
    run(sys.executable,'-B',K/'koubo.py','shot',job/'时间线.json',pid,f'f{EDIT}',f'f{END}',
        '--context','24','--dir',d,'--notes',notes)
    plan=read(OLD/'电影/镜头.json')
    cfg=read(OLD/'电影/动效.json')
    cfg['版本']='v02'
    cfg['动作参考']=EFFECT if ref else None
    write(d/'动效.json',cfg)
    plan.update(version='v02',handoff='交接.json')
    plan['camera']['version']='本次 38 段重剪'
    for asset in plan['assets']:
        if asset['file'] in ('角色接力.py','动效.json'):
            asset['version']='v02'
    if ref:
        for event in plan['events']:
            if event['frame'] in cfg['重音']:event['picture']+='，小幅落地压缩后回稳'
    plan['sound']='工程回看听本次净剪原声。正式混音从既有双语版整轨复制，透明动画无声。'
    plan['assets'].append(dict(role='映序动作参考与重做依据',version='v02',file='手法.json'))
    write(d/'手法.json',dict(引用=ref,使用='按第 39、123、177 帧三次重音做预跳、轻微落地压缩与回稳。只用动作逻辑，未剪入参考片。' if ref else '未命中映序弹跳参考，仅沿用已验证的三角色接力。'))
    write(d/'镜头.json',plan)
    shutil.copyfile(ROOT/'接力.py',d/'角色接力.py')
    shutil.copytree(OLD/'电影/图标',d/'图标',ignore=shutil.ignore_patterns('.*'))
    py=Path.home()/'.local/share/uv/tools/rea-video/bin/python'
    run(py if py.is_file() else sys.executable,'-B',d/'角色接力.py',d/'叠加.mov')
    run(sys.executable,'-B',F/'shot.py',d/'镜头.json','--out',d/'预演',output=d/'预演记录.json')
    run(sys.executable,'-B',K/'merge.py',d/'交接.json',d/'镜头.json',d/'预演/核对.json',
        d/'局部回看.mp4','--draft-only',output=d/'合入核对.json')

def entry(file):
    p=str(file.resolve(strict=True))
    require(not any(c in p for c in "'\r\n"),'文件路径包含无法安全使用的字符')
    return "file '"+p+"'\n"

def subtitles(d):
    # 原制作工程直接输出的透明字幕片，逐帧与原片段表对齐。使用真实项目的逐词高亮和中英字形。
    result=[]
    data=read(VFX/'subs.json')
    for lang in ('中文','英文'):
        manifest=['ffconcat version 1.0\n']
        cursor=EDIT
        for i,row in enumerate(data,1):
            u,v=max(EDIT,row['u']),min(OUT,row['v'])
            if v<=u:continue
            require(cursor==u,'字幕重叠或缺失')
            cursor=v
            png=VFX/(f'sub/c{i}.png' if lang=='中文' else f'bilingual/en-{i}.png')
            result.append(dict(lang=lang,index=i,frames=[u,v],asset=str(png),sha256=sha(png)))
            manifest.extend([entry(png),'option framerate 30\n',f'duration {(v-u)/30:.9f}\n'])
        require(cursor==OUT,'字幕未覆盖整个替换区间')
        (d/(lang+'.ffconcat')).write_text(''.join(manifest))
    return result

def patch(d,clean):
    images=subtitles(d)
    args=['-filter_complex_threads','3','-ss',str(START/30),'-t','0.80','-threads','2','-i',MASTER,
          '-ss',str(EDIT/30),'-t',str((OUT-EDIT)/30),'-threads','3','-i',clean,'-threads','1','-i',d/'叠加.mov']
    for lang in ('中文','英文'):
        args+=['-f','concat','-safe','0','-protocol_whitelist','file','-threads','1','-i',d/(lang+'.ffconcat')]
    g=';'.join([
        '[0:v]trim=end_frame=24,settb=1/30,setpts=N,setsar=0/1[pre]',
        '[1:v]trim=end_frame=243,settb=1/30,setpts=N,setsar=0/1[clean]',
        '[2:v]settb=1/30,setpts=N[fx]',
        '[3:v]settb=1/30,format=yuva420p[zh]',
        '[4:v]settb=1/30,format=yuva420p[en]',
        '[clean][fx]overlay=alpha=straight:eof_action=pass:repeatlast=0[tools]',
        '[tools][zh]overlay=0:1662[title]',
        '[title][en]overlay=0:1758[full]',
        '[pre][full]concat=n=2:v=1:a=0,settb=1/30,setpts=N,setsar=0/1[video]'])
    # 与原双语版同样的 x264 参数，保证 SPS、PPS 和帧重排兼容。
    movie=d/'补片.mp4'
    run(*FF,*args,'-filter_complex',g,'-map','[video]','-an','-c:v','libx264','-threads','6',
        '-crf','15','-preset','veryfast','-pix_fmt','yuv420p','-color_primaries','bt709',
        '-color_trc','bt709','-colorspace','bt709','-fps_mode','cfr','-g','48',
        '-r','30','-video_track_timescale','15360','-movflags','+faststart',movie)
    write(d/'补片字幕.json',images)
    return movie

def probe(file):
    out=json.loads(sp.check_output(['ffprobe','-v','error','-show_entries',
        'stream=codec_type,extradata_hash,nb_frames,width,height,time_base,has_b_frames,avg_frame_rate,start_pts:packet=stream_index,pts,dts,duration,flags,data_hash',
        '-show_data_hash','sha256','-of','json',str(file)]))
    streams=out['streams']
    frames=[[p for p in out['packets'] if p['stream_index']==i] for i in range(len(streams))]
    return streams,frames

def assemble(d,base,patch,out,a,b,n,with_audio=True):
    ss,old=probe(base)
    ps,video=probe(patch)
    require(len(ss)==1+int(with_audio) and len(ps)==1,'视频或声轨数量不符')
    require(ss[0]['has_b_frames']==2 and ss[0]['time_base']=='1/15360' and ss[0]['avg_frame_rate']=='30/1',
            '母版时基或 B 帧重排与工程不符')
    require(len(video[0])==b-a and all(ss[0][k]==ps[0][k] for k in
        ('extradata_hash','time_base','width','height','has_b_frames','avg_frame_rate','start_pts')),
        '补片与母版编码参数不兼容')
    require(len(old[0])==n and all('K' in old[0][j]['flags'] and old[0][j]['pts']==j*512 for j in [a,b]),
        '母版关键帧位置变化')
    # ffconcat 按解码时戳截尾。以相邻 DTS 中点避开取整误差，下一段按实际显示时长接续。
    cut=(old[0][a-1]['dts']+old[0][a]['dts'])/30720
    join=d/'续接.ffconcat'
    join.write_text('ffconcat version 1.0\n'+entry(base)+f'outpoint {cut:.9f}\nduration {a/30:.9f}\n'
        +entry(patch)+f'duration {(b-a)/30:.9f}\n'+entry(base)+f'inpoint {b/30:.9f}\n')
    args=['-f','concat','-safe','0','-protocol_whitelist','file','-auto_convert','0','-i',join]
    if with_audio:args+=['-i',base,'-map','0:v:0','-map','1:a:0','-map_metadata','1']
    else:args+=['-map','0:v:0','-an']
    run(*FF,'-copyts',*args,'-c','copy','-movflags','+faststart',out)
    ns,new=probe(out)
    require(ss==ns,'输出编码头、时基或规格发生变化')
    require(new[1:]==old[1:],'AAC 包内容、数量或音轨时码发生变化')
    require(new[0][:a]==old[0][:a] and new[0][b:]==old[0][b:],'更换区外有视频包变化')
    require(len(new[0])==n and sorted(p['pts'] for p in new[0])==[512*i for i in range(n)]
            and all(p['dts']==(i-2)*512 and p['duration']==512 for i,p in enumerate(new[0])),
            '输出帧数或时码不连续')
    return dict(video_packets=n,copied_video_packets=n-b+a,reencoded_video_packets=b-a,
                copied_audio_packets=len(old[1]) if with_audio else 0,
                video_outside_identical=True,audio_identical=with_audio,pts_continuous=True)

def main(job):
    job=job.resolve(strict=True)
    clean=timeline(job)
    opinion=read(job/'电影意见.json') if (job/'电影意见.json').is_file() else {}
    selections=read(job/'选材.json')
    items=selections.get('items',[]) if isinstance(selections,dict) else selections
    ref=next((i for i in items if isinstance(i,dict) and i.get('id')==EFFECT),None)
    d=job/'电影'
    out=job/'待审.mp4'
    record=job/'电影记录.json'
    require(not (out.exists() and record.exists()),'电影阶段已完成，请勿覆盖')
    # 同一任务中取消后只重做这一阶段，保留旧尝试供查因、核对用量。
    if d.exists():
        require(d.is_dir() and not d.is_symlink() and ((d/'本次尝试.json').is_file() or not any(d.iterdir())),'已有未识别的镜头目录')
        archived=d.with_name('电影中断-'+secrets.token_hex(4))
        d.rename(archived)
        for src in (out,record):
            if src.is_file():src.rename(archived/src.name)
    require(not out.exists() and not record.exists(),'已有未识别文件，拒绝覆盖')
    d.mkdir(exist_ok=False)
    write(d/'本次尝试.json',dict(job=job.name,timeline=sha(job/'时间线.json')))
    print('制作原声锁定的透明接力动画',flush=True)
    render(job,d,ref)
    print('从新净剪重建软件镜头与两行字幕',flush=True)
    clip=patch(d,clean)
    print('复制既有镜头与 AAC，逐包检查接缝',flush=True)
    draft=d/'合入中.mp4'
    checks=assemble(d,MASTER,clip,draft,START,OUT,TOTAL)
    require(not out.exists(),'待审文件已存在')
    draft.rename(out)
    report=dict(schema='liuliang.film-run.v1',skill='liuliang-film',baseline=str(MASTER),file=out.name,
        sha256=sha(out),source_timeline_sha256=sha(job/'时间线.json'),clean=str(clean),fps=30,
        frames=TOTAL,duration=TOTAL/30,shot=[EDIT,END],allowed_frames=[EDIT,OUT],gop=[START,OUT],
        source_segments=read(d/'交接.json')['segments'],reference=ref,agent=opinion,
        notes='本次新净剪重建 4353 至 4595 帧，前 228 帧用顶栏角色接力。其余 15 帧消除旧图标尾迹。前 24 帧随完整 GOP 编码。其它镜头和整条双语母版混音按包复制。使用原工程逐句中英透明字幕，未嵌入映序参考预览。',
        packet_check=checks,subtitles='电影/补片字幕.json',camera='电影/镜头.json',
        preview='电影/预演/预演.mp4',costs='本机透明层、预演、局部确认各 1 次，补片与合入各 1 次。无外部视频生成，模型用量依任务记录。')
    write(d/'新记录.json',report)
    (d/'新记录.json').rename(record)
    print(json.dumps(checks,ensure_ascii=False),flush=True)

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('job',type=Path)
    main(parser.parse_args().job)
