"""A single-purpose local tool for Kimi Code video cloning."""
import json
import queue
import re
import os
import threading
import time
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from task_control import check_stop,process_group,stop_process



def binary(name, fallback):
    path = shutil.which(name) or Path.home() / fallback
    if not Path(path).is_file():
        raise ValueError(f'未找到 {name}，请先安装或检查路径。')
    return str(path)


def source_url(value):
    url=urlsplit(value)
    if (url.scheme!='https' or url.username or url.password or
        url.port not in (None,443) or not (url.hostname or '').endswith('.xhscdn.com')):
        raise ValueError('视频地址必须来自小红书媒体域名。')
    return value


class ShareLinkRequired(ValueError):
    """The selected post needs a fresh platform share link for guest access."""


def note_id(value, *, share=False):
    parsed = urlsplit(value)
    match = re.fullmatch(r'/(?:explore|discovery/item|search_result)/([a-f0-9]{24})/?', parsed.path)
    if (parsed.scheme != 'https' or parsed.hostname not in {'www.xiaohongshu.com','xiaohongshu.com'}
        or parsed.username or parsed.password or parsed.port not in (None,443) or not match):
        raise ValueError('请粘贴小红书作品的完整 HTTPS 链接。')
    token = parse_qs(parsed.query).get('xsec_token', [])
    if share and (parsed.path.startswith('/search_result/') or len(token)!=1 or not token[0].strip()):
        raise ValueError('请在小红书原帖打开「分享 → 复制链接」，粘贴包含 xsec_token 的完整链接。')
    return match[1]


def share_link(value, expected):
    links = re.findall(r'https://[^\s<>“”"\']+',str(value or '').strip())
    if len(links)!=1 or len(links[0])>2000:
        raise ValueError('请粘贴一条完整的小红书分享链接。')
    url = links[0].rstrip('，。；、)）')
    if note_id(url,share=True)!=expected:
        raise ValueError('分享链接与克隆中的作品不一致。')
    return url


def command(args, timeout):
    return subprocess.run(args, capture_output=True, check=True, timeout=timeout)


def guest_format(info):
    """Choose the best compatible single-file guest rendition from the probe."""
    items = []
    for fmt in info.get('formats', []):
        fid=fmt.get('format_id','')
        if (not isinstance(fid,str) or not re.fullmatch(r'[A-Za-z0-9_.-]+',fid)
            or fmt.get('ext')!='mp4' or not str(fmt.get('vcodec','')).lower().startswith(('h264','avc'))
            or str(fmt.get('acodec','')).lower().split('.')[0] not in {'aac','mp4a','none'}):
            continue
        items.append(fmt)
    if not items:
        raise ValueError('此作品没有可用的 H.264 MP4 游客档位。')
    return max(items, key=lambda f:(f.get('acodec')!='none',f.get('height') or 0,f.get('filesize') or 0))['format_id']


def output_file(folder):
    path = folder / '原始视频.mp4'
    if not path.is_file() or path.is_symlink() or not path.stat().st_size:
        raise ValueError('下载未生成完整的 MP4 视频文件。')
    return path


def verify_mp4(path):
    ffprobe = binary('ffprobe', '.local/bin/ffprobe')
    try:
        result = command([ffprobe,'-v','error','-show_entries',
                          'stream=codec_type,codec_name,width,height:format=duration','-of','json',str(path)],20)
        info=json.loads(result.stdout)
        if (not any(s.get('codec_type')=='video' and s.get('codec_name')=='h264'
                    and s.get('width',0)>0 and s.get('height',0)>0 for s in info.get('streams',[]))
            or not float(info['format']['duration'])>0):
            raise ValueError()
    except (ValueError,KeyError,subprocess.SubprocessError) as error:
        raise ValueError('保存的文件未通过视频格式检查。') from error


def download(url, folder):
    expected=note_id(url)
    downloader = binary('yt-dlp', '.local/bin/yt-dlp')
    base=[downloader,'--ignore-config','--no-playlist','--no-warnings','--socket-timeout','15']
    try:
        probe=command([*base,'-J','--',url],40)
        info=json.loads(probe.stdout)
    except subprocess.CalledProcessError as error:
        report=(error.stderr or b'').lower()
        if b'/login' in report or b'login' in report or '/search_result/' in urlsplit(url).path:
            raise ShareLinkRequired('当前链接无法以游客模式下载。请从原帖复制完整分享链接再试。') from error
        raise ValueError('游客模式未能读取视频，请检查原帖链接和网络。') from error
    if str(info.get('id'))!=expected:
        raise ValueError('下载器解析的作品与克隆任务不一致。')
    fmt=guest_format(info)
    # Complete and check the media in a staging directory before publishing it.
    with tempfile.TemporaryDirectory(prefix='guest-', dir=folder) as tmp:
        temp=Path(tmp)/'原始视频.mp4'
        try:
            command([*base,'-f',fmt,'--no-progress','--no-mtime',
                     '--http-chunk-size','10M','-o',str(temp),'--',url],150)
        except subprocess.CalledProcessError as error:
            if b'/login' in (error.stderr or b'').lower():
                raise ShareLinkRequired('小红书要求登录，请复制同一原帖的新分享链接再试。') from error
            raise ValueError('视频下载中断，未保存完整文件。') from error
        verify_mp4(temp)
        for key, name in [('title','标题.txt'),('description','正文.txt')]:
            value=info.get(key)
            if isinstance(value,str) and value.strip():
                staged=Path(tmp)/name
                staged.write_text(value,encoding='utf-8')
                os.replace(staged,folder/name)
        os.replace(temp,folder/'原始视频.mp4')
    return output_file(folder)


def serve(url, folder):
    """MCP stdio. The task binds the URL and destination before the model starts."""
    tool = {'name':'download', 'description':'Download the video from the original Xiaohongshu post URL already provided to this tool.',
            'inputSchema':{'type':'object','properties':{},'additionalProperties':False}}
    attempted = False
    error_file = folder / '.download-error'
    for line in sys.stdin:
        request = json.loads(line)
        if 'id' not in request:
            continue
        method = request.get('method')
        response = {'jsonrpc':'2.0', 'id':request['id']}
        if method == 'initialize':
            response['result'] = {'protocolVersion':request['params']['protocolVersion'],
                                  'capabilities':{'tools':{}},
                                  'serverInfo':{'name':'xhs-video','version':'1'}}
        elif method == 'tools/list':
            response['result'] = {'tools':[tool]}
        elif method == 'tools/call' and request['params'].get('name') == 'download':
            try:
                if attempted:
                    raise ValueError('本次下载已调用过')
                attempted = True
                path = download(url, folder)
                response['result'] = {'content':[{'type':'text','text':path.name}]}
            except (ValueError, OSError, subprocess.SubprocessError) as error:
                reason = str(error) if isinstance(error,ValueError) else '下载工具未返回完整视频文件。'
                error_file.write_text(json.dumps({'message':reason,'share_required':isinstance(error,ShareLinkRequired)}),encoding='utf-8')
                response['result'] = {'isError':True,'content':[{'type':'text','text':reason}]}
        elif method == 'ping':
            response['result'] = {}
        else:
            response['error'] = {'code':-32601,'message':'Method not found'}
        print(json.dumps(response, ensure_ascii=False), flush=True)


def run(url, folder, *, cancelled=None):
    check_stop(cancelled)
    note_id(url)
    kimi = binary('kimi', '.kimi-code/bin/kimi')
    binary('yt-dlp', '.local/bin/yt-dlp')
    binary('ffprobe', '.local/bin/ffprobe')
    folder.mkdir(parents=True, exist_ok=True)
    try:
        existing=output_file(folder)
        verify_mp4(existing)
        return existing
    except ValueError:
        pass
    error_file = folder / '.download-error'
    error_file.unlink(missing_ok=True)
    with tempfile.TemporaryDirectory(prefix='xhs-kimi-video-') as tmp:
        root = Path(tmp)
        skills = root / 'skills'
        skills.mkdir()
        agent = root / 'video.md'
        agent.write_text('---\nname: xhs-video\ndescription: Download one selected video\ntools: [mcp__xhs_video__download]\nsubagents: []\n---\nCall the download tool exactly once. Report its result.\n')
        server = {'name':'xhs_video','command':sys.executable,
                  'args':[str(Path(__file__).resolve()),url,str(folder)],'env':[]}
        # This one-tool job must not depend on Kimi's dynamic tool selection.
        env={**os.environ,'KIMI_CODE_EXPERIMENTAL_TOOL_SELECT':'0'}
        with subprocess.Popen([kimi,'--agent-file',str(agent),'--skills-dir',str(skills),'acp'],cwd=root,env=env,text=True,
                              stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,**process_group()) as proc:
            messages=queue.Queue()
            def read():
                for line in proc.stdout:
                    messages.put(line)
                messages.put(None)
            threading.Thread(target=read,daemon=True).start()
            deadline=time.monotonic()+240
            def send(message):
                proc.stdin.write(json.dumps({'jsonrpc':'2.0',**message})+'\n')
                proc.stdin.flush()
            def request(number, method, params):
                send({'id':number,'method':method,'params':params})
                while True:
                    check_stop(cancelled)
                    remaining=deadline-time.monotonic()
                    if remaining<=0:
                        raise ValueError('Kimi 视频下载超时。')
                    try:
                        raw=messages.get(timeout=min(.4,remaining))
                    except queue.Empty:
                        continue
                    if raw is None:
                        raise ValueError('Kimi ACP 提前退出。')
                    reply=json.loads(raw)
                    if reply.get('method')=='session/request_permission':
                        tool_call=reply['params'].get('toolCall',{})
                        title=str(tool_call.get('title','')).lower()
                        choice=next((o for o in reply['params']['options'] if o['kind']=='allow_once'),None) if title=='mcp__xhs_video__download' else None
                        # Only the explicitly scoped downloader is exposed by the agent profile.
                        outcome={'outcome':'selected','optionId':choice['optionId']} if choice else {'outcome':'cancelled'}
                        send({'id':reply['id'],'result':{'outcome':outcome}})
                    elif 'method' in reply and 'id' in reply:
                        send({'id':reply['id'],'error':{'code':-32601,'message':'Unsupported client operation'}})
                    elif reply.get('id')==number:
                        if 'error' in reply:
                            raise ValueError('Kimi ACP：'+str(reply['error'].get('message','请求失败'))[:200])
                        return reply['result']
            try:
                request(1,'initialize',{'protocolVersion':1,'clientCapabilities':{}})
                session=request(2,'session/new',{'cwd':str(root),'mcpServers':[server]})
                request(3,'session/prompt',{'sessionId':session['sessionId'],
                        'prompt':[{'type':'text','text':'Invoke mcp__xhs_video__download with {} once and wait for its result. The tool already has the target URL and output folder.'}]})
            finally:
                stop_process(proc)
    check_stop(cancelled)
    if error_file.is_file():
        failure=json.loads(error_file.read_text(encoding='utf-8'))
        error_file.unlink()
        error_type=ShareLinkRequired if failure['share_required'] else ValueError
        raise error_type(failure['message'])
    try:
        return output_file(folder)
    except ValueError as error:
        raise ValueError('Kimi 未完成专用下载工具调用，没有生成视频文件。可重试此任务。') from error


if __name__=='__main__':
    serve(sys.argv[1], Path(sys.argv[2]))
