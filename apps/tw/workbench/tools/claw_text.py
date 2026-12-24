"""Offline extraction for local WeChat attachments. No URLs or remote models."""
import json
import math
import os
import re
import subprocess
import tempfile
from pathlib import Path

import sys
_PYTHON=Path(sys.executable)
_MODELS = Path.home()/'.cache/huggingface/hub/models--Systran--faster-whisper-small/snapshots'
_IMAGES = {'.jpg', '.jpeg', '.png', '.heic', '.heif', '.webp', '.tif', '.tiff', '.bmp', '.gif', '.avif'}
_AV = {'.mp4', '.m4v', '.mov', '.mkv', '.avi', '.webm', '.flv', '.3gp', '.wav',
       '.mp3', '.m4a', '.flac', '.aac', '.ogg', '.opus', '.aif', '.aiff', '.amr'}
_ALLOWED = ['-protocol_whitelist', 'file,pipe', '-format_whitelist',
            'mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,avi,flv,aac,aiff,wav,mp3,ogg,flac,amr']
# Receive only mono WAV produced by our local demuxer. No remote model fallback.
_TRANSCRIBE = """
import sys
from faster_whisper import WhisperModel
model = WhisperModel(sys.argv[1], device='cpu', compute_type='int8', cpu_threads=4, local_files_only=True)
segments, info = model.transcribe(sys.argv[2], vad_filter=True, beam_size=2,
                                  condition_on_previous_text=False, task='transcribe')
for s in segments:
    if s.no_speech_prob < 0.6 and s.avg_logprob > -1.2 and s.text.strip():
        print(s.text.strip())
"""


def _run(args, timeout):
    env = {k: os.environ[k] for k in ('HOME', 'TMPDIR', 'LANG') if k in os.environ}
    env.update(PATH=os.environ['PATH'],SYSTEMROOT=os.environ.get('SYSTEMROOT',''),USERPROFILE=str(Path.home()), LC_ALL='en_US.UTF-8',
               HF_HUB_OFFLINE='1', TRANSFORMERS_OFFLINE='1', HF_HUB_DISABLE_TELEMETRY='1')
    result = subprocess.run(list(map(str, args)), env=env, stdin=subprocess.DEVNULL,
                            stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, check=True, timeout=timeout)
    return result.stdout.decode('utf-8')


def _vision(frames, *, full_pages=False):
    from rapidocr_onnxruntime import RapidOCR
    engine=RapidOCR()
    pages=[]
    for frame in frames:
        lines,_=engine(str(frame))
        pages.append([item[1] for item in lines or [] if item[2]>=.55])
    if len(pages) != len(frames) or all(page is None for page in pages):
        raise ValueError
    if full_pages:
        if any(page is None for page in pages):
            raise ValueError('部分原图未能识别')
        return ['\n'.join(page).strip() for page in pages]
    if len(frames) == 1:
        return '\n'.join(pages[0]).strip()
    # Keep the appearance order of each distinct line in the frame sample.
    seen, parts = set(), []
    for page in pages:
        if page is None:
            continue
        chunk = []
        for line in page:
            key = re.sub(r'\s+', '', line)
            if key and key not in seen:
                seen.add(key)
                chunk.append(line.strip())
        if chunk:
            parts.append('\n'.join(chunk))
    return '\n\n'.join(parts)


def _probe(path):
    info = json.loads(_run(['ffprobe', '-v', 'error', *_ALLOWED, '-show_entries',
                            'format=duration:stream=codec_type,duration:stream_disposition=attached_pic',
                            '-of', 'json', '-i', path], 25))
    streams = info.get('streams', [])
    kinds = {s.get('codec_type') for s in streams if not s.get('disposition', {}).get('attached_pic')}
    durations = [s.get('duration') for s in [info.get('format', {}), *streams]]
    seconds = max((float(n) for n in durations if n and n != 'N/A'), default=0)
    if not math.isfinite(seconds) or seconds < 0:
        raise ValueError
    return kinds, seconds


def _speech(path, work):
    model = next((p for p in sorted(_MODELS.glob('*')) if all((p/f).is_file() for f in
                   ('model.bin', 'config.json', 'tokenizer.json', 'vocabulary.txt'))), None)
    if not model:
        from faster_whisper.utils import download_model
        model=Path(download_model('small'))
    if not _PYTHON.is_file() or not model:
        return '', '本机离线语音模型不可用'
    wav = work/'mono.wav'
    _run(['ffmpeg', '-v', 'error', '-nostdin', *_ALLOWED, '-i', path, '-vn',
          '-map', '0:a:0', '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', '-fs', '256M', wav], 120)
    if wav.stat().st_size >= 250_000_000:
        return '', '录音过长，请分段后识别'
    text = _run([_PYTHON, '-I', '-X','utf8','-B', '-c', _TRANSCRIBE, model, wav], 900).strip()
    return (text, '') if text else ('', '没有识别到清晰语音')


def _frames(path, seconds, work):
    # Sample at most 36 frames across the whole clip. Do not reconstruct a video.
    gap = max(1.0, seconds / 36.0)
    vf = f"select='isnan(prev_selected_t)+gte(t-prev_selected_t,{gap:.6f})',scale='min(iw,1440)':'min(ih,1920)':force_original_aspect_ratio=decrease"
    _run(['ffmpeg', '-v', 'error', '-nostdin', *_ALLOWED, '-i', path, '-map', '0:V:0',
          '-an', '-vf', vf, '-fps_mode', 'vfr', '-frames:v', '36', work/'frame-%03d.png'], 180)
    frames = sorted(work.glob('frame-*.png'))
    return _vision(frames) if frames else ''


def extract(path):
    """Return (recognized text, method) or ('', a user-safe failure reason)."""
    try:
        local = Path(path)
        if local.is_symlink() or not local.is_file() or not local.stat().st_size:
            return '', '本机附件不存在或为空'
        local = local.resolve()
        ext = local.suffix.lower()
        if ext in _IMAGES:
            text = _vision([local])
            return (text, '图片 OCR') if text else ('', '图片中没有识别到清晰文字')
        if ext not in _AV:
            return '', '暂不支持此附件格式'
        kinds, seconds = _probe(local)
        reason = '没有可读取的音视频轨道'
        with tempfile.TemporaryDirectory(prefix='tuwen-extract-') as folder:
            work = Path(folder)
            if 'audio' in kinds:
                try:
                    speech, reason = _speech(local, work)
                    if speech:
                        return speech, '视频语音转写' if 'video' in kinds else '音频转写'
                except (OSError, subprocess.SubprocessError, ValueError):
                    reason = '本机语音转写未成功'
            if 'video' in kinds:
                text = _frames(local, seconds, work)
                if text:
                    return text, '视频画面 OCR'
                reason = (reason + '，' if 'audio' in kinds else '') + '视频抽帧未识别到清晰文字'
        return '', reason
    except subprocess.TimeoutExpired:
        return '', '本机识别超时，请缩短素材后重试'
    except (OSError, ValueError, TypeError, subprocess.SubprocessError):
        return '', '无法读取附件，请检查文件和本机识别工具'
