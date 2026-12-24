"""Local shot sound review. Mono 16 kHz floats in, diagnostic scores out.
Classification windows are reusable within a whole source span. No ASR downloads.
"""
import json
import math
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import wave
from functools import lru_cache

import numpy as np

RATE = 16000
_VOICE = {'speech', 'whispering', 'chatter', 'babble', 'shout', 'yell', 'children_shouting', 'rapping'}
_ENGINE = {'engine', 'engine_idling', 'engine_accelerating_revving', 'truck', 'aircraft', 'power_tool',
           'helicopter', 'drill', 'blender', 'vacuum_cleaner', 'fan', 'air_conditioner'}


def load_pcm(path, start, seconds):
    """Read the first local audio stream. Missing audio yields an explicit unusable result."""
    start, seconds = float(start), float(seconds)
    if not math.isfinite(start+seconds) or start < 0 or not 0 < seconds <= 300:
        raise ValueError('声音复查时段无效')
    cmd = [shutil.which('ffmpeg') or '/usr/local/bin/ffmpeg','-nostdin','-v','error',
           '-protocol_whitelist','file','-ss',str(start),'-t',str(seconds),'-i',str(path),
           '-map','0:a:0?','-vn','-dn','-sn','-af','aresample=16000:async=1:first_pts=0',
           '-ac','1','-ar',str(RATE),'-f','f32le','pipe:1']
    p = subprocess.run(cmd,capture_output=True,timeout=max(30,seconds*2))
    if p.returncode:
        return np.empty(0,dtype='f')
    return np.frombuffer(p.stdout,dtype='<f4')[:round(seconds*RATE)]


@lru_cache(maxsize=8)
def _tags(wav_bytes):
    # Reuse the existing, installed Apple SoundAnalysis executable. No model downloads or compilation.
    try:
        import jx_audio
        binary = Path(jx_audio._BIN)
        if not binary.is_file() or not os.access(binary,os.X_OK):
            return '[]'
        with tempfile.TemporaryDirectory(prefix='jx-acoustics-') as scratch:
            path = Path(scratch)/'sound.wav'
            with wave.open(str(path),'wb') as f:
                f.setparams((1,2,RATE,0,'NONE',''))
                f.writeframes(wav_bytes)
            with jx_audio._SOUND_GUARD:
                out = subprocess.run([binary,path],capture_output=True,timeout=30,check=True)
            return out.stdout.decode('utf8')
    except (OSError,AttributeError,ImportError,subprocess.SubprocessError,UnicodeError):
        return '[]'


def classify(pcm):
    """Analyze a complete local interval once. Times are relative to pcm[0]."""
    a=np.asarray(pcm,dtype=np.float32).reshape(-1)
    if len(a)<RATE*.45 or not np.isfinite(a).all() or np.max(np.abs(a))<.0001:
        return []
    if len(a)<RATE:
        a=np.pad(a,(0,RATE-len(a)))
    try:
        return json.loads(_tags(np.clip(a*32768,-32768,32767).astype('<i2').tobytes()))
    except ValueError:
        return []


def _runs(flags):
    edges=np.flatnonzero(np.diff(np.r_[0, np.asarray(flags,dtype='i1'), 0]))
    return [(int(a),int(b)) for a,b in edges.reshape(-1,2)]


def _series(windows, start, t, ids):
    out=np.zeros(len(t))
    for row in windows:
        value=max((float(e['p']) for e in row['tags'] if e['id'] in ids),default=0.)
        if not value:continue
        hit=(t+start>=row['a']) & (t+start<row['z'])
        out[hit]=np.maximum(out[hit],value)
    return out


def _fraction(mask):
    return float(np.mean(mask)) if len(mask) else 0.


def _maxspan(mask,step=.02):
    return max((round(step*(b-a),3) for a,b in _runs(mask)),default=0.)


def _steady_band(power, hz):
    # Look for the same narrow resonance persisting in many 200 ms blocks.
    # Ignore isolated percussive hits. Engines may resonate well above the bass band.
    keep=hz>=120
    audible=power[:,keep]
    dist=audible/np.maximum(1e-14,audible.sum(axis=1,keepdims=True))
    mean=dist.mean(0)
    weight=np.convolve(mean,np.ones(9),mode='same')
    weight[hz[keep]<220]=0
    weight[hz[keep]>3500]=0
    k=int(np.argmax(weight))
    bins=dist[:,max(k-4,0):k+5].sum(1)
    blocks=len(bins)//10
    occupied=bins[:blocks*10].reshape(-1,10).mean(1) if blocks else bins
    return float(hz[keep][k]),float(weight[k]),_fraction(occupied>=.15),_maxspan(occupied>=.15,.20)


def analyze(pcm, windows=None, start=0.):
    """Return hard defects plus a soft ranking cost. For sliding windows pass classify(whole)
    and the offset of the current slice in seconds. [] disables classifier calls.
    """
    a=np.asarray(pcm,dtype=np.float32).reshape(-1)
    if len(a)<RATE*.18 or not np.isfinite(a).all() or np.sqrt(np.mean(a*a))<.00035:
        return dict(rumble=False,speech=False,issues=['无可辨识的现场声或原声不足'],cost=1.,filterable=False,
                    wind=False,fragment=False,seconds=round(len(a)/RATE,3),usable=False)
    if windows is None:
        windows=classify(a)
    step=320; extent=len(a)/RATE
    frames=np.lib.stride_tricks.sliding_window_view(a,1024)[::step]
    t=(np.arange(len(frames))*step+512)/RATE
    power=np.abs(np.fft.rfft((frames-frames.mean(1,keepdims=True))*np.hanning(1024)))**2
    hz=np.fft.rfftfreq(1024,1/RATE)
    total=np.maximum(1e-12,power.sum(1))
    level=10*np.log10(total/(1024*1024*3/16))
    active=level>max(-67,float(np.percentile(level,90))-32)
    sub=power[:,hz<100].sum(1)/total
    bass=power[:,hz<190].sum(1)/total
    strong=_fraction((sub>.79)&active)
    bassy=_fraction((bass>.81)&active)
    f0,weight,occupancy,span=_steady_band(power,hz)
    voice=_series(windows,start,t,_VOICE)
    motors=_series(windows,start,t,_ENGINE)
    windy=_series(windows,start,t,{'wind_noise_microphone'})
    music=_series(windows,start,t,{'music','singing'})
    voice_likely=voice>=.40
    speech_span=_maxspan(voice_likely)
    pieces=_runs(voice_likely)
    speech=bool((voice.max()>=.46 and speech_span>=.13) or _fraction(voice>=.27)>.20)
    # A lone speech tag is not proof of a broken sentence. Require very short
    # material or disconnected bursts, especially when one reaches an edge.
    at_edge=bool(voice_likely[0] or voice_likely[-1])
    fragments=bool(speech and speech_span>=.13 and (
        (speech_span<=1.24 and (at_edge or extent>1.7)) or
        (at_edge and speech_span<=1.62 and _fraction(voice_likely)<.40) or
        (len(pieces)>=2 and (at_edge or _fraction(voice_likely)<.63))))
    motor=_fraction(motors>.42)
    # A steady whine plus low-frequency bed is characteristic of machinery. A pure
    # high-pitched tone, transient call or broad surf should not satisfy both tests.
    tonal=bool((span>=1.15 or (extent>=.72 and occupancy>=.85)) and weight>.17 and
               occupancy>=.50 and (_fraction(sub>.30)>.25 or motor>.23) and _fraction(music>.65)<.5)
    # Also cover stable bass harmonics whose fundamental sits above the sub-bass range.
    bass_bins=power[:,hz<190]/total[:,None]
    held_bass=bool(extent>=.8 and bassy>.87 and np.max(bass_bins.mean(0))>.30
                   and not speech and _fraction(music>.6)<.40)
    deep=bool(extent>=.42 and (strong>.75 or (bassy>.90 and strong>.42) or held_bass))
    machine=bool(motor>.44 and (_fraction(sub>.44)>.34 or weight>.20))
    rumble=bool(tonal or deep or machine)
    wind=bool((_fraction(windy>.52)>.34 and _fraction(sub>.45)>.21) or
              (_maxspan((sub>.84)&active)>=.34 and strong>.56 and np.std(level)>6.5))
    issues=[]
    if rumble:issues.append('持续机械轰鸣或窄带共振' if tonal or machine else '持续低频轰鸣占据现场声')
    if wind:issues.append('风噪或低频扑麦持续压过现场声')
    if fragments:issues.append('短促或分散的人声落在剪口附近' if at_edge else '现场声夹杂零碎人声')
    cost=min(1.,.27*strong+.10*bassy+.28*min(1,weight)*occupancy+.17*motor+
             .36*rumble+.24*wind+.24*speech+.33*fragments+.08*float(voice.max()))
    return dict(usable=True,rumble=rumble,speech=speech,wind=wind,fragment=fragments,issues=issues,
                cost=round(float(cost),4),seconds=round(extent,3),filterable=bool((deep or wind) and not (tonal or machine or speech)),
                classifier=bool(windows),speechConfidence=round(float(voice.max()),3),speechSpans=[
                    [round(float(max(0,t[x]-.02)),3),round(float(min(extent,t[y-1]+.02)),3)] for x,y in pieces],
                lowShare=round(strong,3),resonanceHz=round(f0,1),resonanceShare=round(weight,3),
                resonanceSeconds=span,engineShare=round(motor,3),level=round(float(np.median(level)),2))
