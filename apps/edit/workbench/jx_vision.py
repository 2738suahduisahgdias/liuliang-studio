"""Read-only local Chinese CLIP for 镜寻. Frame labels are candidates, not facts."""
from __future__ import annotations

import os,functools
import hashlib
import json
import math
from pathlib import Path
import shutil
import subprocess
import sys
import threading

import numpy as np
from PIL import Image

_ROOT = Path(os.getenv('LL_JX_PATH',str(Path(__file__).resolve().parents[2]/'jx')))
_JX = Path.home() / 'Library/Application Support/Jingxun'
_MODELS = next((p for p in (_ROOT/'镜寻/models', _JX/'models')
                if (p/'model_quantized.onnx').is_file()), _ROOT/'镜寻/models')
_LOCK = threading.RLock()
_METHOD = '镜寻 Chinese CLIP ViT-B/16 · 本机 ONNX CPU · 相似度候选'


def _normalize(a):
    return a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-8)


class _Clip:
    """Match 镜寻/core.py image normalization, tokenizer and feature dimensions."""
    def __init__(self):
        for folder in (_JX/'packages', _ROOT/'镜寻/.packages'):
            if folder.is_dir() and str(folder) not in sys.path:
                sys.path.append(str(folder))
        import onnxruntime as ort
        from tokenizers import Tokenizer

        opts = ort.SessionOptions()
        opts.intra_op_num_threads = 3
        opts.inter_op_num_threads = 1
        opts.add_session_config_entry('session.intra_op.allow_spinning', '0')
        self.net = ort.InferenceSession(str(_MODELS/'model_quantized.onnx'), opts,
                                        providers=['CPUExecutionProvider'])
        self.run_opts = ort.RunOptions()
        self.run_opts.only_execute_path_to_fetches = True
        self.tokenizer = Tokenizer.from_file(str(_MODELS/'tokenizer.json'))
        self.tokenizer.enable_truncation(max_length=52)
        self.tokenizer.enable_padding(pad_id=0, pad_token='[PAD]')
        self.blank = np.zeros((1, 3, 224, 224), np.float32)
        config = json.loads((_MODELS/'preprocessor_config.json').read_text())
        self.mean = np.array(config['image_mean'], np.float32)
        self.std = np.array(config['image_std'], np.float32)

    def _embed(self, output, pixels, ids, mask):
        inputs = dict(pixel_values=pixels, input_ids=ids, attention_mask=mask)
        return _normalize(self.net.run([output], inputs, self.run_opts)[0])

    def text(self, prompts):
        encoded = [self.tokenizer.encode(x) for x in prompts]
        n = max(len(item.ids) for item in encoded)
        ids = np.zeros((len(encoded), n), np.int64)
        for row, item in zip(ids, encoded):
            row[:len(item.ids)] = item.ids
        return self._embed('text_embeds', self.blank, ids, (ids != 0).astype(np.int64))

    def images(self, frames):
        x = ((frames.astype(np.float32)/255.0 - self.mean)/self.std)
        return self._embed('image_embeds', x.transpose(0, 3, 1, 2).copy(),
                           np.array([[101, 102]], np.int64), np.ones((1, 2), np.int64))


@functools.lru_cache(maxsize=1)
def _clip():
    return _Clip()


@functools.lru_cache(maxsize=128)
def _encode(query):
    v = _normalize(_clip().text([query, f'一张{query}的照片']).mean(axis=0))
    v.setflags(write=False)
    return v


def encode_query(query):
    """Return a 512-component unit float32 vector matching 镜寻 frames.vec."""
    q = ' '.join(str(query or '').split())[:256]
    if not q:
        raise ValueError('视觉关键词为空')
    with _LOCK:
        return _encode(q)


def query_strength(cosine):
    """Relative ranking heuristic, not a probability. Accept scalar or ndarray."""
    result = np.clip((np.asarray(cosine) - .32) / .12, 0., 1.)
    return float(result) if np.ndim(result) == 0 else result


# Group limits avoid filling one frame with near-identical labels.
_VOCAB = {
    '地点': '''
    城市街道:street 夜市摊位:night_market 商场:mall 商店:shop 菜市场:market
    餐厅:restaurant 厨房:kitchen 会议室:meeting_room 办公室:office 演播室:studio
    舞台:stage 展厅:exhibition_hall 博物馆:museum 工厂车间:factory
    机场:airport 火车站:station 地铁车厢:subway 汽车内景:car_interior
    公路:road 隧道:tunnel 古建筑:historic_building 寺庙:temple 公园:park
    山林:forest 山峰:mountain 河流:river 湖泊:lake 海滩:beach 大海:ocean 田野:field
    室内走廊:corridor 电梯:elevator 车库:garage 楼梯:staircase 酒店大堂:lobby
    客厅:living_room 卧室:bedroom 路口:intersection 操场:playground
    农村小院:rural_house 古城街巷:old_town 山谷:valley 城市天际线:skyline
    居家室内:home 医院:hospital 教室:classroom 运动场:sports_field
    村庄:village 庭院:courtyard 桥梁:bridge 港口:harbor 瀑布:waterfall
    小溪:stream 竹林:bamboo_forest 山间小路:mountain_trail 广场:plaza
    ''',
    '动作': '''
    街头采访:interview 对着镜头说话:talking_to_camera 会议讨论:discussion
    讲台演讲:speech 舞台表演:performance 跳舞:dancing 观众鼓掌:applause
    集体合影:group_photo 行人逛街:walking 商场购物:shopping 吃饭用餐:eating
    炒菜:cooking 驾车行驶:driving 飞机飞行:flying 机器生产:manufacturing
    产品展示:product_demo 手工制作:crafting 电脑操作:computer_use
    户外登山:hiking 骑自行车:cycling 跑步:running 挥手打招呼:waving
    手拿饮料杯:holding_cup 走路:walking_indoor 并肩交谈:conversation
    手持相机拍摄:filming 手执话筒:microphone 拍照:photographing
    递东西:passing_an_object 鼓掌:clapping 站在窗前:at_window
    举杯碰杯:toast 钓鱼:fishing 游泳:swimming 切菜:cutting 烧烤:grilling
    给茶杯倒茶:pouring_tea 用筷子夹菜:chopsticks 拿着手机:holding_phone
    ''',
    '人物': '''
    人物特写:portrait 多人同框:group_of_people 密集人群:crowd 背影:back_view
    笑脸:smiling_face 手部特写:hands 婴儿:baby
    ''',
    '内容': '''
    房门:door 窗户:window 桌椅:table_and_chairs 吧台:counter 餐桌:dining_table
    餐具:tableware 纸杯:paper_cup 沙发:sofa 路边标志:road_sign 车辆:vehicle
    自拍:selfie 人像照片:photo 图解:diagram 字幕:caption 游戏画面:gameplay
    阳光:sunlight 积水:water 花园:garden 水果:fruit 蔬菜:vegetable 面条:noodles
    高楼:skyscraper 文字招牌:sign 食物特写:food 饮料:drink 茶具:teaware
    包装盒:packaging 生产设备:machinery 花草:flowers 树木:trees
    手机屏幕:phone_screen 电脑屏幕:monitor 网页界面:webpage 文档表格:document
    演示文稿:slides 字幕标题:subtitles 书法:calligraphy
    小猫:cat 小狗:dog 飞鸟:bird 鱼群:fish 汽车:car 跑车:sports_car
    火车:train 飞机:airplane 船只:boat 亭台楼阁:pavilion
    石头:rock 中草药:herbs 雕像:statue 书籍:books 中国龙:chinese_dragon
    ''',
    '画面': '''
    城市夜景:night_city 日落:sunset 蓝天白云:sky 雪景:snow
    航拍全景:aerial_view 自然风景:landscape 云海:cloud_sea
    海浪:waves 飞溅的水花:splash 水面倒影:reflection
    烟花:fireworks 动画片:animation 中国山水画:landscape_painting
    ''',
}
_TERMS = [(group, *word.split(':')) for group, text in _VOCAB.items() for word in text.split()]
_SIGN = hashlib.sha256(repr(_TERMS).encode()).hexdigest()[:12]
_TERMS_FILE = Path(__file__).resolve().parent/'视觉验证'/f'词表-{_SIGN}.npz'


def _embed_terms():
    prompts = [s[1] for s in _TERMS]
    both = prompts + [f'一张{p}的照片' for p in prompts]
    embeds = np.concatenate([_clip().text(both[i:i+8]) for i in range(0, len(both), 8)])
    a, b = np.split(embeds, 2)
    return _normalize(a+b)


@functools.lru_cache(maxsize=1)
def _terms():
    if _TERMS_FILE.is_file():
        with np.load(_TERMS_FILE, allow_pickle=False) as data:
            return data['vectors'], data['mu'], data['sigma']
    # Missing precomputed labels never triggers a download or writes to the host.
    return _embed_terms(), np.zeros(len(_TERMS)), np.full(len(_TERMS), .023)


def _labels(vectors):
    words, mu, sigma = _terms()
    scores = vectors @ words.T
    # Center each frame too. Otherwise high-baseline frames match unrelated concepts.
    activation = (scores - scores.mean(axis=1, keepdims=True) - mu) / (sigma*.7 + .020*.3)
    for i, current in enumerate(activation):
        neighbors = [activation[k] for k in (i-1, i+1)
                     if 0 <= k < len(vectors) and vectors[k] @ vectors[i] > .72]
        # Suppress flickering labels, never interpolate across large visual changes.
        support = np.maximum.reduce(neighbors) if neighbors else None
        strengths = (.77*current + .23*support) if neighbors else current
        yield _choose_labels(strengths, scores[i], support)


def _choose_labels(strengths, scores, support):
    best = strengths.max()
    labels, groups = [], set()
    for i in np.argsort(-strengths):
        group, name, english = _TERMS[i]
        z = strengths[i]
        if z < max(2.18, best - 1.2):
            break
        if group in groups or (group == '动作' and (z < 2.7 or
                (support is not None and support[i] < 1.85 and z < 4.6))):
            continue
        labels.append(dict(label=name, raw=english, group=group,
                           confidence=round(1/(1+math.exp(2.65-float(z))), 4),
                           cosine=round(float(scores[i]), 5)))
        groups.add(group)
        if len(labels) == 3:
            break
    return labels


@functools.lru_cache(maxsize=1)
def _detector():
    """Use only YuNet face detection. No identification, storage or face embedding."""
    path = _ROOT / '镜寻Demo工程/D06/models/face_detection_yunet_2023mar.onnx'
    ref = path.with_suffix('.onnx.ref')
    if not path.is_file() or not ref.is_file() or hashlib.sha256(path.read_bytes()).hexdigest() not in ref.read_text():
        return None
    import onnxruntime as ort
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 1
    opts.log_severity_level = 3
    opts.add_session_config_entry('session.intra_op.allow_spinning', '0')
    return ort.InferenceSession(str(path), opts, providers=['CPUExecutionProvider'])


def _faces(frame, aspect):
    detector = _detector()
    if detector is None:
        return None
    w, h = round(640*min(1., aspect)), round(640*min(1., 1/aspect))
    pixels = np.zeros((640, 640, 3), np.float32)
    pixels[:h, :w] = np.asarray(Image.fromarray(frame).resize((w,h)))[:, :, ::-1]
    out = detector.run(None, {'input': pixels.transpose(2, 0, 1)[None]})
    hits = []
    for level, stride in enumerate((8, 16, 32)):
        scores = np.sqrt(np.clip(out[level][0,:,0]*out[level+3][0,:,0], 0, 1))
        for i in np.flatnonzero(scores > .88):
            xy = np.array([i%(640//stride), i//(640//stride)])
            pts = (xy + out[level+9][0,i].reshape(5,2))*stride
            span = float(np.linalg.norm(pts[0]-pts[1]))
            if span >= 10 and 0 < pts[2,0] < w and 0 < pts[2,1] < h:
                hits.append((float(scores[i]), span, pts[2]))
    unique = []
    for confidence, span, center in sorted(hits, key=lambda hit: -hit[0]):
        if not any(np.linalg.norm(center-p) < span for p in unique):
            unique.append(center)
    return len(unique)


def _extract(path, start, duration, keyframes):
    import re
    ffmpeg = shutil.which('ffmpeg') or next(
        (f for f in ('/usr/local/bin/ffmpeg','/opt/homebrew/bin/ffmpeg') if Path(f).is_file()), 'ffmpeg')
    cmd = [ffmpeg, '-nostdin', '-hide_banner', '-loglevel', 'info', '-nostats',
           '-threads', '2', '-filter_threads', '1', '-protocol_whitelist', 'file']
    if keyframes:
        cmd += ['-skip_frame', 'nokey']
    filt = ("select='isnan(prev_selected_t)+gte(t,prev_selected_t+0.98)',"
            "scale=384:384:flags=bicubic,format=rgb24,showinfo=checksum=0")
    cmd += ['-ss', f'{start:.6f}', '-t', f'{duration:.6f}', '-i', path,
            '-map', '0:v:0', '-an', '-sn', '-vf', filt, '-fps_mode', 'passthrough',
            '-threads', '1', '-f', 'rawvideo', 'pipe:1']
    result = subprocess.run(cmd, capture_output=True, timeout=40 + duration*3, check=True)
    times = [float(t) for t in re.findall(rb'\[Parsed_showinfo_\d+ @ [^\]]+\]\s+n:\s*\d+\s+pts:\s*-?\d+\s+pts_time:([-\d.eE+]+)', result.stderr)]
    sar = re.search(rb'\[Parsed_showinfo_.*?\bsar:(\d+)/(\d+)', result.stderr)
    aspect = int(sar[1])/int(sar[2]) if sar and int(sar[2]) else 1.
    pixels = np.frombuffer(result.stdout, dtype='uint8').reshape(-1, 384, 384, 3)
    if len(pixels) != len(times):
        raise ValueError('视频帧与显示时间戳不一致')
    keep = [i for i, t in enumerate(times) if 0 <= t < duration]
    return [times[i] for i in keep], pixels[keep], max(.1, min(10., aspect))


@functools.lru_cache(maxsize=96)
def _sample(path, start, duration, size, mtime_ns):
    """Cache only embeddings and PTS, never video frames. Invalidate on source edits."""
    fast = duration >= 2
    if fast:
        try:
            times, frames, aspect = _extract(path, start, duration, True)
            fast = bool(times and times[0] <= 1.0 and duration-times[-1] <= 2.0
                        and all(b-a <= 2.0 for a,b in zip(times, times[1:])))
        except subprocess.CalledProcessError:
            fast = False
    if not fast:
        times, frames, aspect = _extract(path, start, duration, False)
    thumbs = np.array([np.asarray(Image.fromarray(f).resize((224,224))) for f in frames])
    vectors = [_clip().images(thumbs[i:i+4]) for i in range(0, len(frames), 4)]
    try:
        face_counts = [_faces(f, aspect) for f in frames]
    except Exception:
        face_counts = [None] * len(frames)
    return times, np.concatenate(vectors) if vectors else [], face_counts


def analyze(path, start, duration, query=''):
    """Local frame search, absolute timestamps, labels and normalized relevance.

    Cache features in process only. Failure returns warnings and never fabricates a label.
    """
    frames, warnings = [], []
    result = dict(method=_METHOD, frames=frames, warnings=warnings)
    try:
        p = Path(path).expanduser().resolve(strict=True)
        if not p.is_file():
            raise ValueError('需要本地视频文件')
        stat = p.stat()
        start, duration = float(start), float(duration)
        if not (0 <= start < math.inf and 0 < duration < math.inf):
            raise ValueError('起点必须非负，时长必须大于零')
        text = encode_query(query) if str(query or '').strip() else None
        for offset in range(0, math.ceil(duration), 24):
            with _LOCK:
                times, vectors, counts = _sample(str(p), start+offset, min(24, duration-offset),
                                               stat.st_size, stat.st_mtime_ns)
                if not times:
                    warnings.append(f'{start+offset:g} 秒起没有可用画面，请检查片长或解码支持。')
                    break
                for t, vector, labels, count in zip(times, vectors, _labels(vectors), counts):
                    cos = float(text @ vector) if text is not None else 0.
                    frames.append(dict(time=round(start+offset+t, 6), labels=labels, face_count=count,
                                       query_score=round(query_strength(cos), 5),
                                       query_cosine=round(cos, 6)))
        if any(f['face_count'] is None for f in frames):
            warnings.append('部分画面未运行人脸检测。')
        elif frames:
            result['method'] += ' + YuNet 人脸计数'
        if not _TERMS_FILE.is_file():
            warnings.append('未找到镜寻本机词表校准数据，候选标签使用默认阈值。')
    except (ImportError, FileNotFoundError) as e:
        warnings.append(f'本机视觉模型、依赖或素材不可用（{e.name if isinstance(e, ImportError) else "请检查路径"}）。')
    except subprocess.TimeoutExpired:
        warnings.append('视觉取帧超时，已保留前面完成的画面。')
    except subprocess.CalledProcessError:
        warnings.append('FFmpeg 无法读取本地视频流。')
    except Exception as e:
        warnings.append(f'本机视觉识别中止（{type(e).__name__}）。')
    return result
