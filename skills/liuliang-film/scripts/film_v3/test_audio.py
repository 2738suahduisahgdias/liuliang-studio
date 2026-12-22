"""Offline film audio integration tests, no video generation or project data."""
import json
import os
from pathlib import Path
import tempfile
import unittest
import numpy as np
import subprocess as sp

import audio
from cinetic import stage

class SoundTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.addCleanup(os.chdir,Path.cwd())
        os.chdir(temp.name)
        self.n = audio.RATE*5
        self.t = np.arange(self.n)/audio.RATE
        self.music = []
        for i, bpm in enumerate((90,135)):
            freq = 350+50*i
            wind = np.exp(-14*np.remainder(self.t,60/bpm))
            self.save(f'song{i}.wav', (.04+.35*i)*wind*np.cos(2*np.pi*self.t*freq))
            self.music.append(dict(file=f'song{i}.wav', role='music', start=0, end=5, observations=[]))
        self.save('voice.wav',.2*np.sin(self.t*2*np.pi*223)*(self.t>1)*(self.t<3))
        self.save('live.wav',.05*np.sin(self.t*2*np.pi*800))
        r = np.random.default_rng(72)
        impact = np.zeros(audio.RATE)
        impact[12000:15000] = r.normal(0,.05,3000)
        impact[12035] = .85
        self.save('fx.wav',impact)

    def save(self,name,x):
        audio._write(Path(name), np.stack((x,x),1))

    def project(self,fps=30):
        track, score = audio.choose({'intent':'快速','musicChoice':'song0.wav'}, self.music, ['击球'],5)
        return dict(fps=fps, frames=5*fps, music=track['file'],score=score, voice='voice.wav',
                    syncSound=True, continuous=True, shots=[dict(start=0,stop=5*fps,action='击球',
                    cue=dict(at=1.5,offset=.2,file='fx.wav'),clip=dict(audio=True,sourceIn=0,
                    file='live.wav',tracking={'path':[[0,.01,.3],[1.5,.1,.3],[2,.95,.3]]}))])

    def test_choose(self):
        track, score = audio.choose({'intent':'冲刺'},self.music,['击球'],5)
        print('BPM',[(k['file'],k['bpm'],k['score']) for k in score['candidates']])
        self.assertEqual(track['file'],'song1.wav')
        self.assertTrue(track['accents'])
        self.assertEqual(self.project()['music'],'song0.wav')
        self.assertIsNone(audio.choose({},[],['击球'],5)[0])
        with self.assertRaises(ValueError):
            audio.choose({'musicChoice':'unknown'},self.music,['击球'],5)

    def test_mix(self):
        d = self.project(60)
        audio.mix(d)
        json.dumps(d,allow_nan=False)
        self.assertLess(d['soundDesign']['duckMin'],.55)
        marks = d['soundDesign']['cues']
        self.assertEqual(marks[0]['frame'],90)
        self.assertLess(abs(marks[0]['hit_ms']-250.73),.1)
        self.assertLess(marks[0]['pan_keys'][0][1],0)
        self.assertGreater(marks[0]['pan_keys'][-1][1],0)
        decoded = lambda p: stage._decode(p,0,5)
        s = {key:decoded('声音/'+key+'.wav') for key in ('人声','同期声','音效','配乐','等响A','等响B')}
        self.assertLess(float(np.max(np.abs(s['人声']+s['同期声']+s['音效']+s['配乐']-decoded('mix.wav')))),.00012)
        self.assertGreater(np.max(np.abs(s['音效'][:,0])),np.max(np.abs(s['音效'][:,1])))
        self.assertGreater(np.corrcoef(s['人声'][:,0],decoded('voice.wav')[:,0])[0,1],.99999)
        self.assertGreater(np.corrcoef(s['同期声'][:,0],decoded('live.wav')[:,0])[0,1],.99999)
        levels = [v['measured']['lufs'] for v in d['soundDesign']['takes']]
        print('matched',levels)
        self.assertLess(abs(levels[0]-levels[1]),.51)
        sp.run(['ffmpeg','-v','error','-i','mix.wav','-c:a','aac','-b:a','192k','encoded.m4a'],check=True)
        report = audio.review(d,'encoded.m4a')
        json.dumps(report,allow_nan=False)
        print(report)
        self.assertTrue(report['matches'][0]['aligned'])
        self.assertIn('mono',report['signals'])
        self.assertIn('A · song0',Path(report['audition']).read_text())
        self.assertIn('src="../encoded.m4a"',Path(report['audition']).read_text())
        # No effect, delayed effect and phase cancellation are distinct failure cases.
        weak = audio.review(d,'voice.wav')
        self.assertFalse(weak['matches'][0]['aligned'])
        audio._write(Path('late.wav'),np.roll(decoded('mix.wav'),round(.05*audio.RATE),axis=0))
        self.assertFalse(audio.review(d,'late.wav')['matches'][0]['aligned'])
        audio._write(Path('cancel.wav'),decoded('voice.wav')*np.array([1.,-1.]))
        self.assertGreater(audio.review(d,'cancel.wav')['signals']['foldLoss']['db'],60)

    def test_limits(self):
        d = self.project()
        d['frames'] -= 1
        with self.assertRaisesRegex(ValueError,'干声长于'):
            audio.mix(d)
        d = self.project()
        d.update(music=None,voice=None,syncSound=False,score=dict(candidates=[]))
        d['shots'][0]['cue']=None
        audio.mix(d)
        self.assertEqual(audio.review(d,'mix.wav')['status'],'no-signal')

if __name__=='__main__':
    unittest.main()
