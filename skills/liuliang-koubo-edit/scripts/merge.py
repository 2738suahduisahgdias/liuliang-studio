"""Return one silent, authorized picture overlay to the speech editor. Never rewrite the main edit."""
import argparse, hashlib,json,subprocess as sp,sys
from pathlib import Path
from fractions import Fraction

def need(c,msg):
    if not c: raise ValueError(msg)
def digest(p):
    h=hashlib.sha256()
    with p.open('rb') as f:
        for b in iter(lambda:f.read(1048576),b''): h.update(b)
    return h.hexdigest()
def load(p):return json.loads(p.read_text(encoding='utf-8-sig'))
def inspect(p,count,w,h,fps,track):
    cmd=['ffprobe','-v','error','-protocol_whitelist','file','-of','json','-show_streams','-show_packets',
         '-show_entries','packet=stream_index,pts,dts,duration','-i',str(p)]
    src=json.loads(sp.check_output(cmd))
    videos=[v for v in src['streams'] if v['codec_type']=='video']
    audios=[v for v in src['streams'] if v['codec_type']=='audio']
    need(len(videos)==1 and len(audios)==track,'基准需一条原声，叠加层必须无声')
    v=videos[0]
    need((v['width'],v['height'])==(w,h) and Fraction(v['avg_frame_rate'])==fps,'画幅或帧率有误')
    if not track:need(v['pix_fmt'].startswith(('argb','rgba','yuva','gbrap','bgra','abgr')),'必须有透明通道')
    tb=Fraction(v['time_base'])
    stamps=sorted(x['pts'] for x in src['packets'] if x['stream_index']==v['index'])
    need(len(stamps)==count and all(abs(t*tb-Fraction(i,fps))<=tb/2 for i,t in enumerate(stamps)),'帧数或显示时间有误')
    if track:
        audio=audios[0]
        times=[(r.get('pts'),r.get('dts'),r.get('duration')) for r in src['packets'] if r['stream_index']==audio['index']]
        return (audio['time_base'],times,sp.check_output(['ffmpeg','-v','error','-protocol_whitelist','file','-i',str(p),'-map','0:a:0','-c','copy','-f','hash','-']))
def merge(job,plan,verified,out,draft_only=False):
    j=load(job); m=load(plan); v=load(verified)
    need(j['schema']=='liuliang.shot.v1' and j['shot_id']==m['shot_id']==v['shot_id'],'交接版本不符')
    need(j['editable']==['overlay'] and m['layer']==v['layer']=='overlay','未授权叠加')
    need(set(j['locked'])>={'speech','duration','background','adjacent'},'缺少锁定项')
    need((plan.parent/m['handoff']).resolve()==job.resolve(),'镜头引用了不同交接单')
    s=Path(__file__).resolve().parents[2]/'liuliang-film/scripts/shot.py'
    need(s.is_file(),'请将电影和口播两个技能安装在同一技能目录')
    sp.run([sys.executable,str(s),str(plan),'--verify',str(verified)],check=True,stdout=sp.DEVNULL)
    b=job.parent/j['base'];fx=plan.parent/m['movie']
    need(digest(b)==j['base_sha256'] and digest(job.parent/j['timeline'])==j['timeline_sha256'],'基准或时间线已改变')
    n=j['end_frame']-j['start_frame'];k=j['context_frames']; fps=j['fps']; wh=(j['width'],j['height'],fps)
    orig=inspect(b,n+2*k,*wh,1);inspect(fx,n,*wh,0)
    graph=(f'[0:v]settb=1/({fps}),setpts=N[b];[1:v]settb=1/({fps}),setpts=N+{k}[o];'
           f"[b][o]overlay=alpha=straight:eof_action=pass:repeatlast=0:enable='between(n,{k},{k+n-1})'[v]")
    need(not out.exists(),'输出已存在')
    sp.run(['ffmpeg','-v','error','-xerror','-n','-nostdin','-protocol_whitelist','file','-i',str(b),
            '-protocol_whitelist','file','-i',str(fx),'-filter_complex',graph,'-map','[v]','-map','0:a:0',
            '-c:v','libx264','-preset','veryfast','-threads','4','-crf','13','-pix_fmt','yuv420p','-c:a','copy','-movflags','+faststart',str(out)],check=True)
    need(inspect(out,n+2*k,*wh,1)==orig,'原声或音频时间戳改变，不能交付')
    import sys as _sys
    from pathlib import Path as _Path
    _sys.path.insert(0,str(_Path(__file__).resolve().parent))
    from ll_av_gate import require_output
    if not draft_only:require_output(out,cuts=[k/fps,(k+n)/fps] if k else [])
    print(json.dumps(dict(status='未审草稿' if draft_only else '已核验',shot=j['shot_id'],frames=n+2*k,locked_audio=True,file=str(out),sha256=digest(out)),ensure_ascii=False))

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    for name in ('job','plan','verified','out'):p.add_argument(name,type=Path)
    p.add_argument("--draft-only",action="store_true",help="仅限未审的中间合成")
    try:merge(**vars(p.parse_args()))
    except (KeyError,TypeError,ValueError,OSError,sp.CalledProcessError) as e:sys.exit('未完成合入，'+str(e))
