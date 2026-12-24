"""根据逐镜调度与模型给出的主题写配乐。逐帧拟音由 sfx_match / sfx_mix 在成片后另混。"""
import argparse
import hashlib
import json
import math
from dataclasses import dataclass
from pathlib import Path
import re
import subprocess
import wave

import numpy as np

SR = 48000
TAU = 2 * np.pi
INSTRUMENTS = {"felt": "毡音钢琴", "pulse": "电子脉冲", "mallet": "木琴", "strings": "弦乐"}
NO_MUSIC = re.compile(
    r"(?:全片|全程|完全|全段|本镜|本段)(?:都)?(?:保持)?(?:无声|静音|安静)|静音版|无声版|不要任何声音|无音轨"
    r"|(?:^|[，。、；;！!,\s])(?:请)?(?:全程|全片)?(?:保持|保留)?(?:静音|无声|全静音)(?=$|[，。、；;！!,\s])"
    r"|(?:不要|去掉|无需|不需要|不加|不用|禁止|无|不配|关闭|取消|不放|不许|别)(?:再|任何|额外|添加|叠加|增加|加入|加|配|生成|的|背景){0,6}(?:音乐|配乐|BGM|声音)"
    r"|(?:仅|只)(?:保留|留|要|用|有|听)?(?:原声|音效|拟音|旁白|环境声|环境音|现场声|原音|同期声|人声)"
    r"|沿用原片声场|保留原声不变|不动原声|^(?:留白|无|保持安静|silent|mute)[。！ ]*$",
    re.I,
)


@dataclass(frozen=True)
class Cue:
    start: float
    end: float
    hit: float
    energy: float
    mute: bool
    hush: bool
    voice: bool


def bounded(value, lo=0., hi=1.):
    if type(value) not in (float, int) or not math.isfinite(value):
        raise ValueError("音乐参数必须为有限数值")
    return max(lo, min(hi, value))


def cues(clock, program):
    fps, frames = clock["fps"], clock["frames"]
    if fps not in (24, 25, 30, 50, 60) or type(frames) is not int or not 1 <= frames <= 120*fps:
        raise ValueError("不支持的配乐时长或帧率")
    music = program["music"]
    muted = music["instruments"] == "none" or any(
        NO_MUSIC.search(str(src.get("sourceIdea", "")).strip()) for src in (clock, program)
    )
    if not 1 <= len(clock["shots"]) <= 12:
        raise ValueError("需要 1 到 12 个连续分镜")
    result = []
    end = 0
    for shot, scene in zip(clock["shots"], program["shots"], strict=True):
        start = shot["startFrame"]
        if start != end or type(shot["endFrame"]) is not int or not start < shot["endFrame"] <= frames:
            raise ValueError("配乐分镜时间不连续")
        end = shot["endFrame"]
        at = start + int((end-start)*bounded(scene.get("beat", .5)))
        at = bounded(shot.get("syncFrame", scene.get("syncFrame", at)), start, end-1)
        note = str(shot.get("sound") or "").strip()
        mute = muted or bool(NO_MUSIC.search(note)) or scene.get("mute") is True
        hush = bool(re.search("留白|空拍|停顿|抽空|让位|收住|骤停|短停|屏息", note))
        voice = bool(re.search("旁白|对白|口播|解说|讲话|人声|同期声|配音", note))
        level = bounded(scene.get("energy", music.get("energy", .55)))
        result.append(Cue(start/fps, end/fps, at/fps, level, mute, hush, voice))
    if end != frames:
        raise ValueError("配乐总帧数与分镜不符")
    return result


# 延续 score_muyu 的模态琴弦、拨弦与房间反射合成，乐句和时长完全由本次调度生成。
def smooth(x):
    z = np.clip(x,0,1)
    return z*z*(3-2*z)


def sine(x):
    return np.sin(TAU*x)


def seconds(d):
    return np.arange(round(d*SR),dtype='f')/SR


def tune(midi):
    return 440*2**((midi-69)/12)


class Ensemble:
    def __init__(self, length, seed):
        self.length = length
        self.rng = np.random.default_rng(seed)
        self.left_right = np.zeros((2,self.length),dtype='f')
        self.room = np.zeros_like(self.left_right)

    def add(self,when,y,amount,pan=0,send=.3):
        p = int(SR*when)
        if p < 0 or p >= self.length:
            return
        n = min(len(y),self.length-p)
        for j,side in enumerate((-1,1)):
            x = y[:n]*(amount*(1+side*pan)**.5)
            self.left_right[j,p:p+n] += x
            self.room[j,p:p+n] += x*send

    def wood(self,t,centre):
        # 滤成带宽有限的槌头和琴板瞬态，随音高微调。
        w = self.rng.normal(size=len(t)).astype('f')
        f = np.fft.rfftfreq(len(t),1/SR)
        spec = np.exp(-.5*((f-centre)/(.43*centre))**2)
        spec *= (1-np.exp(-f/230))
        y = np.fft.irfft(np.fft.rfft(w)*spec,n=len(w))
        return (y/max(y.std(),1e-7)).astype('f')

    def key(self,when,midi,velocity,duration,kind='felt',pan=None):
        # 按键、拨弦、低音拨奏与木琴均由阻尼共振模态构成。
        f = tune(midi)
        q = np.clip(velocity,.1,1.)
        plectrum = self.rng.uniform(.17,.24)
        t = seconds(duration+.43)
        pitch = f*t + (.007 if kind=='felt' else .014)*f*.055*(1-np.exp(-t/.055))
        if kind=='felt':
            partial = [(1,.88),(2,.47),(3,.24),(4,.19),(5,.128),(6,.064),(7,.078),(8,.053),(11,.033),(13,.011)]
            speed,attack,body,damp = 1.60,.003,1290,.118
            stretch = .00013*2**((midi-64)/20)
            pan = ((midi-63)*.013-.05 if pan is None else pan)
            layers = [(-1.55,.54),(1.89,.52)]
        elif kind=='nylon':
            partial = [(k,np.sin(np.pi*k*plectrum)*1.55/(k**1.22)) for k in range(1,13)]
            speed,attack,body,damp = 2.76,.0019,1960,.084
            stretch = .000021
            layers = [(self.rng.uniform(-1,1),1.)]
        elif kind=='pizz':
            partial = [(1,.73),(2,.74),(3,.34),(4,.14),(5,.06),(6,.13),(7,.08),(9,.03)]
            speed,attack,body,damp = 2.7,.004,630,.092
            stretch = .000076
            layers = [(0,1.)]
        elif kind=='pulse':
            # 短促调频起音，保留暗部的脉冲低音。与槌头类音色分开合成。
            depth = (.23+.51*q)*np.exp(-t/.091)
            y = .58*sine(pitch+depth*sine(2*pitch)) + .42*sine(pitch*1.004)
            y += .23*sine(2*pitch+.29*sine(pitch))*np.exp(-t/.22)
            y *= smooth(t/.004)*(.34+.66*np.exp(-t/.19))*smooth((duration*.86+.12-t)/.15)
            self.add(when, y, velocity*1.46, pan if pan is not None else .08, .18)
            return
        elif kind=='mallet':
            partial = [(1,1.),(3.987,.071),(10.5,.024),(18,.01)]
            speed,attack,body,damp = 5.5,.003,1760,.064
            stretch = .000001
            layers = [(0,1.)]
        else:
            raise ValueError('未识别的配乐声部')
        if pan is None:
            pan = .08
        y = np.zeros_like(t)
        for k,level in partial:
            if k*f>9900:continue
            hz = k*f
            res = (1.+.22*np.cos(hz*.024)+.19*np.sin(hz*.040))
            mag = level * res * (1.-(1.-q)*min(.83,(k-1)*.16))
            decay = (speed*(f/330)**.26)*(.86+.21*k**1.12)
            envelope = .72*np.exp(-decay*t)+.28*np.exp(-.49*decay*t)
            mode = np.zeros_like(y)
            for detune,weight in layers:
                phase = self.rng.uniform(-.03,.03)
                mode += weight*sine(pitch*k*(1+stretch*(k*k-1))**.5*(2**(detune/1200))+phase)
            y += mag*envelope*mode
        n = min(len(y),6720)
        y[:n] += self.wood(t[:n],body)*(.142 if kind=='felt' else .166)*np.exp(-67*t[:n])
        if kind=='felt':
            for f0 in (112,153,261,293,331,449,537,577,651,794,1129,1463):
                y[:n] += .028*sine(f0*t[:n]+self.rng.random())*np.exp(-(24+f0*.021)*t[:n])
            y[:n] += .046*self.wood(t[:n],3290)*np.exp(-136*t[:n])
        y *= smooth(t/attack)*np.exp(-np.maximum(0,t-duration)/damp)
        y *= 1-smooth((t-duration-.31)/.12)
        # 定量保留每个琴键的起音差异。
        y /= .37+np.std(y[:3600])
        self.add(when,y,velocity,pan,.37 if kind=='felt' else .24)

    def strings(self,when,midi,duration,level,pan,attack=.36,release=.82):
        t = seconds(duration+release)
        f = tune(midi)
        for player in range(3):
            cents = self.rng.uniform(-4.,4.)
            vib = self.rng.uniform(4.3,5.65)
            depth = self.rng.uniform(.0027,.0055)
            z = f*t*2**(cents/1200)
            z += f*depth*smooth(t/.42)*sine(vib*t+self.rng.random())/(TAU*vib)
            z += f*.0003*sine(.89*t+self.rng.random())
            z += f*.00092*np.exp(-t*8)
            x = np.zeros_like(t)
            for i,weight in enumerate([.78,.38,.21,.135,.08,.041,.018,.014],1):
                distance = abs(i*f-1100)
                body = .86+.27*np.exp(-distance/230)
                x += weight*body*sine(i*z+self.rng.random())
            swell = smooth(t/attack)*(1-smooth((t-duration+.07)/release))
            bow = 1+.067*sine(.92*t+self.rng.random())+.031*sine(4.7*t+self.rng.random())
            self.add(when+self.rng.uniform(0,.03),x*swell*bow,level*.54,pan+(player-1)*.22,.63)

    def reverberate(self):
        # 两组不重合的早反射与高频衰减不同的空间尾声。
        wet = np.zeros_like(self.room)
        t = seconds(2.26)
        for side in [0,1]:
            early = np.zeros_like(t)
            for j,p in enumerate([.016,.024,.032,.045,.059,.074,.080,.092,.122]):
                early[round((p+self.rng.uniform(-.001,.003))*SR)] = ((-1)**(side+j))*.25*(.91**j)
            envelope = np.exp(-4.22*t)*smooth((t-.027)/.045)
            late = envelope*self.rng.normal(size=len(t))
            freq = np.fft.rfftfreq(len(t),1/SR)
            response = (1.-np.exp(-(freq/125)**2))/(1+(freq/3810)**1.8)
            late = np.fft.irfft(np.fft.rfft(late)*response,n=len(t))
            impulse = early + .72*late/np.sqrt((late**2).sum())
            signal = self.room[side]*.61 + self.room[1-side]*.39
            n = 2**int(np.ceil(np.log2(len(signal)+len(impulse))))
            wet[side] = np.fft.irfft(np.fft.rfft(signal,n)*np.fft.rfft(impulse,n),n)[:self.length]
        y = self.left_right+wet
        return y


def phrase_grid(start, end, beat, cuts):
    """按两拍换和弦。临近剪切处微调重音，最后一拍半至三拍交给终止式。"""
    cursor = start
    while end-cursor > 3.1*beat:
        target = cursor + 2*beat
        nearest = min(cuts, key=lambda t: abs(t-target))
        stop = nearest if abs(target-nearest) < .105*beat else target
        yield cursor, stop, False
        cursor = stop
    yield cursor, end, True


def voicing(key, scale, melody, previous, final):
    """旋律重拍决定和弦。优先保留共同音，在低音上避免不必要的大跳。"""
    def notes(root):
        return [scale[(root+i) % 7]+12*((root+i)//7) for i in (0, 2, 4, 7, 9)]

    def weight(root):
        voices = notes(root)
        match = sum((1.3 if i == 0 else .5) for i, n in enumerate(melody)
                    if (n-key) % 12 in [v % 12 for v in voices])
        return match + (.5 if (root-previous) % 7 in (3, 4, 5) else 0.) - .96*(root == previous)

    root = 0 if final or previous is None else max((0, 5, 3, 4, 1, 2), key=weight)
    bass = 32 + (key + scale[root]-32) % 12
    chord = [bass+12 + n - scale[root] for n in notes(root)]
    return root, bass, chord


def rhythm(band, when, beat, energy, style, index):
    # 电子鼓的音高包络与短噪声拍点。动作拟音单独留给素材库。
    if style == "pulse":
        t = seconds(.38)
        y = sine(54*t + 3.6*(1-np.exp(-t/.022))) * np.exp(-t/.1)
        band.add(when, y*smooth(t/.002)*smooth((.38-t)/.05), .49*energy, 0, .05)
        snap = (.48*band.wood(t, 1350) + sine(188*t)) * np.exp(-t/.051)
        band.add(when+beat, snap*smooth(t/.002)*smooth((.38-t)/.05), .19*energy, .14, .25)
    if style in ("pulse", "mallet") and energy > .43:
        for i in range(1, 8, 1 if energy > .72 else 2):
            if i%4 == 0:
                continue
            t = seconds(.085)
            tap = band.wood(t, 5400)*np.exp(-t/.016)*smooth(t/.002)*smooth((.085-t)/.01)
            band.add(when+beat*i/4, tap, (.023 if i%2 else .042)*energy,
                     .32*(-1)**(i+index), .16)


def develop(theme, key, scale, step):
    """将主题按调内音程模进，保留半音装饰音。"""
    if step == 0:
        return theme
    result = []
    for note in theme:
        pitch = (note-key) % 12
        degree = min(range(7), key=lambda i: abs(scale[i]-pitch))
        octave, index = divmod(degree+step, 7)
        shifted = note+12*octave+scale[index]-scale[degree]
        result.append(shifted-12 if shifted > 85 else shifted+12 if shifted < 49 else shifted)
    return result


def arrange(band, shots, music):
    style = music["instruments"]
    if style not in INSTRUMENTS:
        raise ValueError("不支持的配乐音色")
    key = round(bounded(music["key"], 48, 65))
    beat = 60/bounded(music["bpm"], 40, 200)
    base = bounded(music.get("energy", .55))
    motif = [round(bounded(n, -24, 24)) for n in music["motif"]]
    if not 1 <= len(motif) <= 32:
        raise ValueError("旋律须有 1 到 32 个音符")
    # 保留模型给出的音程关系，在主旋律音区内整体移调一个或多个八度。
    offset = 12 * round((71-key-np.median(motif))/12)
    theme = [int(np.clip(key+offset+n, 46, 88)) for n in motif]
    classes = {n % 12 for n in motif}
    minor = 3 in classes and 4 not in classes or 10 in classes and 4 not in classes
    scale = [0, 2, 3, 5, 7, 8, 10] if minor else [0, 2, 4, 5, 7, 9, 11]
    events = []
    # 静音段前后独立起句，避免音乐在恢复时从半个小节中间重新出现。
    sections = []
    for cue in shots:
        if not cue.mute:
            if not sections or sections[-1][-1].end < cue.start:
                sections.append([])
            sections[-1].append(cue)
    for section in sections:
        start, end = section[0].start, section[-1].end
        cursor, previous = 0, None
        bars = list(phrase_grid(start, end, beat, [s.start for s in section]))
        for i, (t, stop, final) in enumerate(bars):
            span = stop-t
            cue = next(s for s in section if s.start <= t < s.end)
            energy = .4*base + .6*cue.energy
            velocity = (.48+.48*energy) * (.88 if final else 1)
            # 开头陈述原旋律，中段根据分镜能量做模进，片尾再现原旋律。
            progress = i/max(1, len(bars)-1)
            step = (2 if energy > .5 else -2) if .26 < progress < .6 else 1 if .6 <= progress < .76 else 0
            phrase = develop(theme, key, scale, step)
            # 三连音、切分和直拍交替。模型决定乐句色彩和密度，末句回到主音。
            if final and len(bars) > 1:
                melody = [key+12 if key <= 62 else key]
                positions = [0.]
            else:
                if energy < .3:
                    positions = [0., .55] if i%2 == 0 else [0.]
                elif style in ("strings", "felt"):
                    positions = [0., 1/3, .5] if i%2 == 0 else [0., .5, 5/6]
                elif style == "mallet":
                    positions = [0., .25, .375, .75] if i%2 == 0 else [0., .375, .625]
                else:
                    positions = [0., .375, .5, .875] if energy > .65 else [0., .5, .75]
                positions = [p for p in positions if p == 0 or (1-p)*span >= .13]
                if step and i%3 == 1 and len(positions) > 1:
                    positions.pop()
                if .76 <= progress and (i-1)/max(1, len(bars)-1) < .76:
                    cursor = 0
                melody = [phrase[(cursor+j) % len(phrase)] for j in range(len(positions))]
                cursor += len(melody)
            root, bass, chord = voicing(key, scale, melody, previous, final)
            previous = root
            title = "回到主音" if final and len(bars) > 1 else ("引出主题" if i == 0 else "主题模进" if step else "主题变奏")
            events.append(dict(time=round(t, 6), event=f"配乐 · {INSTRUMENTS[style]}{title}"))
            # 配器采用低音、弓弦长音、交替拨奏和主奏四个声部。
            band.key(t, bass, .41*velocity, span*.87, "pulse" if style == "pulse" else "pizz", -.03)
            if style != "mallet" or i%2 or final:
                for j, note in enumerate((chord[0], chord[2], chord[4])):
                    volume = (.165 if style == "strings" else .11)*velocity
                    band.strings(t, note, span*.89, volume, (-.27, .32, .12)[j], min(.38, span*.31))
            if final:
                for j, note in enumerate(chord[:4]):
                    band.key(t+j*min(.036, span*.07), note, .16*velocity, span*.82, "felt", -.23)
            else:
                rhythm(band, t, span/2, energy, style, i)
                grid = 6 if style in ("strings", "felt") else 8
                picks = [0, 2, 3, 1, 4, 2, 1, 3] if i%2 else [0, 2, 1, 3, 2, 4, 1, 2]
                for j in range(0, grid, 1 if energy > .57 else 2):
                    moment = t + span*j/grid + band.rng.uniform(.009, .021)
                    if abs(moment-cue.hit) < .09 or energy < .31 and j > grid//2:
                        continue
                    note = chord[picks[j]]
                    kind = "pulse" if style == "pulse" else "nylon"
                    band.key(moment, note, (.21 if j%2 == 0 else .15)*velocity, span*.4, kind, -.33)
            for j, (position, note) in enumerate(zip(positions, melody)):
                when = t + position*span
                duration = span*((positions+[1.])[j+1]-position)
                vol = (.39 if j == 0 else .32)*(.76+.3*energy)
                if style == "strings":
                    band.strings(when, note, duration, vol, .11, min(.12, duration*.25), min(.48, duration*.63))
                    band.key(when, note, vol*.44, duration*.87, "felt", .18)
                else:
                    band.key(when, note, vol, duration*1.12, style, .14)
                    if j == 0 and style == "felt" and energy > .62:
                        band.key(when+.016, note+12 if note < 75 else note, .059, .57, "mallet", .29)
    events.extend(dict(time=round(cue.hit, 6), event=f"配乐 · 第{i}镜" + ("短暂停顿" if cue.hush else "动作避让"))
                  for i, cue in enumerate(shots, 1) if not cue.mute)
    return sorted(events, key=lambda event: event["time"])


def shape(pcm, shots):
    """按实际帧区间做避让。最后再处理静音，把房间混响也完全截断。"""
    for i, cue in enumerate(shots):
        a, b = round(cue.start*SR), round(cue.end*SR)
        sound = pcm[:, a:b]
        if cue.mute:
            sound[:] = 0
            continue
        t = np.arange(b-a, dtype="f")/SR
        length = cue.end-cue.start
        envelope = 1 - (.83 if cue.hush else .27)*np.exp(-.5*((t-(cue.hit-cue.start))/(.2 if cue.hush else .083))**2)
        # 非静音剪切处做短交叉渐变，避免旁白避让在边界发出数字脉冲。
        if cue.voice:
            envelope *= .46
        if i and not shots[i-1].mute:
            envelope = 1 + (envelope-1)*smooth(t/.042)
        if i+1 < len(shots) and not shots[i+1].mute:
            envelope = 1 + (envelope-1)*smooth((length-t)/.042)
        if i == 0 or shots[i-1].mute:
            envelope *= smooth(t/.011)
        if i+1 == len(shots) or shots[i+1].mute:
            envelope *= smooth((length-t-1/SR)/min(length*.38, .84 if i+1 == len(shots) else .14))
        sound *= envelope
    return (np.tanh(.79*pcm)/.79).T.copy()


def normalize(pcm):
    result = subprocess.run([
        "ffmpeg", "-nostdin", "-nostats", "-hide_banner", "-f", "f32le",
        "-ac", "2", "-ar", str(SR), "-i", "pipe:0", "-af",
        "ebur128=peak=true:framelog=verbose", "-f", "null", "-"
    ], input=memoryview(pcm).cast("B"), stderr=subprocess.PIPE, check=True)
    summary = result.stderr.decode().rsplit("Summary:", 1)[-1]
    lufs = float(re.search(r"I:\s*(-?[.0-9]+)", summary)[1])
    peak = float(re.search(r"Peak:\s*(-?[.0-9]+)", summary)[1])
    gain = min(-18.65-lufs, -3.75-peak)
    print(f"原创配乐 {len(pcm)/SR:.3f} 秒，{lufs+gain:.1f} LUFS，{peak+gain:.1f} dBTP")
    pcm *= 10**(gain/20)


def render(clock, program, out):
    shots = cues(clock, program)
    samples = round(clock["frames"]*SR/clock["fps"])
    if all(c.mute for c in shots):
        pcm = np.zeros((samples, 2), dtype="f")
        events = []
        print(f"按要求不铺配乐，{samples/SR:.3f} 秒")
    else:
        # 同一项目重复渲染保持音色和演奏一致。不同产品有各自的演奏细节。
        seed = json.dumps([clock.get("title"), clock.get("subject"), program["music"]], sort_keys=True)
        band = Ensemble(samples, int.from_bytes(hashlib.sha256(seed.encode()).digest()[:8], "big"))
        events = arrange(band, shots, program["music"])
        pcm = shape(band.reverberate(), shots)
        normalize(pcm)
    packed = np.rint(pcm*8388607).astype("<i4").view("u1").reshape(-1, 4)
    with out.open("xb") as raw, wave.open(raw, "wb") as stream:
        stream.setparams((2, 3, SR, samples, "NONE", ""))
        stream.writeframes(packed[:, :3].tobytes())
    with out.with_suffix(".events.json").open("x", encoding="utf8") as f:
        json.dump(events, f, ensure_ascii=False, indent=2)


def job_file(path, suffix):
    if path.is_symlink() or path.parent.resolve() != Path.cwd() or path.suffix.lower() != suffix:
        raise ValueError("只接受本次制作目录内的文件")
    if suffix == ".json" and (not path.is_file() or path.stat().st_size > 4_000_000):
        raise ValueError("请检查配乐输入文件")
    if suffix == ".wav" and (path.exists() or path.with_suffix(".events.json").exists()):
        raise ValueError("配乐文件名已占用")
    return path


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--timeline", type=Path, required=True)
    parser.add_argument("--program", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    render(json.loads(job_file(args.timeline, ".json").read_text(encoding="utf8")),
           json.loads(job_file(args.program, ".json").read_text(encoding="utf8")),
           job_file(args.out, ".wav"))
