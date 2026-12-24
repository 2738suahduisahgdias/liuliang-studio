"""镜寻 · 本机声音事件与普通话转录。输出时间一律是原片秒数。
AudioSet 模型在独立进程中执行。仅从本地文件读取，模型不可用时不给假结果。
"""
from collections import defaultdict
import json
import math
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import threading
import wave

_RES = Path(__file__).resolve().parent / '声音验证'
_FF = shutil.which('ffmpeg') or '/usr/local/bin/ffmpeg'
_GUARD = threading.Lock()
_ASR_GUARD = threading.Semaphore(1)
_SOUND_GUARD = threading.Semaphore(2)
_RES.mkdir(exist_ok=True)
_MODEL_ROOT = Path.home()/'.cache/huggingface/hub'
# Only curated categories used by the editor. Minima suppress common confusions
# (for example outdoor rustles as music and brass music as distant traffic).
_CATEGORIES = {
    '人声': (.58, 'speech whispering'),
    '笑声': (.57, 'laughter baby_laughter giggling snicker belly_laugh chuckle_chortle'),
    '欢呼': (.59, 'cheering'),
    '喊声': (.70, 'shout yell screaming children_shouting'),
    '掌声': (.63, 'applause clapping'),
    '人群声': (.63, 'chatter crowd babble'),
    '歌声': (.72, 'singing choir_singing humming rapping'),
    '脚步声': (.42, 'person_walking person_running person_shuffling'),
    '狗叫': (.77, 'dog_bark dog_howl dog_bow_wow'),
    '猫叫': (.75, 'cat_meow'),
    '鸟叫': (.52, 'bird bird_vocalization bird_chirp_tweet bird_squawk pigeon_dove_coo crow_caw owl_hoot'),
    '虫鸣': (.68,'insect cricket_chirp'),
    '蛙鸣': (.68,'frog_croak'),
    '音乐': (.61, 'music'),
    '鼓声': (.74, 'drum drum_kit percussion'),
    '钟声': (.72, 'bell church_bell chime wind_chime'),
    '风声': (.61,'wind wind_rustling_leaves'),
    '风噪': (.67,'wind_noise_microphone'),
    '雷声': (.72,'thunder thunderstorm'),
    '雨声': (.65,'rain raindrop'),
    '水声': (.64,'water stream_burbling gurgling liquid_pouring liquid_dripping liquid_trickle_dribble'),
    '瀑布声': (.62,'waterfall'),
    '海浪声': (.62,'ocean sea_waves'),
    '水花声': (.60,'liquid_splashing liquid_sloshing'),
    '发动机声': (.73,'engine engine_starting engine_idling engine_accelerating_revving race_car'),
    '车流声': (.78,'traffic_noise car_passing_by'),
    '汽车鸣笛': (.81,'car_horn'),
    '餐具声': (.62,'dishes_pots_pans cutlery_silverware glass_clink'),
    '烹饪声': (.67,'chopping_food frying_food boiling'),
    '烟花声': (.76,'fireworks firecracker'),
    '火焰声': (.74,'fire_crackle'),
}
_NAMES = {raw:name for name,(_,tags) in _CATEGORIES.items() for raw in tags.split()}


def _run(args, timeout):
    p = subprocess.run(args, stdin=subprocess.DEVNULL, capture_output=True, timeout=timeout)
    if p.returncode:
        raise RuntimeError(p.stderr.decode('utf-8','replace').strip()[-240:] or f'子进程退出码 {p.returncode}')
    return p.stdout


def _events(path):
    exe=os.environ.get('LL_EVENT_PYTHON')
    if exe and __name__!='__main__':
        return json.loads(_run([exe,'-X','utf8','-B',str(Path(__file__).resolve()),'--ast',str(path)],3600))
    import numpy as np
    from transformers import pipeline
    samples=np.frombuffer(_run([_FF,'-v','error','-i',path,'-ac','1','-ar','16000','-f','f32le','pipe:1'],120),dtype='<f4')
    from huggingface_hub import snapshot_download
    model=snapshot_download('MIT/ast-finetuned-audioset-10-10-0.4593',revision='f826b80d28226b62986cc218e5cec390b1096902',local_files_only=True)
    tagger=pipeline('audio-classification',model=model,device=-1,model_kwargs={'use_safetensors':True})
    out=[]
    for i in range(0,len(samples)-15999,8000):
        items=tagger(samples[i:i+16000].copy(),top_k=15)
        tags=[dict(id=x['label'].lower().split(',')[0].replace(' ','_'),p=x['score']) for x in items]
        out.append(dict(a=i/16000,z=i/16000+1,tags=tags))
    return out

def _model():
    preferred = os.environ.get('JX_WHISPER_MODEL')
    locations = [Path(preferred).expanduser()] if preferred else [
        p for size in ('base','small','medium','tiny')
        for p in sorted((_MODEL_ROOT/f'models--Systran--faster-whisper-{size}/snapshots').glob('*'))
    ]
    existing=next((p for p in locations if all((p/f).is_file() for f in
                 ('model.bin','config.json','tokenizer.json'))),None)
    if existing:return existing
    from faster_whisper.utils import download_model
    return Path(download_model('small'))


def _matches(windows, start, stop, filtered):
    """Join overlapping windows, never sum the confidences of related classes."""
    hits = defaultdict(list)
    corroborated = {}
    for w in filtered:
        birds = [t for t in w['tags'] if _NAMES.get(t['id'])=='鸟叫']
        if len(birds)>=2:
            corroborated[w['a']] = max(birds,key=lambda t:t['p'])
    for w in windows:
        local = {}
        for t in w['tags']:
            name = _NAMES.get(t['id'])
            if name and (name not in local or t['p']>local[name]['p']):
                local[name] = t
        for name,t in local.items():
            a, b = round(start+w['a'],3),round(min(start+w['z'],stop),3)
            if a>=b: continue
            band = False
            if name=='鸟叫' and .12 <= t['p'] < .52 and w['a'] in corroborated:
                candidate = corroborated[w['a']]
                if candidate['p'] >= .26:
                    t = candidate
                    band = True
            if t['p'] < _CATEGORIES[name][0] and not band: continue
            group = hits[name]
            if group and a <= group[-1]['end']:
                seg = group[-1]
                seg['end'] = b
            else:
                seg = {'start':a,'end':b,'label':name,'confidence':-1.0}
                group.append(seg)
            if seg['confidence'] < t['p']:
                seg.update(raw=t['id'],confidence=round(t['p'],3), peak=round((a+b)/2,3))
                if band: seg['bandcheck']=True
                else: seg.pop('bandcheck',None)
    return sorted((s for group in hits.values() for s in group
                   if s['confidence'] >= _CATEGORIES[s['label']][0]),
                   key=lambda s:(s['start'],-s['confidence']))


def analyze(path, start, duration, transcribe=False):
    """Detect events on a bounded duration in the first audio track of a local file."""
    start, duration = float(start), float(duration)
    if not math.isfinite(start+duration) or start<0 or duration<=0:
        raise ValueError('请传入非负起点和大于零的有限时长')
    result = dict(events=[],speech=[],method='未分析',warnings=[])
    src = Path(path).expanduser().resolve()
    warnings = result['warnings']
    methods = []
    if not src.is_file():
        warnings.append('未找到本地原片，请确认硬盘已连接')
        return result
    with tempfile.TemporaryDirectory(prefix='.jx-audio-', dir=_RES) as td:
        pcm = Path(td)/'track.wav'
        ttl = max(60, int(duration*2))
        try:
            # Apple Classifier V1 and Whisper share the same sample-accurate mono input.
            _run([_FF,'-v','error','-nostdin','-protocol_whitelist','file',
                  '-ss',str(start),'-i',src,'-t',str(duration),'-map','0:a:0','-vn',
                  '-af','aresample=16000:async=1:first_pts=0','-ac','1','-c:a','pcm_s16le',pcm],ttl)
            with wave.open(str(pcm)) as wav:
                length = min(duration,wav.getnframes()/wav.getframerate())
        except Exception:
            # Do not expose subprocess paths or absolute user filenames in UI warnings.
            warnings.append('没有可用音轨或此区间解码失败，请检查原片和起止点')
            return result
        if length <= 0:
            warnings.append('此区间没有可解码的声音')
            return result
        stop = start+length
        result['analyzed'] = dict(start=round(start,3),end=round(stop,3))
        try:
            with _SOUND_GUARD:

                windows = _events(pcm)
                filtered = []
                methods.append('AudioSet AST')
                if not windows:
                    warnings.append('没有完整的 1 秒事件窗口')
                # A chirp obscured by footsteps needs support in BOTH passes.
                if any(_NAMES.get(t['id'])=='鸟叫' and .12<=t['p']<.52
                       for w in windows for t in w['tags']):
                    band = Path(td)/'band.wav'
                    try:
                        _run([_FF,'-v','error','-nostdin','-i',pcm,'-af',
                              'highpass=f=1550,lowpass=f=7100','-c:a','pcm_s16le',band],ttl)
                        filtered = _events(band)
                        methods.append('鸟鸣带通复核')
                    except Exception:
                        warnings.append('鸟鸣复核不可用，保留原分析')
            result['events'] = _matches(windows,start,stop,filtered)
        except Exception:
            warnings.append('本机声音事件模型不可用，请检查 Apple SoundAnalysis 和 Swift 环境')
        if transcribe:
            model = _model()
            if model is None:
                warnings.append('缺少本地 faster-whisper 模型，已跳过中文转录，不在线下载')
            else:
                try:
                    with _ASR_GUARD:
                        speech = json.loads(_run([os.environ.get('JX_WHISPER_PYTHON',__import__('sys').executable),
                              '-B',_RES/'decode.py',model,pcm],max(ttl,120)))
                    methods.append('faster-whisper '+model.parent.parent.name.split('whisper-')[-1]+' zh')
                    for row in speech:
                        a = round(start+max(0,row['start']),3)
                        b = round(min(stop,start+row['end']),3)
                        if a<b: result['speech'].append(dict(row,start=a,end=b))
                except Exception:
                    warnings.append('中文转录失败，请检查本地 faster-whisper 环境、模型和原音轨')
    if methods: result['method']=' + '.join(methods)
    return result

if __name__=='__main__':
    import sys
    if len(sys.argv)==3 and sys.argv[1]=='--ast':
        print(json.dumps(_events(sys.argv[2])))
