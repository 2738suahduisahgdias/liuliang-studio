"""Compose and mix an original 48 kHz stereo sound bed from the director's frames.

Usage: python soundtrack.py brief.json cues.json out.wav
Requires numpy and FFmpeg. No sample packs or network access.
"""
import json
import math
import re
import shutil
import subprocess
import sys
import wave
from pathlib import Path

import numpy as np


SR = 48000
TAU = 2 * math.pi


def seconds(duration):
    return np.arange(max(2, round(duration * SR)), dtype=np.float32) / SR


def unit(s):
    return s / max(1e-7, float(np.sqrt(np.mean(s * s))))


class Soundtrack:
    def __init__(self, direction, cues):
        rate = float(direction['fps'])
        shots = direction['shots']
        if not math.isfinite(rate) or rate <= 0:
            raise ValueError('需要有效的帧率')
        self.frames = [(round(s['startFrame'] * SR / rate), round(s['endFrame'] * SR / rate))
                       for s in shots]
        if not shots or not all(0 <= a < b <= 120 * SR for a, b in self.frames):
            raise ValueError('分镜时间超出范围')
        self.n = self.frames[-1][1]
        self.length = self.n / SR
        self.mix = np.zeros((self.n, 2), dtype=np.float32)
        self.buses={}
        self.channel='music'
        self.rng = np.random.default_rng(78231)
        self.rain = min(1., max(.4, float(cues.get('rain', .74))))
        self.score = cues.get('score', 'sparse')
        self.events = []
        times = cues.get('shots') or []
        self.scene = []
        for i, (a, b) in enumerate(self.frames):
            cue = times[i] if i < len(times) else {}
            default = (.53, .54, .66, .50)[i % 4]
            beat = min(.8, max(.3, float(cue.get('beat', default))))
            self.scene.append((a / SR, (b-a) / SR, (a + round(beat * (b-a))) / SR))
        subject = str(direction.get('subject', ''))
        self.station = len(self.scene) == 4 and bool(
            cues.get('station', '雨' in subject and '月台' in subject)
        )
        self.reel = None if self.station else cues.get("reelSkill")
        if self.reel:
            if len(times) != len(self.frames):
                raise ValueError("声音调度和分镜数量不符。")
            self.sounds = [s["audio"] for s in times]
            self.silent = [all(s[key]=="none" for key in ("air","foley","music")) for s in self.sounds]
            for i, cue in enumerate(times):
                start, span, _ = self.scene[i]
                frame = cue["syncFrame"]
                if not shots[i]["startFrame"] <= frame < shots[i]["endFrame"]:
                    raise ValueError("拟音落点必须在本镜内。")
                self.scene[i] = start, span, frame/rate

    def mark(self, at, name):
        self.events.append({'time': round(at, 4), 'event': name})

    def add(self, at, signal, gain, pan=0.):
        start = round(at * SR)
        lo, hi = max(0, start), min(self.n, start + len(signal))
        if hi <= lo:
            return
        x = signal[lo-start:hi-start]
        if self.channel not in self.buses:self.buses[self.channel]=np.zeros_like(self.mix)
        self.buses[self.channel][lo:hi,0] += x * (gain * math.sqrt(1-pan))
        self.buses[self.channel][lo:hi,1] += x * (gain * math.sqrt(1+pan))
        self.mix[lo:hi, 0] += x * (gain * math.sqrt(1-pan))
        self.mix[lo:hi, 1] += x * (gain * math.sqrt(1+pan))

    def noise(self, n, low, high, rate=None):
        # Color the noise, or filter an irregular train of impacts on a single surface.
        size = 1 << (int(n)-1).bit_length()
        if rate is None:
            src = self.rng.standard_normal(size, dtype=np.float32)
        else:
            src = np.zeros(size, np.float32)
            k = round(rate * size / SR)
            src[self.rng.integers(size, size=k)] = self.rng.uniform(-1, 1, k)
        freq = np.arange(size//2+1, dtype=np.float32) * (SR / size)
        g = freq * freq
        filt = g / (g + low**2) / (1 + g / high**2)**2
        return unit(np.fft.irfft(np.fft.rfft(src) * filt, n=size)[:n]).astype(np.float32)

    def rustle(self, at, duration, pan, gain, low, high, rate=None):
        t = seconds(duration)
        env = np.sin(t * (math.pi/duration))**1.6
        flutter = np.interp(t, np.linspace(0, duration, 12), self.rng.uniform(.5, 1.3, 12))
        self.add(at, self.noise(len(t), low, high, rate) * env * flutter, gain, pan)

    def drop(self, at, pitch, pan, gain):
        t = seconds(.095)
        # Short rising air-bubble resonance beneath the noisy splash.
        ping = np.sin(TAU * pitch * t * (1 + 8*t)) * np.exp(-112*t)
        splash = self.noise(len(t), 1400, 7600) * np.exp(-75*t)
        self.add(at, (ping + .46*splash) * (1 - np.exp(-1200*t)), gain, pan)

    def surroundings(self):
        _, _, stop = self.scene[0]
        b, _, ticket = self.scene[1]
        c, _, cross = self.scene[2]
        d, _, _ = self.scene[3]
        # Maintain the same stereo environment across cuts. Briefly pull the
        # distant layers back for the ticket and the decision under the canopy.
        key = [0, stop, b, ticket, c, cross, d, self.length]
        level = [1., .93, .95, .41, .68, .57, 1., .91]
        # Equal-power overlaps keep the filter buffers small without periodic loops.
        for start in range(-1, math.ceil(self.length), 5):
            t = seconds(6.)
            env = np.sin(np.minimum(1., np.minimum(t, 6-t))*math.pi/2)
            env *= np.interp(t+start, key, level)
            gust = np.interp(t, np.linspace(0, 6, 23), self.rng.uniform(.84, 1.12, 23))
            env *= self.rain * gust
            for p in (-.88, .88):
                self.add(start, self.noise(len(t), 280, 1650)*env, .033, p)
                self.add(start, self.noise(len(t), 2200, 8800)*env, .017, p)
                self.add(start, self.noise(len(t), 730, 3300, 670)*env, .012, p)
            self.add(start, self.noise(len(t), 58, 290)*env, .027)
            # The close umbrella rain persists as the wider roof recedes.
            nearby = np.interp(t+start, key, [.1, .39, .84, .6, .78, .7, .42, .13])
            for p in (-.57, .57):
                self.add(start, self.noise(len(t), 450, 1820, 128)*env*nearby, .016, p)
        for at in self.rng.uniform(0, self.length, round(23*self.length*self.rain)):
            amt = self.rng.uniform(.009, .039) * np.interp(at, key, level)
            self.drop(at, self.rng.uniform(900, 5200), self.rng.uniform(-1, 1), amt)
        for at in np.arange(.41, self.length, .78):
            at += self.rng.uniform(-.18, .16)
            gain = self.rain * np.interp(at, key, level) * self.rng.uniform(.05, .11)
            self.drop(at, self.rng.uniform(520, 890), -.68, gain)
            self.drop(at+.066, 1480, -.57, gain*.45)

        # The train is already rolling at the opening. Wheel pairs recede
        # into the distance before the first close shot.
        duration = min(12., b * 1.28)
        t = seconds(duration)
        env = np.cos(t * (math.pi/2/duration))**2
        rumble = self.noise(len(t), 50, 145) + .39*self.noise(len(t), 187, 880)
        steel = np.sin(TAU*(434*t-1.5*t*t)) + .43*np.sin(TAU*(655*t-2.2*t*t))
        self.add(0, env * (rumble + .23*steel), .048, -.29)
        for at in np.arange(.24, duration, .79):
            gain = .034 * (1-at/duration)
            for dt in (0, .121):
                self.rustle(at+dt, .17, -.44 + at/duration, gain, 90, 460)

    def breath(self, at, duration, pan, gain):
        self.mark(at, '呼吸')
        self.rustle(at, duration, pan, gain, 330, 1080)
        self.rustle(at+.10*duration, .86*duration, pan, .72*gain, 1550, 3450)

    def step(self, at, pan, gain, light=False):
        self.mark(at, '脚步')
        # Scale the wet impact down with drizzle, keeping the quieter
        # settings from being mastered around a single transient.
        gain *= min(1., self.rain/.74)
        t = seconds(.28)
        f = (148 if light else 106) * self.rng.uniform(.9, 1.1)
        wood = np.sin(TAU * f * t * (1-.67*t)) + .6 * self.noise(len(t), 75, 305)
        sole = self.noise(len(t), 245, 1260) * np.exp(-54*t)
        self.add(at, (wood*np.exp(-26*t) + .45*sole) * (1-np.exp(-475*t)), .184*gain, pan)
        self.rustle(at-.038, .126, pan, gain*.039, 1300, 4850)
        self.rustle(at+.057, .107, pan, gain*.053, 105, 520)
        self.rustle(at+.058, .173, pan, gain*.014, 1650, 8200, 2400)
        for dt in self.rng.uniform(.025, .17, 8):
            self.drop(at+dt, self.rng.uniform(690, 3410), pan, .031*gain)

    def foley(self):
        a, _, stop = self.scene[0]
        b, span, ticket = self.scene[1]
        c, _, step = self.scene[2]
        d, _, tilt = self.scene[3]
        self.step(a + (stop-a)*.48, .56, .69, True)
        self.step(stop, .32, .82, True)

        self.mark(ticket, '松开车票')
        self.rustle(ticket-.29, .61, -.16, .047, 680, 3950)
        for dt in (-.103, -.034, .022, .104, .157, .243):
            self.rustle(ticket+dt, self.rng.uniform(.045, .109), -.12, .039, 1530, 7350, 3350)
        self.breath(c-.29*span, .23*span, .112, .032)

        offer = c + (d-c)*.29
        self.mark(offer, '递伞')
        self.rustle(offer-.48, .79, .26, .046, 314, 1680)
        self.rustle(offer-.18, .57, .16, .025, 1800, 6400, 4900)
        self.rustle(offer+.21, .098, .135, .045, 370, 1980)
        self.breath(max(c, step-1.51), min(.87, (step-c)*.66), -.26, .027)
        self.rustle(step-.50, .62, -.23, .039, 360, 2140)
        self.step(step, -.117, 1.03)
        self.rustle(step+.1, .52, -.06, .044, 510, 2250)
        self.breath(step+.42, min(1.37, (d-step)*.73), .02, .021)

        self.mark(tilt, '伞向中间偏')
        self.rustle(tilt-.36, .61, .087, .032, 490, 2940)
        self.rustle(tilt-.19, .46, .04, .018, 1970, 6410, 2200)
        room = self.length-tilt
        for i, dt in enumerate((.15, .29, .45, .59)):
            self.step(tilt + room*dt, -.11 if i%2 else .12, .72-.09*i, i%2 == 0)

    def key(self, at, midi, velocity, span):
        """Soft hammer, paired strings, progressively shorter partial decays."""
        duration = min(span, self.length-at)
        if duration < .035:
            return
        t = seconds(duration)
        f = 440 * 2**((midi-69)/12)
        pan = min(.55, max(-.55, (midi-60)*.018))
        for delta, side in ((-.00094, -.29), (.00094, .29)):
            sound = np.zeros_like(t)
            for i, amplitude in enumerate((1., .57, .39, .19, .154, .083, .058), start=1):
                frequency = f*(1+delta)*i*math.sqrt(1+.00012*i*i)
                decay = (.28 + .126*i**1.26) * (f/228)**.41
                envelope = np.exp(-decay*t)
                if self.score != 'ambient' and i > 2:
                    envelope += .85*np.exp(-15*t)
                sound += amplitude*np.sin(TAU*frequency*t) * envelope
            attack = 21 if self.score == 'ambient' else 132
            env = (1-np.exp(-attack*t)) * np.minimum(1, (duration-t)/.57)
            self.add(at, sound*env, velocity*.5, pan+side)
        if self.score != 'ambient':
            self.rustle(at, .065, pan, .08*velocity, 97, 1650)

    def chord(self, at, notes, velocity, span):
        self.mark(at, '琴音')
        for i, midi in enumerate(notes):
            self.key(at+.058*i, midi, velocity*(.93 if i else .72), span)

    def music(self):
        if self.station:
            _, _, decision = self.scene[2]
            end, _, tilt = self.scene[3]
            at = decision + min(.65, (end-decision)*.34)
            v = {'ambient': .024, 'warm': .068}.get(self.score, .05)
            self.chord(at, (43, 54, 59, 62), v, self.length)
            if self.score == 'warm':
                self.key(at+(end-at)*.46, 69, v*.75, self.length)
                self.key(at+(end-at)*.79, 66, v*.58, self.length)
            self.chord(end+.12, (38, 57, 64, 66), v*.91, self.length)
            if self.score != 'ambient':
                self.key(tilt, 74, v*.71, self.length)
            return

        # Fresh, lightly syncopated motif for briefs without a station scene.
        progression = [(41, 57, 60, 67), (48, 55, 62, 64),
                       (45, 55, 60, 64), (43, 57, 59, 62)]
        pace = {'ambient': 3.75, 'warm': 2.25}.get(self.score, 2.85)
        for i, at in enumerate(np.arange(.015, self.length-.03, pace)):
            notes = progression[i % 4]
            self.chord(at, notes, .062, 1.84*pace)
            if self.score != 'ambient':
                self.key(at + pace*.38, notes[1]+12, .037, pace)
                self.key(at + pace*.75, notes[3]+5, .025, pace)
        for _, _, beat in self.scene:
            self.key(beat, 72, .021, 1.54)
            self.rustle(beat-.13, .22, .22, .005, 1500, 7200)

    def reel_air(self, i, kind, bridge):
        """Synthesize only the specified environment. Keep overlaps out of silent shots."""
        start, span, beat = self.scene[i]
        end = start+span
        if bridge=="lead" and i>0 and not self.silent[i-1]:
            start -= min(.32,self.scene[i-1][1]*.30)
        if bridge=="tail" and i+1<len(self.scene) and not self.silent[i+1]:
            end += min(.37,self.scene[i+1][1]*.30)
        label,lo,hi,level = {
            "wind":("风声",68,520,.020),
            "water":("水岸",145,2900,.023),
            "room":("室内底声",68,430,.007),
            "street":("街道远声",58,810,.018),
        }[kind]
        self.mark(start,label)
        span=end-start
        # Short overlapping bands avoid an unbounded FFT on long shots.
        for offset in np.arange(0,span,2.5):
            t=seconds(min(span-offset,3.0))
            fade=np.clip(np.minimum(t+offset,span-offset-t)/min(.15,span*.25),0,1)
            if offset>0:
                fade*=np.clip(t/.5,0,1)
            if span-offset>2.5:
                fade*=np.clip((3-t)/.5,0,1)
            a=t+offset
            pulse={"water":.69+.31*np.sin(TAU*(a*.29+.06*np.sin(a))),
                   "street":.82+.18*np.sin(TAU*a*.18),
                   "wind":.74+.26*np.sin(TAU*(a*.41+.13*np.sin(a))),
                   "room":1.}[kind]
            env=np.sin(fade*math.pi*.5)*pulse
            if self.sounds[i]["foley"]!="none":
                env*=1-.32*np.exp(-((start+a-beat)/.24)**2)
            for pan in (-.76,.76):
                self.add(start+offset,self.noise(len(t),lo,hi)*env,level,pan)
                if kind=="water":
                    self.add(start+offset,self.noise(len(t),1250,6900,1550)*env**2,.008,pan)

    def reel_action(self, kind, at):
        """One contact per actual cue. Air and release are independent of the rain set."""
        if kind=="none":
            return
        self.mark(at,{"click":"按键","cloth":"轻摩擦","metal":"金属接触",
                      "drop":"水滴","knock":"轻叩","step":"脚步"}[kind])
        if kind=="drop":
            self.drop(at,1120,.10,.16)
        elif kind=="cloth":
            self.rustle(at-.09,.21,-.06,.063,690,4900,4100)
        elif kind=="metal":
            t=seconds(.62)
            ring=sum(np.sin(TAU*f*t)*np.exp(-decay*t)*amp for f,decay,amp in
                     ((1190,10,.115),(2003,17,.065),(3470,29,.055)))
            self.add(at,ring*(1-np.exp(-2800*t)),1.,-.07)
        else:
            pitch,decay,hi={"knock":(218,30,1850),"step":(102,21,900),
                            "click":(1250,115,5200)}[kind]
            t=seconds(6./decay)
            thump=np.sin(TAU*pitch*t*(1-.33*t))
            edge=self.noise(len(t),pitch,hi)*np.exp(-decay*t)
            self.add(at,(thump+.67*edge)*np.exp(-decay*t)*(1-np.exp(-2100*t)),.143)
            if kind=="step":
                self.rustle(at+.04,.16,-.09,.022,510,2400)

    def reel_mix(self):
        chords=[(43,57,60,64),(45,55,60,64),(41,57,60,67),(48,55,62,64)]
        for i,(cue,(start,span,beat)) in enumerate(zip(self.sounds,self.scene)):
            if cue["music"]=="none":
                continue
            notes=chords[i%len(chords)]
            gain=.022 if cue["music"]=="soft" else .046
            self.mark(start,"琴音")
            for k,note in enumerate(notes):
                off=.058*k
                self.key(start+off,note,gain*(.93 if k else .72),min(span-off,4.8))
            if beat-start>.2 and cue["foley"]=="none":
                self.key(beat,notes[-1]+7,gain*.53,min(start+span-beat,1.8))
            for n,off in enumerate(np.arange(2.8,span-.15,2.8)):
                self.key(start+off,notes[(n+1)%4],gain*.73,min(span-off,3.7))
        for i,cue in enumerate(self.sounds):
            if cue["air"]!="none":
                self.channel='ambience'
                self.reel_air(i,cue["air"],cue["bridge"])
            self.channel='sfx'
            self.reel_action(cue["foley"],self.scene[i][2])

    def finish(self, path):
        if self.station:
            self.channel='ambience'
            self.surroundings()
            self.channel='sfx'
            self.foley()
        self.channel='music'
        if self.reel:
            self.reel_mix()
        else:
            self.music()
        # Apply the same room, fades and intentional silences to each actual bus.
        complete=self.mix
        for name,bus in self.buses.items():
            self.mix=bus
            self._space()
        self.mix=complete
        self._space()
        return self._master(path)

    def _space(self):
        # A few asymmetric reflections of the platform roof. Work backwards
        # in blocks to avoid feeding echoes back into themselves.
        for delay, gain in ((.021, .144), (.037, .102), (.064, .081),
                            (.093, .063), (.158, .041), (.234, .022)):
            lag = round(SR*delay)
            for end in range(self.n, lag, -SR):
                start = max(lag, end-SR)
                self.mix[start:end] += self.mix[start-lag:end-lag, ::-1]*gain

        for samples, edge in ((min(round(.18*SR), self.n//4), self.mix),
                              (min(round(1.32*SR), self.n//3), self.mix[::-1])):
            if samples:
                edge[:samples] *= np.sin(np.linspace(0, math.pi/2, samples))[:, None]**2

        if self.reel:
            for mute,(a,b) in zip(self.silent,self.frames):
                if mute:
                    self.mix[a:b]=0
                    # Collapse tails at a designed silence without a discontinuity.
                    for region in (self.mix[max(0,a-480):a][::-1],self.mix[b:b+480]):
                        region*=np.linspace(0,1,len(region))[:,None]
    def _master(self,path):
        if self.reel:
            # A silent screen capture gets literal PCM zeroes. EBU R128 has
            # no finite peak for this case, and dithering would add noise.
            if not np.any(self.mix):
                with wave.open(str(path),'wb') as wav:
                    wav.setparams((2,2,SR,self.n,'NONE','not compressed'))
                    wav.writeframes(bytes(4*self.n))
                return {'samples':self.n,'sampleRate':SR,'lufs':None,'peakDbTP':None,
                        'station':False,'silent':True,'events':[]}

        # Measure the entire render, then apply constant gain so changes in
        # perspective and rests survive mastering. Keep true peak headroom.
        command = [shutil.which('ffmpeg') or '/usr/local/bin/ffmpeg', '-nostats',
                   '-hide_banner', '-f', 'f32le', '-ar', str(SR), '-ac', '2',
                   '-i', 'pipe:0', '-af', 'ebur128=peak=true', '-f', 'null', '-']
        result = subprocess.run(command, input=memoryview(self.mix).cast('B'),
                                stderr=subprocess.PIPE, check=True)
        report = result.stderr.decode(errors='replace')
        lufs = float(re.findall(r'\bI:\s*([\d.+-]+) LUFS', report)[-1])
        peak = float(re.findall(r'Peak:\s*([\d.+-]+) dBFS', report)[-1])
        gain_db = min(-18-lufs, -2-peak)
        if self.reel:
            # A single small click on an otherwise quiet timeline must
            # not be inflated to the integrated level of a music track.
            gain_db = min(gain_db,6.)
        for role,bus in self.buses.items():
            if not np.any(bus):continue
            with wave.open(str(Path(path).with_name('isolate-'+role+'.wav')),'wb') as track:
                track.setparams((2,2,SR,self.n,'NONE','not compressed'))
                for a in range(0,self.n,SR):
                    block=bus[a:a+SR]*(32767*10**(gain_db/20))
                    track.writeframesraw(np.rint(block).clip(-32768,32767).astype('<i2').tobytes())
        with wave.open(str(path), 'wb') as wav:
            wav.setparams((2, 2, SR, self.n, 'NONE', 'not compressed'))
            for start in range(0, self.n, SR):
                pcm = self.mix[start:start+SR] * (32767 * 10**(gain_db/20))
                dither = self.rng.random(pcm.shape) - self.rng.random(pcm.shape)
                pcm += np.where(pcm==0,0,dither) if self.reel else dither
                wav.writeframesraw(np.rint(pcm).clip(-32768, 32767).astype('<i2').tobytes())
        return {'samples': self.n, 'sampleRate': SR, 'lufs': round(lufs+gain_db, 1),
                'peakDbTP': round(peak+gain_db, 1), 'station': self.station,
                'events': sorted(self.events, key=lambda x: x['time'])}


if __name__ == '__main__':
    brief_path, cues_path, audio_path = map(Path, sys.argv[1:])
    brief = json.loads(brief_path.read_text(encoding='utf-8'))
    cues = json.loads(cues_path.read_text(encoding='utf-8'))
    track = Soundtrack(brief.get('direction', brief), cues)
    print(json.dumps(track.finish(audio_path), ensure_ascii=False))
