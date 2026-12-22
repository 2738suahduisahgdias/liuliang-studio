"""Functional coverage of three-dimensional shots, portrait layout and locked original recordings."""
from pathlib import Path
from tempfile import TemporaryDirectory
from contextlib import chdir
import unittest, os, wave
from copy import deepcopy
import numpy as np
from film_v3 import formatting, scene3d, visual, takes

class Phone(unittest.TestCase):
    def test_solid_parts(self):
        pts=scene3d.geometry()
        self.assertEqual(pts.shape[1],8)
        self.assertEqual(len(pts)%3,0)
        self.assertTrue(np.isfinite(pts).all())
        self.assertGreater(len(pts),30000)
        self.assertEqual(set(pts[:,6]),{-1,1})
        self.assertGreater(np.ptp(pts[:,2]),.1)
        self.assertTrue({3,4,5,6,7}<=set(pts[:,7]))
    def test_camera(self):
        path=[[0,2,0,1,2,.4,.5],[.6,120,70,6,6,.51,.55],[1,180,180,1,2,.4,.5]]
        samples=scene3d.spline(path)(np.linspace(0,1,101))
        self.assertTrue((np.diff(samples[:,0])>=0).all())
        self.assertAlmostEqual(samples[60,1],70.)
        for i,q in [(0,.01),(1,181),(5,-1),(2,float('nan'))]:
            bad=deepcopy(path);bad[0][i]=q
            with self.assertRaises(ValueError):scene3d.spline(bad)
    def test_gpu_mirror_and_fold(self):
        st=scene3d.Stage((360,640))
        self.addCleanup(st.close)
        src=np.zeros((180,320,3),np.uint8)
        src[:,:160,0]=255;src[:,160:,2]=255
        def render(angle,yaw,active=1.):
            return st.image(src,np.zeros((54,96),np.uint8),0,[angle,yaw,0,0,.37,.5],[.5,.5,.8],.5,active,active)
        front,back=render(180,0),render(180,180)
        self.assertGreater(np.mean(abs(front.astype(float)-render(32,0))),10.)
        self.assertGreater(np.mean(abs(back.astype(float)-render(180,180,0.))),5.)
        for arr,x1,x2 in [(front,92,230),(back,300,208)]:
            self.assertGreater(int(arr[320,x1,0])-int(arr[320,x1,2]),100)
            self.assertGreater(int(arr[320,x2,2])-int(arr[320,x2,0]),100)
    def test_format(self):
        for ratio,size in [('16:9',(1920,1080)),('9:16',(1080,1920))]:
            self.assertEqual(visual._dimensions(dict(scene3D=True,ratio=ratio)),size)
        with self.assertRaises(ValueError):formatting.check_source({'ratio':'1:1'},[])
    def test_portrait_crop(self):
        def crop(w,h,focus):
            s=dict(clip=dict(file='raw'),design={'text':''})
            formatting.prepare_shot(s,dict(focus=focus),dict(ratio='9:16'),[dict(file='raw',role='video',video=dict(width=w,height=h))],None)
            return s['crop']
        self.assertEqual(crop(1080,1920,[0,0]),[0,0,1080,1920])
        self.assertEqual(crop(3840,2160,[1,1]),[2625,0,1215,2160])
        with self.assertRaises(ValueError):crop(1920,1080,[.5,.5])
        with self.assertRaises(ValueError):crop(3840,2160,[-1,.5])
class InputRecording(unittest.TestCase):
    def test_origin(self):
        with self.assertRaises(ValueError):takes.bindings({'voiceOrigin':'recording'})
        with self.assertRaises(ValueError):takes.ingest(dict(recording={'path':'dry'},voice=['second']),Path.cwd())
    def test_original_pcm_and_rejection(self):
        # This test only uses expendable, known PCM as an integrity probe.
        with TemporaryDirectory() as folder,chdir(folder):
            p=Path('probe.wav')
            data=np.arange(32000,dtype='<i2')
            with wave.open(str(p),'wb') as f:
                f.setparams((1,2,16000,0,'NONE',''))
                f.writeframes(data.tobytes())
            cfg=dict(recording=dict(path=p.name,start=.25,end=1.75,transcript='完整原句'),copy='缺字')
            with self.assertRaises(ValueError):takes.ingest(cfg,Path.cwd())
            cfg['copy']='完整原句'
            takes.ingest(cfg,Path.cwd())
            with wave.open(cfg['voice'][0]) as f:self.assertEqual(f.readframes(30000),data[4000:28000].tobytes())
            self.assertIn(str(p.resolve()),takes.bindings(cfg))
            cfg['recording']['speed']=1.1
            with self.assertRaises(ValueError):takes.bindings(cfg)
            cfg['recording']['speed']=1
            p.write_bytes(b'changed')
            with self.assertRaises(ValueError):takes.bindings(cfg)

class BilingualType(unittest.TestCase):
    def test_visible_clusters_after_whitespace(self):
        from cinetic import lettering
        label='打开 iPhone Duo，'
        r=lettering.shape('/System/Library/Fonts/Hiragino Sans GB.ttc',label).place(100,0,0)
        self.assertEqual(''.join(c.text for c in r.clusters),label.replace(' ',''))
        for a,b in zip(r.clusters,r.clusters[1:]):
            self.assertLess(a.path.computeTightBounds().right(),b.path.computeTightBounds().left())
