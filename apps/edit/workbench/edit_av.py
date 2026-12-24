"""本机制作的视听验收。只接受本次调用留下的完整证据。"""
from pathlib import Path
import ll_av_gate as av
import ll_review_input as ri
from ll_video_read import set_enabled,request_enabled,latest

def authorized(enabled):
    if enabled is not True:
        raise ValueError('本次未授权视频理解和音频理解，只能在浏览器保存未审草稿，不可发布。')

def require(report):
    if not isinstance(report,dict) or report.get('status')!='passed' or not report.get('record'):
        raise ValueError('视听验收未通过。'+str((report or {}).get('summary','缺少本次视听证据'))[:150])

def ensure(path,folder):
    if not av.verified(path,folder):
        raise ValueError('视听记录缺失或文件已改变。只能保留未审草稿，不可发布。')

def draft():
    return dict(status='error',issues=[],windows=0,summary='文件缺少当前版本视听验收，仅作未审草稿，不可发布。')

def inspect_video(path,folder,stage='final',enabled=False,check=None,cuts=None,start=0,seconds=None,**options):
    authorized(enabled)
    path,folder=Path(path),Path(folder)
    cuts=list(cuts or [])
    project=options.pop('project',None)
    if stage=='final':
        if not project:raise ValueError('缺少本次制作目标、选段或独立分轨。仅可保存未审草稿。')
        try:
            release=ri.candidate if options.pop('remix',False) is True else ri.final
            return release(path,folder,project,check=check,consent=enabled)
        except Exception:
            av.reader.write(folder/'视频理解.json',draft())
            raise
    # Source issues can guide recutting. A rejected final must also reach the auto-recut logic.
    try:
        if not av.probe(path)[1]:
            raise ValueError('未检测到可供核听的音轨，请补充声音后重新验收。')
        report=av.reader.inspect_video(path,folder,stage=stage,enabled=True,check=check,cuts=cuts,
                                       start=start,seconds=seconds,**options)
        if stage=='final' and report['status']=='rejected' and report['issues']:
            return report
        av.accept(path,folder,report,stage=stage,cuts=cuts,start=start,seconds=seconds)
        return report
    except Exception:
        av.reader.write(folder/'视频理解.json',draft())
        raise
