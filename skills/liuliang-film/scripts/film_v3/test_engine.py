"""Cross-module regression checks. No signing, publishing or external services."""
import json
import math
import unittest
from pathlib import Path
from unittest.mock import patch
import numpy as np
import engine
import registry
from cinetic import review, stage, tempo
from studio import read,sha
import creation


class IntegratedChecks(unittest.TestCase):
    def test_chinese_density(self):
        line="从栏杆上方腾空越过再稳稳地落回地面"
        q=[]
        lines=review.script_windows([dict(frame=0,line=line,readable=0,read_until=10,
                                          read_seconds=1/3)],30,30,q)
        self.assertEqual(lines['lines'][0]['words'],17)
        self.assertTrue(q)
        with self.assertRaisesRegex(ValueError,'阅读时长'):
            engine.timing(line,10,30,'caption')
        t=engine.timing(line,100,30,'caption')
        self.assertGreaterEqual(t['until']-t['read'],math.ceil(17/7*30))
        self.assertEqual(engine.reading('1080p与24.5%')['units'],3)

    def test_handoff_control(self):
        a=lambda t:[(90*t,200)]
        b=lambda t:[(126-60*(t-1),200)]
        d=stage.handoff(a,b,1,fps=30)
        self.assertEqual(d['max_px'],36)
        self.assertAlmostEqual(d['max_velocity_change'],5)
        self.assertAlmostEqual(stage.handoff(a,a,1,fps=30)['max_velocity_change'],0)

    def test_lull(self):
        rows=[dict(t=i/10,frame=i*3,previous=i*3-6,area=0 if 12<=i<=30 else .3,
                   center=0 if 12<=i<=30 else .24,outside=.2) for i in range(2,50)]
        result=tempo.summarize(rows,5,tail=0)
        self.assertEqual([result['quiet_runs'][0][k] for k in ('start','end')],[1,3])
        self.assertGreater(result['strongest']['mean_area'],result['inspect'][0]['mean_area'])

    def test_native_timing_and_voice(self):
        cfg={'musicChoice':None}
        music,score,edges=engine._timing(cfg,['随浪','入海'],[],{'end':2.003,'observations':[]},False,60,[])
        self.assertEqual(edges[-1],121)
        self.assertEqual(creation.bounds(['一','二'],2,None,None),[0,30,60])
        with self.assertRaisesRegex(ValueError,'切点'):
            engine._timing(dict(cfg,cutFrames=[0,60,120]),['一','二'],[],{'end':2.003,'observations':[]},False,60,[])
        self.assertEqual(engine.timing('起跳',40,30,'blur',[.34],0)['read'],10)

    def test_registered_assets(self):
        obj=registry.Sources({'autoSound':False})
        for mode in (*registry.TEMPLATES,*engine.TRANSITIONS):
            ref='shotcraft-'+registry.TEMPLATES.get(mode,mode)
            self.assertIn(ref,obj.index)
            item,path=registry.fx_guard.resolve({'effect_id':ref},Path.cwd())
            self.assertEqual(sha(path),item['sha256'])
            with self.assertRaises(ValueError):
                registry.fx_guard.check([{'effect_id':ref}],Path.cwd(),'wide',{item['sha256']})
            with self.assertRaises(ValueError):
                registry.fx_guard.resolve({'effect_id':ref,'file':'冒名.mp4'},Path.cwd())
        with self.assertRaises(ValueError):
            obj.template('unregistered',{'number':1,'start':0,'stop':30},30,30)
        self.assertEqual(len(registry.typography('海浪 12.5%')),2)
        with self.assertRaises(ValueError):
            registry.typography('海底','not-a-font')

    def test_protected_regions(self):
        clip=dict(tracking=dict(path=[[0,.4,.8],[.4,.5,.8]]))
        self.assertLess(engine.region(clip,[])[1],.6)
        with self.assertRaisesRegex(ValueError,'保护区'):
            engine.region(clip,[[0,0,1,1]])

    def test_offline_credentials(self):
        self.assertTrue(all(Path(p).is_file() for p in engine.dependencies()))
        self.assertTrue(any(str(p).endswith('cinetic/stage.py') for p in engine.dependencies()))
        self.assertTrue(any(str(p).endswith('cinetic/LICENSE.txt') for p in engine.dependencies()))
        with self.assertRaisesRegex(ValueError,'原声锁'):
            with patch.object(engine,'read',return_value=dict(script='altered')),patch.object(engine,'sha',return_value='locked'):
                engine._asset_inputs({},[])

class AutomaticSound(unittest.TestCase):
    def test_preflight_registered_attack(self):
        # Reproduce ambiguous low-frequency contacts at 60 fps on the real local index.
        pool=registry.Sources.__new__(registry.Sources)
        pool.audio=registry.ll_sound.load(registry.ll_sound.ROOT)
        pool.candidates=[];pool.used=set();pool.seen=set()
        shot=dict(start=0,action='海上近景',clip={'tracking':{'path':[[0,.45,.6],[1,.48,.6]]}})
        cue=pool.sound('海上近景','letterspace',[],16/60,shot,60)
        marks=pool.candidates[0]['attacks']
        print('音效备选实测',marks)
        self.assertTrue(any(m['id']=='boom-drop-soft' and m['evidence']=='weak' for m in marks))
        self.assertEqual(marks[-1]['id'],cue['id'])
        self.assertEqual(marks[-1]['evidence'],'match')
        self.assertIn(cue['sha256'],pool.used)
        self.assertEqual(sha(cue['file']),cue['sha256'])
