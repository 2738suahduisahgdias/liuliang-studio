"""只读本机成片的局部预演。所有参数转为数值或白名单枚举，不接受 shell/滤镜文本。"""
from fractions import Fraction
import json
import math
import os
from pathlib import Path
import signal
import subprocess as sp
import sys
from tempfile import TemporaryDirectory

HERE = Path(__file__).resolve().parent
REVIEW = Path(__file__).resolve().parents[3]/'skills/liuliang-review/scripts/check_cut.py'
PYTHON = Path.home()/'.cache/codex-runtimes/codex-primary-runtime/dependencies/python/bin/python'
FF = ['ffmpeg', '-nostdin', '-v', 'error', '-xerror', '-protocol_whitelist', 'file']
OPS = {'ink', 'zoom', 'dim', 'warm', 'quiet', 'freeze'}


def _run(cmd, check, tick=None, stdin=None):
    with sp.Popen(cmd, stdout=sp.PIPE, stderr=sp.PIPE, stdin=stdin, start_new_session=os.name!='nt') as proc:
        try:
            # ffmpeg 已继承读取端。关闭调度器的副本，提前退出时水花进程才能收到 EPIPE。
            if stdin is not None:
                stdin.close()
            while True:
                check()
                try:
                    out, err = proc.communicate(timeout=.15)
                    break
                except sp.TimeoutExpired:
                    if tick:
                        tick()
        except BaseException:
            if proc.poll() is None:
                try:
                    (proc.kill() if os.name=='nt' else os.killpg(proc.pid,signal.SIGKILL))
                except ProcessLookupError:
                    pass
            raise
    if proc.returncode:
        raise RuntimeError((err or out).decode(errors='replace')[-650:] or '本机片段处理失败')
    return out


def _graph(op, level, x, y, frames, fps, w, h, protect_gold):
    if op == 'ink':
        # 避免处理画面其余区域的颜色。仅叠加带 alpha 的独立波浪。
        oy = round(h*min(360, max(0, int(y*1080)-390))/1080)
        layer = f'[1:v]scale={w}:{round(2*h/3)}:flags=area,format=yuva420p[w];'
        if protect_gold:
            # 从原画红差通道提取暖色边缘，更细的金色龙须也能盖住浪线。
            return (layer+'[base]format=yuv420p,split=3[river][front][map];'
                    f"[map]extractplanes=v,lut=y='clip((val-122)*22,0,255)',dilation,"
                    f'scale={w}:{h}:flags=bilinear[matte];[front][matte]alphamerge[gold];'
                    f'[river][w]overlay=0:{oy}:shortest=1[spray];[spray][gold]overlay=shortest=1[v]')
        return layer+f'[base][w]overlay=0:{oy}:shortest=1[v]'
    if op == 'zoom':
        # 透视校正滤镜执行亚像素采样，避免整数 crop 窗引起的抖动。
        q = f'(1-1/(1+{.08*level}*sin(PI*on/{frames-1})^2))'
        corners = []
        for i in range(4):
            u, v = i%2, i//2
            corners += [f'x{i}=W*({u}+({x-u})*{q})', f'y{i}=H*({v}+({y-v})*{q})']
        return '[base]perspective=eval=frame:interpolation=cubic:'+':'.join(corners)+'[v]'
    if op == 'freeze':
        n = min(frames//2, max(1, round(fps*.25*level)))
        start = (frames-n)//2
        return (f'[base]split[a][b];[a][b]freezeframes=first={start}:last={start+n-1}'
                f':replace={start}[v]')
    if op == 'warm':
        return f'[base]colorbalance=rm={.06*level}:bm={-.05*level}:pl=1[v]'
    if op == 'dim':
        return f'[base]eq=brightness={-.046*level}[v]'
    return '[base]null[v]'


def render(src, d, request, plan, emit, check):
    src, d = Path(src).resolve(strict=True), Path(d).resolve()
    op = plan['op']
    strength = plan['strength']
    start, end = float(request['start']), float(request['end'])
    marked = bool(request.get('marked'))
    x, y = (float(request[k]) for k in ('x', 'y')) if marked else (.5, .75 if op == 'ink' else .5)
    if op not in OPS or type(strength) is not int or not 1 <= strength <= 3:
        raise ValueError('未识别的局部修改方式或力度')
    if not (0 <= x <= 1 and 0 <= y <= 1 and 0 <= start < end and math.isfinite(end)):
        raise ValueError('标记或选段范围无效')
    if not src.is_file() or src == d/'preview.mp4':
        raise ValueError('请从其他版本选择本机原片')
    check()
    emit('核对原片时码、帧率和音轨', .02)
    probed = json.loads(_run(['ffprobe','-v','error','-protocol_whitelist','file',
        '-show_streams','-show_format','-of','json',str(src)], check))
    video = next(s for s in probed['streams'] if s['codec_type']=='video'
                 and not s.get('disposition',{}).get('attached_pic'))
    audio = next((s for s in probed['streams'] if s['codec_type']=='audio'), None)
    w, h = video['width'], video['height']
    if any(v.get('rotation', 0) % 180 for v in video.get('side_data_list', [])):
        w, h = h, w
    rate = Fraction(video['avg_frame_rate'])
    fps = float(rate)
    total = float(video.get('duration', probed['format'].get('duration', 0)))
    if not .1 <= fps <= 240 or end > total+.5/fps:
        raise ValueError('选段超出原片范围，或片源帧率异常')
    first, last = round(start*fps), round(end*fps)
    start, frames = first/fps, last-first
    duration = frames/fps
    if frames < 3:
        raise ValueError('请至少选择三帧')
    if op == 'quiet' and not audio:
        raise ValueError('所选片源没有音轨，无法调低原声')
    if not REVIEW.is_file():
        raise RuntimeError('本机未找到刘量审片的 check_cut.py')
    d.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=d, prefix='render-') as work:
        temp = Path(work)
        out, progress = temp/'preview.mp4', temp/'progress.txt'
        base = FF + ['-ss', f'{start:.9f}', '-t', f'{duration:.9f}', '-i', str(src)]
        args = base.copy()
        graph = f"[0:{video['index']}]setpts=PTS-STARTPTS[base];"
        graph += _graph(op, strength, x, y, frames, fps, w, h, request['source']=='mountain')
        if op == 'ink':
            args += ['-f','rawvideo','-video_size','2560x960','-pixel_format','rgba',
                     '-framerate',str(rate),'-i','pipe:0']
        args += ['-filter_complex', graph, '-map','[v]', '-c:v','libx264','-preset','veryfast',
                 '-crf','15','-pix_fmt','yuv420p','-r',str(rate)]
        copied = audio and op != 'quiet' and audio['codec_name']=='aac'
        if audio:
            args += ['-map',f"0:{audio['index']}"]
            if copied:
                args += ['-c:a','copy']
            else:
                args += ['-c:a','aac','-b:a','320k']
                if op == 'quiet':
                    args += ['-af',f'volume=-{3*strength}dB']
        args += ['-map_metadata','-1','-map_chapters','-1','-movflags','+faststart',
                 '-t',f'{duration:.9f}', '-progress',str(progress), str(out)]
        action = {'ink':'合成青绿水膜、白描水纹和金屑','zoom':'围绕画面焦点平滑推近',
                  'freeze':'锁住中段画面，保留原时长','quiet':'降低所选区间的音量',
                  'dim':'压低画面亮度','warm':'调整中间调的冷暖'}[op]
        emit(action, .06)
        seen = 0
        def tick():
            nonlocal seen
            if progress.exists():
                ns = [int(r[6:]) for r in progress.read_text().splitlines()
                      if r.startswith('frame=') and r[6:].isdigit()]
                if ns and ns[-1] > seen:
                    seen = min(frames, ns[-1])
                    emit(f'{action} · {seen}/{frames} 帧', .06+.87*seen/frames)
        overlay = None
        try:
            if op == 'ink':
                mode = 'point' if marked else ('mountain' if request['source']=='mountain' else 'wake')
                cmd = [str(PYTHON) if PYTHON.is_file() else sys.executable, str(HERE/'bridge_ink.py'),
                       mode, str(start), str(fps), str(frames), str(strength), str(x), str(y)]
                overlay = sp.Popen(cmd, stdout=sp.PIPE, stderr=sp.PIPE)
            _run(args, check, tick, overlay.stdout if overlay else None)
            if overlay:
                while True:
                    check()
                    try:
                        overlay.wait(timeout=.15)
                        break
                    except sp.TimeoutExpired:
                        continue
                if overlay.returncode:
                    raise RuntimeError('青绿水花透明层生成失败 '+overlay.stderr.read().decode(errors='replace')[-300:])
        finally:
            if overlay:
                overlay.stdout.close()
                if overlay.poll() is None:
                    overlay.kill()
                overlay.wait()
                overlay.stderr.close()
        emit('刘量审片 · 逐帧检查时码与声画解码', .95)
        report = json.loads(_run([sys.executable,str(REVIEW),str(out),'--fps',str(rate),
            '--size',f'{w}x{h}', *(['--require-audio'] if audio else [])], check))
        report['file'] = 'preview.mp4'
        if report['frames'] != frames or not report['decode_ok'] or report['issues']:
            raise RuntimeError(f"局部复核失败，导出 {report['frames']} 帧，预期 {frames} 帧")
        checks = [f'{w} × {h} · {frames} 帧', '全段解码通过，时间戳连续']
        # 抽取时 AAC 预读起点可能变化。分别记录 PCM 与逐包校验，绝不把码流一致写成听感结论。
        pcm_equal = packet_equal = None
        audio_equal = not audio and not report['audio']
        if audio:
            emit('对照所选原声与预演音轨', .98)
            def pcm_hash(command):
                return _run(command + ['-map','0:a:0','-t',f'{duration:.9f}','-vn',
                    '-codec:a','pcm_s16le','-f','hash','-hash','sha256','-'], check).decode().strip()
            dest = FF + ['-i',str(out)]
            pcm_equal = pcm_hash(base) == pcm_hash(dest)
            if copied and not pcm_equal:
                def packets(command):
                    values = _run(command + ['-map','0:a:0','-t',f'{duration:.9f}','-vn',
                        '-c:a','copy','-f','framehash','-hash','sha256','-'], check)
                    # 包的时间基、相对 PTS、时长、大小、压缩内容都要相同。
                    timebase, payload = None, []
                    for row in values.decode().splitlines():
                        if row.startswith('#tb '):
                            timebase = row
                        elif row.startswith('0,'):
                            fields = row.split(',')
                            if int(fields[2])+int(fields[3]) > 0:
                                # 后续列是 MP4 剪片起点的 skip_samples 等包装信息，
                                # 不属于 AAC 包本身。相对 PTS 仍须精确一致。
                                payload.append(fields[:6])
                    return timebase, payload
                reference = packets(base)
                packet_equal = bool(reference[0] and reference[1] and reference == packets(dest))
            audio_equal = bool(pcm_equal or packet_equal)
            if op == 'quiet':
                sound = f'选段音量降低 {3*strength} dB'
            elif pcm_equal:
                sound = '选段原声 PCM 逐样本一致'
            elif packet_equal:
                sound = '原 AAC 包及相对时间戳逐包一致，解码采样有差异'
            elif copied:
                sound = '复用原 AAC 音轨，截取边界解码有差异'
            else:
                sound = '原声转为 AAC，未通过逐样本一致性核对'
            checks.append(sound)
        else:
            sound = '原片无音轨'
        passed = audio_equal or op == 'quiet'
        result = dict(ok=passed, passed=passed, frames=frames, duration=duration, width=w, height=h,
            fps=fps, audio=sound, audio_equal=audio_equal, pcm_equal=pcm_equal, packet_equal=packet_equal,
            checks=checks, op=op, strength=strength,
            start=start, end=last/fps, review=report)
        (temp/'qc.json').write_text(json.dumps(result, ensure_ascii=False, indent=2))
        check()
        out.replace(d/'preview.mp4')
        (temp/'qc.json').replace(d/'qc.json')
        emit('局部预演已生成，技术核对完成', 1.)
        return result
