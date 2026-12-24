#!/usr/bin/env python3
"""Original, shot-timed instrumental score and material sounds. NumPy + FFmpeg."""
import argparse
import json
import math
from pathlib import Path
import re
import subprocess
import wave

import numpy as np

RATE = 48000
TAU = 2 * np.pi
EFFECTS = {
    'metal': ('金属轻鸣', r'金属(?:轻|撞|碰|敲|余|颤)|金属声'),
    'china': ('瓷器碰响', r'瓷(?:杯|碗|勺|盏|器|盘).{0,4}(?:碰|叩|击|敲|响|轻触)|瓷声'),
    'rub': ('材质轻擦', r'摩擦|轻擦|沙沙'),
    'pour': ('连续注水', r'注水|倒水|水流声|流水声|细流声|水入(?:杯|盏|碗)|冲水'),
    'drop': ('单滴落水', r'水滴|滴水|滴落声|落水声'),
    'air': ('蒸汽轻嘶', r'蒸汽(?:声|轻|嘶|喷)|蒸气声|水汽声'),
    'wind': ('风声', r'风声|山风|风吹|破风'),
    'thud': ('低鼓', r'低鼓|大鼓|低音鼓|鼓点|鼓入'),
    'click': ('短促扣响', r'咔哒|卡扣声|按键声|快门声'),
}


def require(test, message):
    if not test:
        raise ValueError(message)


def timeline(path):
    data = json.loads(path.read_text(encoding='utf-8'))
    fps, frames, shots = data['fps'], data['frames'], data['shots']
    require(type(fps) in (int, float) and 1 <= fps <= 240 and type(frames) is int
            and 1 <= frames <= 180 * fps, '需要 1–240 fps 及不超过 180 秒的时间线')
    last = 0
    for shot in shots:
        start, end = shot['startFrame'], shot['endFrame']
        require(type(start) is type(end) is int and last == start < end <= frames,
                '分镜帧段须从零开始且首尾连续')
        last = end
    require(last == frames, '最后一镜的结束帧与 frames 不一致')
    return fps, frames, shots


def cues(shot):
    start, end = shot['startFrame'], shot['endFrame']
    if 'foley' in shot:
        require(isinstance(shot['foley'], list), 'foley 需要为数组')
        for event in shot['foley']:
            frame, kind, gain = event['frame'], event['type'], event.get('gain', 1)
            require(kind in EFFECTS and type(frame) is int and start <= frame < end,
                    f'未知物声或帧号越界 {event}')
            require(type(gain) in (int, float) and 0 < gain <= 2, 'gain 取值须大于 0 且不超过 2')
            yield frame, kind, gain
        return
    text = shot.get('sound') or ''
    if re.search(r'无|不|没有|勿|别|去掉|取消|避免|静音|仅|只留|不要|停掉|移除', text):
        return
    for kind, (_, pattern) in EFFECTS.items():
        if re.search(pattern, text):
            yield start, kind, 1
            break  # A textual direction supplies no timing for further events.


def clock(seconds):
    return np.arange(max(1, round(RATE * seconds))) / RATE


def tone(note):
    return 440 * 2 ** ((note - 69) / 12)


def modes(t, hz, partials):
    return sum(g * np.exp(-t / decay) * np.sin(TAU * hz * mult * t)
               for mult, g, decay in partials)


def band(t, center, rng):
    size = 1 << (len(t) - 1).bit_length()
    bins = np.fft.rfftfreq(size, 1 / RATE)
    window = np.exp(-1.8 * np.log((bins + .1) / center)**2)
    noise = np.fft.irfft(np.fft.rfft(rng.standard_normal(size)) * window)[:len(t)]
    return noise / max(1e-7, noise.std())


class Track:
    def __init__(self, opt, fps, frames):
        self.fps = fps
        self.n = round(frames * RATE / fps)
        self.audio = np.zeros((2, self.n), dtype='f')
        self.events = []
        self.style = opt.style
        self.notes, self.fx = (np.random.default_rng(s)
                               for s in np.random.SeedSequence(opt.seed).spawn(2))
        self.key = self.notes.choice([45, 48, 50, 53]).item()

    def mark(self, sec, name):
        self.events.append({'time': round(sec, 6), 'event': name})

    def add(self, sec, x, gain, pan=0, space=.23):
        pos = round(sec * RATE)
        # Strong direct path, short stereo early reflections, diffuse decay.
        if pos >= self.n:
            return
        x = x[:self.n-pos]
        if not len(x):
            return
        n = min(680, len(x) // 4)
        if n:
            x[-n:] *= np.linspace(1, 0, n)
        for ch, power in enumerate((1-pan, 1+pan)):
            sig = (gain * np.sqrt(.5 * power) * x).astype('f')
            self.audio[ch, pos:pos+len(sig)] += sig
            if space:
                for i, ms in enumerate((23, 47, 76, 133, 214, 346, 531)):
                    p = pos + (ms + ch * (5 + 3*i)) * 48
                    if p < self.n:
                        self.audio[ch, p:p+len(sig)] += sig[:self.n-p] * space * .72**i

    def pluck(self, sec, note, gain, pan):
        t = clock(2.1)
        f = tone(note)
        # String dispersion, brief pitch release and an offset second course.
        phase = TAU*f*(t+.00019*(1-np.exp(-18*t)))
        if self.style == 'pulse':
            x = np.sin(phase + 1.32*np.exp(-14*t)*np.sin(phase*2)) * np.exp(-6.3*t)
            self.add(sec, x * np.minimum(1, t*720), gain*.79, pan, .20)
            return
        if self.style == 'airy':
            x = modes(t, f*2, [(1,1,.65),(1.003,.3,.46),(2.006,.2,.25),(2.70,.07,.18)])
            self.add(sec, x*(1-np.exp(-130*t)), gain*.5, pan, .53)
            return
        pos = self.notes.uniform(.14, .23)
        x = np.zeros_like(t)
        for k in range(1, 12):
            ph = phase*k*(1+.000022*k*k)
            x += (np.sin(ph)+.23*np.sin(ph*1.0018+.25)) * np.exp(-t*(1.58+.09*k*k)) * np.sin(np.pi*k*pos)/k
        self.add(sec, x * (1-np.exp(-1300*t)), gain, pan, .41)

    def harmony(self, sec, duration, chord, finish):
        self.mark(sec, '片尾和弦' if finish else {'silk':'拨弦与弦乐', 'airy':'泛音与和声', 'pulse':'脉冲与低音'}[self.style])
        # Vary attacks and voicing with shot length. Preserve the signature ending.
        t = clock(duration + min(.72, duration * .26))
        fades = np.interp(t, [0, .23*duration, (.39 if finish else .81)*duration, len(t)/RATE], [0, 1, .88, 0])
        for i, interval in enumerate(chord):
            f = tone(self.key + interval)
            bend = self.notes.uniform(0, TAU)
            p = TAU*f*t + .083*np.sin(TAU*4.3*t+bend)
            wavelet = np.sin(p)+.46*np.sin(p*1.002+bend)+.28*np.sin(2*p)+.13*np.sin(3*p)
            if self.style == 'silk':
                # Resonant string body, independent vibrato and bow pressure.
                for partial in (3,4,5,6,7,8):
                    weight = .26 + .8*np.exp(-((partial*f-900)/455)**2)
                    wavelet += weight*np.sin(p*(partial+.002*partial)+bend)/partial
            self.add(sec, wavelet*fades, .067/(1+i*.21), (.17,-.3,.4,-.6,.24)[i], .35)
        bass = tone(self.key + chord[0] - 12)
        self.add(sec, fades*np.sin(TAU*bass*t), .102, space=.06)
        if finish:
            for j, step in enumerate([16, 14, 12]):
                self.pluck(sec + min(.35, duration*.19)*j, self.key+step, .235, .22-j*.22)
            return
        count = max(1, round(duration / {'silk':.82,'airy':1.35,'pulse':.43}[self.style]))
        for j in range(count):
            at = sec + j*duration/count
            if self.style == 'pulse' and j % 2 == 0:
                self.drum(at, .23)
            if self.style == 'pulse' and j % 2:
                z = clock(.061)
                self.add(at, band(z, 6100, self.notes)*np.sin(TAU*8*z)**2, .018, .26, .16)
            if j and self.notes.random() < .20:
                continue
            degree = chord[1] if not j else self.notes.choice(chord[2:])
            self.pluck(at, self.key + degree, .21 if not j else .15, self.notes.uniform(-.46,.46))

    def music(self, shots):
        # Choose changes at cuts, grouping rapid inserts and subdividing long takes.
        chords = [(-3,4,9,12,16), (0,7,12,16,19), (-7,0,5,9,12), (-5,2,7,9,14)]
        starts = [0]
        for s in shots[1:-1]:
            a = s['startFrame']/self.fps
            if a-starts[-1] >= .95 and (shots[-1]['startFrame']/self.fps-a) >= .72:
                starts.append(a)
        end = shots[-1]['endFrame']/self.fps
        lockup = shots[-1]['startFrame']/self.fps
        if lockup < .5 or end-lockup < .5:
            lockup = max(0, end - min(2.36, end*.33))
            starts = [i for i in starts if i < lockup]
        if end < 1.2:
            starts, lockup = [], 0
        starts += [lockup, end]
        beats = []
        for a,b in zip(starts, starts[1:]):
            beats.extend(np.linspace(a,b,max(1, math.ceil((b-a)/4.8)), endpoint=False))
        for i,a in enumerate(beats):
            last = i == len(beats)-1
            chord = chords[1 if last else 3 if i and i == len(beats)-2 else i%4]
            self.harmony(float(a), (beats+[end])[i+1]-a, chord, last)

    def scored_beats(self, shots):
        """Time music against actual beats. A sustained shot gets the preceding decay."""
        chords=[(-3,4,9,12,16),(0,7,12,16,19),(-7,0,5,9,12),(-5,2,7,9,14)]
        sustain=chords[0]
        for i,s in enumerate(shots):
            a=s['startFrame']/self.fps
            end=s['endFrame']/self.fps
            note=s.get("sound") or ""
            hit=s.get("syncFrame",s["startFrame"])/self.fps
            require(a<=hit<end,"配乐落点应在本镜内")
            last=i==len(shots)-1
            chord=chords[1 if last else i%4]
            if re.search(r"静音|全无声|留白|无配乐|无音乐|只留[下]?物声|音乐停|配乐停",note):
                continue
            hold=re.search(r"延长|上一记|延续|余音|长音托|余韵|只留尾音",note) and not last
            if not hold:sustain=chord
            if hold or (not last and re.search(r"单音|一记|一声|高音|低音|轻落|渐入",note)):
                # Bowed resonances under sparse accents. Each starts softly and overlaps the next.
                self.mark(a,"延续和声" if hold else "弦乐渐入")
                t=clock(end-a+.64)
                env=np.interp(t,[0,.38*(end-a),end-a,end-a+.64],[0,1,.69,0])
                for j,step in enumerate((sustain[0]-12,sustain[1],sustain[2],sustain[3])):
                    phase=TAU*t*tone(self.key+step)
                    tonebed=np.sin(phase)+.31*np.sin(1.003*phase+.61)+.15*np.sin(2*phase)
                    self.add(a,tonebed*env,.062/(1+.4*j),(-.12,.37,-.42,.18)[j],.39)
            if hold:continue
            if re.search(r"(音乐|配乐|钢琴|乐声).{0,4}(退去|让位|退下|停下|退场)",note):
                self.mark(a,"音乐退让")
                continue
            if not last and re.search(r"一记|一声|轻落|单音|单个音",note):
                if re.search(r"低鼓|鼓点|低频",note):
                    self.mark(hit,"低鼓重音")
                    self.drum(hit,.2)
                else:
                    self.mark(hit,"单音重音")
                    offset=chord[0] if "低" in note else chord[-1] if "高" in note else chord[1]
                    self.pluck(hit,self.key+offset,.30,0)
                continue
            entry=hit if (not last and re.search(r"时渐入|后响起|落地时|起势时|才进入",note)) else a
            length=end-entry
            if length<.14:continue
            count=max(1,math.ceil(length/4.8))
            for j in range(count):
                self.harmony(entry+j*length/count,length/count,chord,last and j==count-1)
        # Attenuate the music bus before the dry effect is added, including its pre-roll.
        for s in shots:
            a,b=round(s["startFrame"]*RATE/self.fps),round(s["endFrame"]*RATE/self.fps)
            if re.search(r"静音|全无声|留白|无配乐|无音乐|只留[下]?物声|音乐停|配乐停",s.get("sound") or ""):
                n=min(a,round(.06*RATE))
                if n:self.audio[:,a-n:a]*=np.linspace(1,0,n)
                self.audio[:,a:b]=0
                continue
            for frame,kind,gain in cues(s):
                pos=round(frame*RATE/self.fps)
                lo=max(0,pos-round(.18*RATE))
                hi=min(self.n,pos+round(.4*RATE))
                t=(np.arange(lo,hi)-pos)/RATE
                self.audio[:,lo:hi]*=np.interp(t,[-.18,-.025,.09,.4],[1,.32,.32,1])

    def drum(self, sec, gain):
        t = clock(1.44)
        phase = TAU*(57*t+.54*(1-np.exp(-42*t))+.39*(1-np.exp(-8*t)))
        x = np.sin(phase)*np.exp(-4.2*t)+.32*np.sin(phase*1.61)*np.exp(-8*t)
        self.add(sec, x*(1-np.exp(-999*t)), gain)

    def material(self, frame, kind, gain, end):
        sec, d = frame/self.fps, (end-frame)/self.fps
        self.mark(sec, EFFECTS[kind][0])
        if kind == 'thud':
            self.drum(sec, .32*gain)
        elif kind in ('metal','china','click'):
            hz, parts = {
                'metal': (513, [(1,1,.59),(1.016,.54,.33),(1.79,.49,.51),(2.37,.36,.28),(3.12,.3,.21),(5.6,.14,.08)]),
                'china': (1284, [(1,1,.23),(1.009,.39,.19),(1.834,.57,.25),(2.59,.4,.11),(3.42,.32,.07)]),
                'click': (745, [(1,1,.016),(1.87,.61,.01),(3.13,.41,.009)])
            }[kind]
            t = clock(.17 if kind=='click' else 1.88)
            x = modes(t,hz,parts)+.86*band(t,2010,self.fx)*np.exp(-117*t)
            self.add(sec, x*np.minimum(1,t*3900), .087*gain, -.1)
        elif kind == 'drop':
            self.bubble(sec, 461, .14*gain)
            self.bubble(sec+.002, 972, .063*gain)
        else:
            d = min(d, {'air':3.1,'wind':4.2,'rub':.39,'pour':4.2}[kind])
            t = clock(d)
            f = {'air':4100,'wind':471,'rub':1880,'pour':2160}[kind]
            amp = np.interp(t/d, [0,.16,.72,1], [0,1,.85,0])
            for side in [-.61,.61]:
                self.add(sec, amp*band(t,f,self.fx), .023*gain, side, 0)
            if kind == 'pour':
                for dt in self.fx.uniform(0, d, round(170*d)):
                    self.bubble(sec+dt, np.exp(self.fx.uniform(6,8.26)), self.fx.uniform(.012,.047)*gain*np.sin(np.pi*dt/d)**.48)

    def bubble(self, sec, hz, gain):
        tau = min(.05, 14/hz)
        t = clock(tau*5)
        phase = TAU*hz*(t+.075*t*t/tau)
        self.add(sec, np.sin(phase)*np.minimum(1,t/tau*4)*np.exp(-t/tau), gain, .12, 0)

    def chunks(self, gain=1):
        for i in range(0, self.n, RATE):
            yield np.ascontiguousarray(self.audio[:, i:i+RATE].T * np.float32(gain))

    def master(self, target):
        n = min(self.n//3, int(.53*RATE))
        self.audio[:, -n:] *= np.linspace(1, 0, n)
        self.audio[:, :min(120, n)] *= np.linspace(0, 1, min(120, n))
        np.tanh(self.audio, out=self.audio)
        if not np.any(self.audio):
            print('无音乐与物声，输出静音')
            return 1
        # Meter only. Constant gain preserves transients and exact sample count.
        cmd = ['ffmpeg','-hide_banner','-nostats','-loglevel','info','-f','f32le','-ac','2',
               '-ar',str(RATE),'-i','pipe:0','-af','ebur128=peak=true:framelog=verbose','-f','null','-']
        with subprocess.Popen(cmd, stdin=subprocess.PIPE, stderr=subprocess.PIPE) as proc:
            for chunk in self.chunks():
                proc.stdin.write(chunk.astype('<f4', copy=False).tobytes())
            proc.stdin.close()
            log = proc.stderr.read().decode().rsplit('Summary:', 1)[-1]
            require(proc.wait() == 0, log)
        loudness = float(re.search(r'I:\s*(-?[.0-9]+)', log)[1])
        peak = float(re.search(r'Peak:\s*(-?[.0-9]+)', log)[1])
        change = min(target-loudness, -2.2-peak, 16)
        print(f'增益 {change:.1f} dB，表测真峰值加增益 {peak+change:.1f} dBTP')
        return 10**(change/20)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--timeline', required=True, type=Path)
    p.add_argument('--out', required=True, type=Path)
    p.add_argument('--style', choices=('silk','pulse','airy','none'), default='silk')
    p.add_argument('--seed', type=int, default=271)
    p.add_argument('--lufs', type=float, default=-16)
    p.add_argument('--no-foley', action='store_true')
    args = p.parse_args()
    require(args.seed >= 0 and -35 <= args.lufs <= -10, 'seed 须非负，lufs 可设为 -35 至 -10')
    out, events = args.out, args.out.with_suffix('.events.json')
    require(out.suffix.lower() == '.wav', '请指定 WAV 路径')
    require(not out.exists() and not events.exists(), '音频或事件文件已存在，请换输出名')
    fps, frames, shots = timeline(args.timeline)
    track = Track(args, fps, frames)
    if args.style != 'none':
        if all(s.get("reelBeat") for s in shots):
            track.scored_beats(shots)
        else:
            track.music(shots)
    if not args.no_foley:
        for shot in shots:
            for frame, kind, gain in cues(shot):
                track.material(frame, kind, gain, shot['endFrame'])
    gain = track.master(args.lufs)
    out.parent.mkdir(parents=True, exist_ok=True)
    with out.open('xb') as raw, wave.open(raw, 'wb') as wav:
        wav.setparams((2,3,RATE,track.n,'NONE','not compressed'))
        for chunk in track.chunks(gain):
            pcm = np.rint(np.clip(chunk, -1, 1)*8388607).astype('<i4')
            wav.writeframesraw(pcm.view('u1').reshape(-1,4)[:,:3].tobytes())
    with events.open('x', encoding='utf-8') as f:
        json.dump(sorted(track.events, key=lambda x:x['time']), f, ensure_ascii=False, indent=2)
    print(out, track.n, 'samples', events)


if __name__ == '__main__':
    try:
        main()
    except (ValueError, TypeError, KeyError, OSError) as exc:
        raise SystemExit(f'声音制作失败 {exc}')
