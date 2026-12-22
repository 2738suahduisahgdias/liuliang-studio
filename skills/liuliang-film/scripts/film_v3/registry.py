"""Resolve only catalogued typography, sound and movement. No private project as an asset."""
from pathlib import Path as P
import json, sys, re
from film_v3.visual import TEMPLATES,EXTRA
from studio import ROOT, sha, read, need
from cinetic import lettering
from film_paths import BASE, JOBS, EFFECTS
GUARD=ROOT
FONTS=BASE/'视频规则28章/声音与字体'
import fx_guard, catalog_check, ll_sound

FACES=('HiraginoSansGB-W3','STYuanti-SC-Regular')

def inventory(cfg):
    root=(BASE/'素材库复核').resolve()
    folder=P(cfg['inventory']).resolve() if cfg.get('inventory') else max(
        (p.parent for p in root.glob('*/核验通过.json')),default=None)
    need(folder and folder.parent==root,'缺少本次全库核验目录')
    results=catalog_check.audit(folder)
    stamp=read(folder/'核验通过.json')
    need(stamp['groups']==results['groups'] and stamp['total']==results['total'],'目录依据不一致')
    return folder,{x['id']:x for x in read(folder/'全量目录.json')}

def previous(cfg):
    reports=list((BASE/'刘量Studio-宣传短片').glob('*/交付/effects-used.json'))
    reports+=list(JOBS.glob('*/effects-used.json'))
    # Include CLI projects even when they live outside the workbench.
    for item in (JOBS/'技能项目').glob('cli-*.json'):
        folder=P(read(item)['folder'])
        file=folder/'effects-used.json'
        if file.is_file() and folder.resolve()!=P.cwd():reports.append(file)
    reports=sorted(set(p.resolve() for p in reports if p.parent.resolve()!=P.cwd()),
                   key=lambda p:p.stat().st_mtime,reverse=True)[:5]
    reports += [P(x).resolve(strict=True) for x in cfg.get('excludeReports',[])]
    seen=set()
    def walk(x):
        if isinstance(x,list):
            for v in x:walk(v)
        if isinstance(x,dict):
            if 'sha256' in x:seen.add(x['sha256'])
            for v in x.values():walk(v)
    for p in reports:
        walk(read(p))
        credits=p.parent/'制作来源.json'
        if credits.is_file():walk(read(credits).get('sound',[]))
    return seen, list(map(str,reports))

def typography(text,choice=None):
    index=read(FONTS/'字体索引.json')
    widths=[]
    for name in dict.fromkeys([*FACES,*([choice] if choice else [])]):
        face=index.get(name)
        need(face and face['index']==0 and sha(face['file'])==face['sha256'],'无可用在册字形 '+name)
        try:width=lettering.shape(face['file'],text,features={'tnum':True}).width(64)
        except ValueError:continue
        widths.append(dict(font=name,file=face['file'],sha256=face['sha256'],width64=round(width,3)))
    need(widths,'原文有缺字，换用覆盖完整的在册字体')
    if choice:
        need(any(r['font']==choice for r in widths),'指定字体缺字')
        widths.sort(key=lambda x:x['font']!=choice)
    else:widths.sort(key=lambda x:x['width64'])
    return widths

class Sources:
    def __init__(self,cfg):
        self.format='tall' if cfg.get('ratio')=='9:16' else 'wide'
        self.folder,self.index=inventory(cfg)
        self.seen,self.reports=previous(cfg)
        # Corrections use the same registered templates only at identical shot
        # positions, on a signed design with the same original clips and voice.
        revision=cfg.get('revisionOf')
        if revision:
            from studio import opened
            p=P(revision).resolve(strict=True)
            old=opened(p)
            before=read(p.parent/'制作输入.json')
            need(not cfg.get('pairedDesign') and p.name=='design.lock' and p.parent.parent==P.cwd().parent and
                 old.get('engine')=='liuliang-film-v3' and old.get('scene3D') and
                 old['inputs']['制作输入.json']==sha(p.parent/'制作输入.json') and
                 all(before.get(k)==cfg.get(k) for k in ('video','videoWindow','title','copy','voice','voiceOrigin','cutFrames','fps','ratio','tail','scene3D','music','musicChoice')) and
                 [(s['mode'],s['cameraFX']) for s in before['shotDesigns']]==[(s['mode'],s['cameraFX']) for s in cfg['shotDesigns']],
                 '修订必须沿用本片同一原件、时轴、原文与逐镜在册来源')
            self.seen.difference_update(x['sha256'] for x in old['used'])
            self.seen.difference_update(s['cue']['sha256'] for s in old['shots'] if s.get('cue'))
        twin=cfg.get('pairedDesign')
        if twin:
            p=P(twin).resolve(strict=True)
            from studio import opened
            sibling=opened(p)
            need(sibling.get('ratio')=='16:9' and cfg.get('ratio')=='9:16' and
                 [s['copy'] for s in sibling['shots']]==cfg['copy'].splitlines() and
                 sibling.get('recording')==cfg.get('recording') and
                 (bool(cfg.get('recording')) or sibling.get('voice')==next(iter(cfg['voice']),None)) and
                 sibling.get('engine')=='liuliang-film-v3' and
                 sibling['inputs']['制作输入.json']==sha(p.parent/'制作输入.json') and
                 read(p.parent/'制作输入.json')['video']==cfg['video'] and
                 read(p.parent/'制作输入.json').get('cutFrames')==cfg.get('cutFrames'),'横竖对应镜头、原声或原片不同')
            self.seen.difference_update(x['sha256'] for x in sibling['used'])
            self.seen.difference_update(s['cue']['sha256'] for s in sibling['shots'] if s.get('cue'))
        self.audio=ll_sound.load(ll_sound.ROOT) if cfg.get('autoSound',True) and not cfg.get('effects') else {}
        self.rows=[]
        self.used=set()
        self.candidates=[]
    def template(self,mode,shot,frames,fps):
        key='shotcraft-'+(TEMPLATES.get(mode,EXTRA.get(mode,mode)))
        need(key in self.index, '本轮全库缺少 '+key)
        row=fx_guard.check([{'effect_id':key,'start':shot['start'],'end':shot['stop']}],
                           P.cwd(),self.format,self.seen)[0]
        need(row['license']=='Apache-2.0','模板许可需另核')
        row.update(shot=shot["number"],source_in=0,source_out=min(frames/fps,fx_guard.catalog()[key]['duration']),
                   use='模板运动采样与锁稿字形替换',reference=self.index[key]['sourceUrl'])
        self.rows.append(row)
        self.seen.add(row['sha256'])
        return dict(mode=mode,fx=key,asset=row['source'],assetIn=0,sha256=row['sha256'])
    def design(self,mode,text,shot,frames,fps):
        if not text or mode=='caption':return dict(mode='caption',fx='')
        if mode=='auto':
            choices=(['digits','ticks'] if re.search('[0-9]',text) else
                     ['grain','mask','fill','blur','stagger','spot','letterspace','type'] if re.search('消散|沙|水|浪|雾|海',text)
                     else ['stagger','blur','fill','mask','grain','letterspace','type','spot'])
            for key in choices:
                if fx_guard.catalog()['shotcraft-'+TEMPLATES[key]]['sha256'] not in self.seen:
                    return self.template(key,shot,frames,fps)
            raise ValueError('没有可用的不重复在册字效，请补充对应模板')
        need(mode in TEMPLATES or mode in EXTRA,'不支持的在册模板模式')
        return self.template(mode,shot,frames,fps)
    def sound(self,text,mode,effects,at,shot,fps):
        terms={'ticks':'数字 刻度','spot':'轻 滑动','type':'打字 键盘','letterspace':'落定 轻','digits':'数字 落定','grain':'沙 滑动','mask':'揭示 转场','fill':'点亮 提示',
               'stagger':'飞入 轻','blur':'滑入 轻'}.get(mode,{'sweep':'拍照 快门','track':'气流 轻','converge':'滑动 轻','lead':'展开 轻','sheen':'按钮 点击'}.get(mode,'动作 轻'))
        if effects:
            from creation import overlap
            pool=[dict(file=x['file'],sha256=x['sha'],id=P(x['file']).stem,license='本次输入，授权范围另核',
                       sync=next(iter(x.get('accents',[])),0),name=P(x['file']).stem)
                  for x in sorted(effects,key=lambda x:-overlap(text,str(x['observations'])+x['file']))]
        else:pool=ll_sound.find(self.audio,terms+' '+text)
        options=[x for x in pool if x['sha256'] not in self.used and x['sha256'] not in self.seen and x['sync']<=at]
        self.candidates.append(dict(text=text,query=terms,at=at,candidates=[x['id'] for x in options[:4]]))
        from film_v3 import audio
        attempts=[]
        self.candidates[-1]['attacks']=attempts
        for x in options[:8]:
            cue=dict(id=x['id'],file=x['file'],at=at,offset=x['sync'],reason=x['name'],
                     sha256=x['sha256'],license=x['license'],action=text)
            if not effects:
                try:match=audio.check_attack(shot,cue,fps)
                except ValueError as exc:match=dict(evidence='unusable',reason=str(exc))
                attempts.append(dict(id=x['id'],**match))
                if match['evidence']!='match' or abs(match['delay_ms'])>500/fps:continue
            self.used.add(x['sha256'])
            return cue
        if options:
            raise ValueError('候选拟音没有可靠触点，请补充清晰的在册同期音效')
        return None

def dependencies():
    fixed=[GUARD/'fx_guard.py',GUARD/'catalog_check.py',EFFECTS,GUARD/'ll_sound.py',
           FONTS/'字体索引.json',ROOT.parent/'SKILL.md',ROOT/'film_paths.py']
    return fixed
