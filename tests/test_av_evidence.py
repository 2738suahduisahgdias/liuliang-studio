"""Offline regression tests. Records here are fixtures, never authorization to release media."""
from pathlib import Path
import sys
import unittest
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'skills/liuliang-video-direction/scripts'))
from check_direction import check,example
from ll_av_gate import cover

def mock():
 d=example()
 d.update(定位='模拟',创意='模拟',运镜与组合='模拟',整版复看=True,完整解码=True,去字静音检查='模拟检查',整体创意合格=True,未覆盖=[])
 d['人声'].update(保留停顿呼吸=True,原速独听='模拟')
 d['音乐'].update(独听='模拟',拍点=[1,3])
 d['动作和转场'][0].update(时间=1,动作='模拟',对应拍点=1)
 d['分镜'][0].update(文案或意图='模拟',主体动作和结果='模拟',原件实看='模拟',各区域原件ID=['a','b'],各区域指纹=['a1','b2'],各区独立播放=True)
 d['联合视听'][0].update(方法='模拟',所见='模拟',所听或无声核实='模拟',对应判断='模拟',已实看=True,已实听=True,通过=True)
 for x in d['验收'].values():x.update(结论='通过',证据='模拟')
 d.update({k:'回归测试' for k in '定稿 目标观众 核心卖点 情绪 黄金三秒 视觉风格 选材依据 技术方案'.split()})
 d['人声'].update(前两句='回归测试',速度=1)
 d['音乐'].update(曲名版本='模拟曲目',使用区间='零到十秒',情绪变化='模拟变化')
 rows=[[dict(id=k,sha256=k*64,group='测试') for k in 'ab']]
 d['分镜'][0].update(原文=d['定稿'],运镜='推进',来源='测试',分排=rows,各区域指纹=[x['sha256'] for x in rows[0]])
 return d

class Regressions(unittest.TestCase):
 def test_effects_require_hearing(self):
  d=mock()
  d.update(人声=None,音乐=None,环境声='风声',音效='拟声')
  d['联合视听'][0]['已实听']=False
  with self.assertRaises(ValueError):check(d,'review')
  d['明确无声']=True
  with self.assertRaises(ValueError):check(d,'review')
  d['明确无声']=False
  d['联合视听'][0]['已实听']=True
  check(d,'review')
 def test_gaps(self):
  d=mock()
  w=d['联合视听'][0]
  d['联合视听']=[dict(w,止=1.2),dict(w,起=9.8)]
  with self.assertRaises(ValueError):check(d,'review')
  with self.assertRaises(ValueError):cover([(0,1.2),(9.8,10)],0,10)
  d['联合视听']=[dict(w,止=6),dict(w,起=5)]
  check(d,'review')
  cover([(5,10),(0,6)],0,10)
class ReviewEvidence(unittest.TestCase):
 def test_blind_has_no_brief(self):
  from ll_av_gate import reader as r
  from ll_av_six import focus
  with focus(r,'blind',''):
   p=r._prompt('clip.mp4',5.,True,[],True)
   self.assertNotIn('制作目标',p)
   self.assertIn('独立盲审',p)
  with focus(r,'stem','sfx'):
   p=r._prompt('clip.mp4',5.,True,[],True)
   self.assertIn('modalities=["audio"]',p)
   self.assertNotIn('"frames"',p)
 def test_overlapping_windows(self):
  from ll_av_gate import reader
  intervals=list(reader._ranges(0,22.866667,[i/3 for i in range(1,52)]))
  self.assertGreater(len(intervals),1)
  cover([(a,b) for a,b,_ in intervals],0,22.866667)
  self.assertTrue(all(len(points)<=6 for a,b,points in intervals))
 def test_cut_grid(self):
  from ll_av_gate import reader
  for fps in [24,25,30,30000/1001,60]:
   windows=list(reader._ranges(0,686/30,[1.67,3.33,3.45,4.11,4.72,5.4,6.03,7.3],fps))
   cover([(a,b) for a,b,_ in windows],0,686/30)
   for a,b,_ in windows[1:]:self.assertAlmostEqual(a*fps,round(a*fps))
 def test_no_implicit_consent(self):
  import tempfile
  from ll_av_gate import run,verified
  with tempfile.TemporaryDirectory() as d:
   with self.assertRaisesRegex(ValueError,'未授权'):run('missing.mp4',d,'final')
   self.assertFalse(verified('missing.mp4',d))
 def test_protect_dialogue(self):
  from ll_av_gate import six
  c={'safeTailEnd':3.3,'duration':4.6,'events':[2.8],'cuts':[],'sources':[],'tracks':{'music':{}}}
  issues=[dict(kind='rhythm',start=3.7,end=4.6,reason='片尾静止')]
  self.assertEqual(six.shorten(c,issues),3.3)
  self.assertIsNone(six.shorten(dict(c,tracks={'voice':{}}),issues))
  self.assertIsNone(six.shorten(dict(c,cuts=[3.2]),issues))
 def test_stem_and_event_required(self):
  from ll_av_gate import six
  c={'duration':4,'events':[1.0],'cuts':[],'tracks':{'music':{}}}
  edits=[dict(start=.89,end=1.0,to=.7)]
  with self.assertRaisesRegex(ValueError,'独立|拟音'):six.align_cues(None,c,edits,'test.mp4')
  c['tracks']={'sfx':{'start':0}}
  with self.assertRaisesRegex(ValueError,'动作'):six.align_cues(None,c,edits,'test.mp4')
 def test_real_receipts_required(self):
  import ll_av_gate as av
  from ll_av_gate import six
  with self.assertRaises(ValueError):six.evidence(av,dict(analysis=[],windows=0,status='passed'),'blind')
  with self.assertRaises(ValueError):six.audit_record(av,None,None,None,{},dict(schema='old'))
  with self.assertRaises(ValueError):six.prepare(av,None,None,None,False)
 def test_provider_routing_and_json_validation(self):
  import os
  from unittest import mock
  from ll_av_gate import reader as r
  with mock.patch.dict(os.environ,{'LL_AV_PROVIDER':'kimi'},clear=False):
   self.assertEqual(r._detect_provider(),'kimi')
  with mock.patch.dict(os.environ,{'LL_AV_PROVIDER':'unknown-xyz'},clear=False):
   with self.assertRaises(ValueError):r._detect_provider()
  with mock.patch.dict(os.environ,{'LL_AV_PROVIDER':''},clear=False):
   with mock.patch.object(r,'_find_cli',side_effect=lambda name: '/usr/bin/gemini' if name=='gemini' else None):
    self.assertEqual(r._detect_provider(),'gemini')
   with mock.patch.object(r,'_find_cli',return_value=None):
    with mock.patch.dict(os.environ,{'GEMINI_API_KEY':'test-key'},clear=False):
     self.assertEqual(r._detect_provider(),'gemini-api')
  parsed=r._validate_report_json('```json\n{"visual":"画面正常","heard":"人声清晰","judgement":"通过","issues":[]}\n```',5.0,5.0)
  self.assertEqual(parsed['issues'],[])


if __name__=='__main__':unittest.main()
