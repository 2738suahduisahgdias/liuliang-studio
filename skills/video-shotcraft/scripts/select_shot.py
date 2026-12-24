"""Export a shot reference only after observing the actual local preview. No automatic downloads."""
import argparse
import json
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import ll_av_gate as av

def choose(shot, evidence, dest, authorize=False, silent=False, root=ROOT):
    items=json.loads((root/'catalog/catalog.json').read_text(encoding='utf-8'))
    match=[x for x in items if x.get('id')==shot]
    if len(match)!=1:
        raise ValueError('请使用目录内唯一的镜头卡 ID')
    card=match[0]
    style=card['shotcraft']['styleKey']
    if not re.fullmatch(r'[a-zA-Z0-9_-]+',style):
        raise ValueError('样式名无效')
    media=root/'media'/style/'preview.mp4'
    if media.resolve()!=media or not media.is_file():
        raise ValueError('缺本地样片，仅可查阅卡片，不能交付为已核实选镜')
    if dest.exists() or dest.is_symlink() or dest.suffix.lower()!='.json':
        raise ValueError('请指定新的 JSON 文件保存结果')
    if authorize:
        av.run(media,evidence,stage='source',consent=True,allow_silent=silent)
    duration,_=av.probe(media)
    def verified():
        return (av.verified(media,evidence,'source') or
                av.verified(media,evidence,'source',seconds=duration))
    if not verified():
        raise ValueError('实际样片未经完整核对，不能进入已确认分镜')
    r=av.reader.latest(evidence)
    if not r or r.get('issues'):
        raise ValueError('样片存在待复核问题，暂不选入')
    detail=av._detail(evidence,r)
    if not r['hasAudio'] and not silent:
        raise ValueError('无音轨样片须明确选择无声参考')
    out={'id':shot,'styleKey':style,'name':card['name'],'用途':'仅作运动和镜头参考，不含样片授权',
         'sha256':r['sha256'],'实际有音轨':r['hasAudio'],'记录':r['record'],
         '视听证据':[{k:w[k] for k in ('start','end','visual','heard','judgement')} for w in detail['analysis']]}
    if not verified() or r['sha256']!=av.reader.digest(media):
        raise ValueError('核验后样片已改变')
    with dest.open('x',encoding='utf-8') as f:
        json.dump(out,f,ensure_ascii=False,indent=2)

def main():
    p=argparse.ArgumentParser(allow_abbrev=False,description=__doc__)
    p.add_argument('id')
    p.add_argument('--evidence',type=Path,required=True)
    p.add_argument('--out',type=Path,required=True)
    p.add_argument('--authorize-proxy',action='store_true')
    p.add_argument('--silent-requested',action='store_true')
    a=p.parse_args()
    try:
        choose(a.id,a.evidence,a.out,a.authorize_proxy,a.silent_requested)
    except (OSError,KeyError,TypeError,ValueError) as exc:
        p.error(str(exc))
    print('已生成核验过的镜头参考。成片仍需另行审片。')

if __name__=='__main__':main()
