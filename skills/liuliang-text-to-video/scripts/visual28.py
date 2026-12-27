"""Real screen recordings, task results, verified library originals and grouped cards."""
from pathlib import Path
import json,math,re
import ll_rules28 as rule
from ll_rules28 import need,text
# 句意提供选镜候选，定稿与导演逐镜选择分别保存。
_SCENES = {
    'contrast': ('前后对比', r'原来|以前|如今|过去|相比|变成|从.+到|原本|现在只', '同一对象前后状态并列，交代改变的条件'),
    'problem': ('问题现场', r'难题|来不及|太慢|找不到|困扰|为什么|怎么办|没时间|卡在|反复|费劲|熬夜', '用具体阻碍和人物反应交代问题'),
    'operation': ('操作过程', r'(?:点击|点开|按下|上传|导入|输入|拖入|选择|打开|一键)', '跟随主体动作，保留触发、反馈与结果'),
    'result': ('结果验证', r'生成|出片|交付|导出|得到|完成|结果|成功|到账|做完', '展示本次动作产生的实际结果'),
    'count': ('规模与分类', r'全库|一共|共计|[零一二三四五六七八九十百千万\d,]+[多余+＋]*[个条套种项份张]', '用分类、实物集合或目录体现规模'),
    'metric': ('指标变化', r'[％%]|增长率|点击率|转化率|占比|翻倍|提高|下降|节省|减少', '同屏对照基准、时间和单位'),
    'cost': ('价格与用时', r'成本|价格|预算|工时|分钟|小时|[0-9一二三四五六七八九十百千万]+[元块秒]|便宜|省钱', '让标价、计时或过程对照支持文案'),
    'detail': ('产品细节', r'纹理|质感|材质|触感|开盖|结构|手感|装配|握住|细节|做工', '用近景展示材质、接触点和反馈'),
    'person': ('人物反应', r'顾客|观众|店主|客户|团队|说过|笑了|回忆|当时|有一次|同事', '保留人物关系、现场动作与原声'),
    'place': ('环境实景', r'抵达|走进|店里|门口|出发|旅途|街道|海边|现场|工厂|车间|清晨|黄昏', '用环境全景接主体的连续动作'),
    'works': ('作品展示', r'作品集|案例集|我的作品|成片合集|代表作', '按主题组织有出处的作品'),
    'site': ('入口与导航', r'官网|主页|首页|控制台|工作台|入口', '展示用户如何找到对应页面或功能'),
    'open': ('获取与使用', r'开源|下载|领取|源码|安装|免费使用', '展示实际获取路径及可用范围'),
    'action': ('主体动作', r'.+', '根据主体和动作选择实景，接续前后镜头'),
}

def chapters(plan):
    cues=plan['cues']
    out=[]
    for i,c in enumerate(cues):
        t=c['text']
        prev=cues[i-1]['text'] if i else ''
        nxt=cues[i+1]['text'] if i+1<len(cues) else ''
        parts=[v.strip() for v in re.split(r'[，。！？；,;!?]|(?:但是|而是|其实|重点是|关键是|真正要)',t) if v.strip()]
        scores={}
        for j,part in enumerate(parts):
            if re.search(r'^(?:并非|不(?:是|要|用|必|靠|需要|看|讲|谈|展示)|无需|别|没有必要|跳过|并不|未曾|拒绝)',part):
                continue
            for role,(_,pattern,_) in _SCENES.items():
                if role=='action':continue
                hit=re.search(pattern,part)
                if not hit:continue
                if re.search(r'(?:不要|不用|无需|并非|不是|别|不必|不靠|无需展示|不需要)[^，。]{0,5}$',part[:hit.start()]):continue
                score=2+j+int(bool(re.search(pattern,prev+nxt)))
                if role in ('site','open') and not re.search(r'访问|打开|进入|下载|安装|找到|领取|查看|获取|点击|点开|地址|入口|链接|在哪',part):
                    score-=2
                if role in ('site','open','operation') and re.search(r'提到|听说|以为|这几个字|口号|不代表|并非|不等于',part):continue
                if role in ('contrast','problem','metric','cost'):score+=1
                if score>0 and score>scores.get(role,(0,''))[0]:scores[role]=(score,part)
        if re.search('原来.+现在|从.+到|以前.+如今',t):scores['contrast']=(5,t)
        if not scores and prev and re.match(r'^(这样|这时|然后|接着|它|这里|这一步)',t):
            scores[out[-1]['expected'][0]]=(1,t)
        ranked=sorted(scores,key=lambda k:-scores[k][0])[:3] or ['action']
        keywords=list(dict.fromkeys(scores.get(k,(0,t))[1] for k in ranked))
        out.append(dict(start=c.get('start'),end=c.get('end'),line=t,
                        expected=ranked,重点文案=keywords,
                        重点关键词=list(dict.fromkeys(m.group() for k in ranked if k!='action'
                            for m in re.finditer(_SCENES[k][1],scores[k][1]))) or keywords,
                        画面建议=[dict(类型=_SCENES[k][0],拍法=_SCENES[k][2]) for k in ranked]))
    return out


def inventory(folder):
    import catalog_check
    stats=catalog_check.audit(folder)
    rows=json.loads((folder/'全量目录.json').read_text(encoding='utf-8-sig'))
    index={a['id'] for a in rows}
    data=json.loads((folder/'engineering.json').read_text(encoding='utf-8-sig'))
    need(len(data['items'])==data['count'],'工程区载入不全')
    return stats,{'motiongit-'+a['id']:a for a in data['items'] if 'motiongit-'+a['id'] in index}
def entry(x,base,registry,section):
    import fx_guard as guard
    role=x.get('role','effect')
    need(role in ('effect','site','open','operation','result','work','original'),'未知素材用途')
    if role=='effect':
        k=x['effect_id']
        if k in registry:
            a=registry[k];slug=a['id'].replace('/','__')
            need(re.fullmatch(r'[\w.\-]+',slug) and a.get('previewAvailable') and a['previewUrl'].endswith('/'+slug+'/preview.mp4'),'工程区原件路径不一致')
            candidates=[guard.LIBRARY/'engineering/motiongit'/slug/'preview.mp4',guard.SFX/slug/'preview.mp4']
            src=next((p.resolve() for p in candidates if p.is_file() and not p.is_symlink() and p.resolve().is_relative_to(p.parents[1].resolve())),None)
            need(src and rule.sha(src)==x.get('sha256'),'工程原件缺失或指纹变化')
            group=x.get('group') or a['categories'][0]
            need(group in a['categories'],'工程分类不一致')
            title=a['name']
        else:
            item,src=guard.resolve(x,base);title=item['title'];group=item['group'] or item['kind']
        if 'file' in x:need((base/x['file']).resolve()==src,'库外替换')
    else:
        need(not x.get('effect_id'),'原片不可冒充库内特效')
        src=(base/x['file']).resolve(strict=True)
        need(rule.sha(src)==x.get('sha256'),'原件已换版')
        k=x.get('id');title=x.get('title') or src.stem;group=x.get('group') or role
        need(text(k) and text(x.get('provenance')),'请登记真实来源和编号')
        if role=='work':need(section=='portfolio' and x.get('owner')=='user','旧成片仅用于个人作品展示')
        if role=='original':need(section=='footage' and x.get('originalTake') is True,'原拍只用于实拍段')
        if role in ('site','open','operation'):need(section=='capture' and x.get('recorded') is True,'实录必须登记真实捕获')
        if role in ('operation','result'):need(text(x.get('job')),'缺任务编号')
        if role=='operation':need(text(x.get('feedback')),'缺真实点击反馈')
        if role=='result':
            need(section=='output','任务结果仅用于出片展示')
            status=(base/x['statusFile']).resolve(strict=True)
            r=json.loads(status.read_text(encoding='utf-8-sig'))
            need(r.get('id')==x['job'] and r.get('state')=='done' and r.get('approved') is True and (status.parent/r['file']).resolve()==src,'未放行或结果不对应')
    rule.block(title+' '+src.name+' '+group)
    return dict(id=k,effect_id=k if role=='effect' else None,source=str(src),sha256=rule.sha(src),title=title,group=group,role=role,job=x.get('job'),source_in=x.get('in',0),speed=x.get('speed',1))
def build(cfg,base,modes,excluded):
    reg={};stats={}
    if cfg.get('inventory'):stats,reg=inventory(base/cfg['inventory'])
    proof={}
    for mode in modes:
        seen=set(excluded);ids=set();out=[];jobs=set()
        for i,raw in enumerate(cfg['shots']):
            x={**raw,**raw.get(mode,{})};section=x.get('section','effects')
            wall=x.get('rows')
            need('rows' not in x or bool(wall),'空卡墙')
            if wall:need(section in ('effects','portfolio'),'动态墙用途不符')
            rows=[[entry(q,base,reg,section) for q in row]for row in wall] if wall else [[entry(x,base,reg,section)]]
            count=rule.matrix(rows)
            if wall:
                need(count>1 and all(r['role']==('work' if section=='portfolio' else 'effect') for row in rows for r in row),'作品和特效不可混用')
                need(not x.get('title'),'卡墙禁止标题遮挡')
            if 'counter' in x:
                v=x['counter'];need(wall and len(rows)>1 and count>3,'数量必须多排多源')
                need(stats and type(v) is int and v>0 and (v==stats['total'] or (x.get('plus') is True and v<stats['total']<v+10**(len(str(v))-len(str(v).rstrip('0'))))),'数量口径与全库不符')
            for row in rows:
                for a in row:
                    h=a['sha256'];role=a['role']
                    need(h not in seen and a['id'] not in ids,'重复镜头或近期已使用')
                    if role=='operation':jobs.add(a['job'])
                    if role=='result':need(a['job'] in jobs,'不同任务不能拼接')
                    seen.add(h);ids.add(a['id'])
            out.append(dict(rows[0][0],shot=i+1,start=x.get('start'),end=x.get('end'),**({'rows':rows} if wall else {})))
        need(out,'空镜头表');proof[mode]=out
    return proof
def pre(cfg,p,modes,proof,edge):
    import check_direction
    need(edge>=1080,'短边至少 1080')
    need(cfg.get('state','make')=='make','当前任务未进入制作阶段')
    need(cfg.get('voiceSpeed',1)==1,'禁止调速人声')
    for mode in modes:
        d=cfg['direction'][mode];check_direction.check(d,'preflight')
        need(d['画幅'] in (('16:9','横版') if mode=='wide' else ('9:16','竖版')),'分镜与实际画幅不符')
        need(abs(d['时长']-p['frames']/p['fps'])<.0001,'定稿时长不符')
        need(''.join(c['text'] for c in p['cues'])==d.get('定稿',''),'定稿与实际口播轴不符')
        need(len(d['分镜'])==len(proof[mode]),'逐镜证据不匹配')
        W=round(edge*16/9/2)*2;H=edge
        if mode=='tall':W,H=H,W
        for i,rec in enumerate(proof[mode]):
            x={**cfg['shots'][i],**cfg['shots'][i].get(mode,{})}
            s=d['分镜'][i];f=p['fps'];dur=(x['end']-x['start'])/f
            need(abs(s['起']*f-x['start'])<.51 and abs(s['止']*f-x['end'])<.51,'镜头时间与分镜不符')
            need(not x.get('title') or (x.get('emphasis') and len(x['title'])<=16),'禁止逐句大字报')
            if s.get('数量展示'):need('counter' in x,'缺数字动画')
            role={'官网':'site','工作台':'operation','开源':'open','一键':'operation'}.get(s.get('类型'))
            if role:need(rec['role']==role,'分镜用途与实录来源不符')
            if role=='operation' and s.get('任务ID'):need(s['任务ID']==rec['job'],'任务ID不匹配')
            if 'rows' in rec:
                need(s.get('分排')==[[{k:a[k] for k in ('id','group','sha256')} for a in row]for row in rec['rows']],'实用卡面与预检清单不符')
                need(s.get('成批') and x.get('layout','full')=='full','须预检独立分排')
            elif s.get('成批') or s.get('转牌'):raise ValueError('分镜声明多源，实际只有单源')
            for row in rec.get('rows',[[rec]]):
                for a in row:
                    n=a['source_in'];v=a['speed']
                    need(rule.number(v) and 0<v<=16 and rule.number(n) and n>=0,'原件速度或入点错误')
                    w,h,total=rule.hd(a['source'])
                    need(n+v*dur<=total+.04,'原件时长不足')
                    if 'rows' in rec or a['role'] in ('site','open','operation'):
                        rule.dynamic(a['source'],n,v*dur)
                    if 'rows' not in rec:
                        _,_,rw,rh=x.get('rect',[0,0,w,h]);z=max(x.get(t,[0,0,1])[2] for t in ('focus','to'))
                        if x.get('layout','full')=='full':need(rw>=W*z and rh>=H*z,'镜头推近会放大低清原件')
                        if a['role'] in ('site','open','operation'):need('to' not in x,'禁止实录漂移')
        for c in chapters(p):
            view=[r for r in proof[mode] if r['start']<c['end'] and r['end']>c['start']]
            if re.search('资源|全库',c['line']):
                counts=[{**cfg['shots'][r['shot']-1],**cfg['shots'][r['shot']-1].get(mode,{})}.get('counter') for r in view]
                if not any(x is not None for x in counts):continue
                for val in re.findall(r'(\d[\d,]*)\s*[+多余]?\s*[种个项]\s*(?:视频)?(?:创作)?资源',c['line']):
                    need(int(val.replace(',','')) in counts,'定稿数字与动画不符')
def frames(x,fps,w,h,decode,paint,font,idx):
    import cv2 as cv,numpy as np
    import contextlib
    rows=x['_cards'];top=h//6 if 'counter' in x else h//32
    gap=max(5,w//120);ch=(h-top-gap)//len(rows)
    need(ch>gap,'行数过多，请分批')
    span=x['end']-x['start']
    with contextlib.ExitStack() as stack:
        cells=[]
        for r,row in enumerate(rows):
            cw=(w-gap)//len(row)
            need(cw>gap,'列数过多，请分批')
            for k,a in enumerate(row):
                q=dict(file=a['source'],start=x['start'],end=x['end'],speed=a['speed'])
                q['in']=a['source_in']
                stream=stack.enter_context(contextlib.closing(decode(q,fps)))
                cells.append((r,k,cw,stream))
        for j in range(span):
            canvas=np.full((h,w,3),(255,242,219),np.uint8)
            if 'counter' in x:
                u=min(1,(j+1)/max(1,min(.55*fps,span*.65)))
                paint(canvas,font,idx,format(round(x['counter']*(1-(1-u)**4)),',')+('+' if u==1 and x.get('plus') else ''),.077,round(top*.64),'#ec591e')
            for r,k,cw,stream in cells:
                im=next(stream);ih,iw=im.shape[:2]
                scale=min((cw-gap)/iw,(ch-gap)/ih,1.)
                u=max(0,min(1,(j+1-(r*2+k)*min(.04*fps,span/(4*(len(rows)*2+len(rows[r])))))/max(1,min(.35*fps,span*.43))))
                angle=math.pi*.5*(1-u)**2
                ww=iw*scale*math.cos(angle);hh=ih*scale
                if ww<2:continue
                a=gap+cw*k+(cw-gap-ww)/2;b=top+ch*r+(ch-gap-hh)/2
                tilt=math.sin(angle)*hh*.12
                pts=np.float32([[a,b+tilt],[a+ww,b],[a+ww,b+hh],[a,b+hh-tilt]])
                cv.fillConvexPoly(canvas,np.int32(pts+[2,4]),(222,194,160),cv.LINE_AA)
                l,t=int(a),int(b);roi=canvas[t:t+math.ceil(hh)+1,l:l+math.ceil(ww)+1]
                mat=cv.getPerspectiveTransform(np.float32([[0,0],[iw-1,0],[iw-1,ih-1],[0,ih-1]]),np.float32(pts-[l,t]))
                cv.warpPerspective(im,mat,(roi.shape[1],roi.shape[0]),dst=roi,borderMode=cv.BORDER_TRANSPARENT)
            yield canvas
