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
  r._clear_provider_cache()
  with mock.patch.dict(os.environ,{'LL_AV_PROVIDER':'kimi'},clear=False):
   self.assertEqual(r._detect_provider(),'kimi')
   self.assertEqual(r.provider_tier(),'vision')
  with mock.patch.dict(os.environ,{'LL_AV_PROVIDER':'qwen-omni-api'},clear=False):
   self.assertEqual(r.provider_tier(),'av')
  with mock.patch.dict(os.environ,{'LL_AV_PROVIDER':'unknown-xyz'},clear=False):
   with self.assertRaises(ValueError):r._detect_provider()
  with mock.patch.dict(os.environ,{'LL_AV_PROVIDER':'','GEMINI_API_KEY':'','GOOGLE_API_KEY':'','DASHSCOPE_API_KEY':'','OPENAI_API_KEY':'','ARK_API_KEY':'','MOONSHOT_API_KEY':''},clear=False):
   with mock.patch.object(r,'_find_cli',side_effect=lambda name: '/usr/bin/gemini' if name=='gemini' else None):
    self.assertEqual(r._detect_provider(),'gemini')
   with mock.patch.object(r,'_find_cli',return_value=None):
    with mock.patch.dict(os.environ,{'GEMINI_API_KEY':'test-key'},clear=False):
     self.assertEqual(r._detect_provider(),'gemini-api')
    with mock.patch.dict(os.environ,{'DASHSCOPE_API_KEY':'ds-key'},clear=False):
     self.assertEqual(r._detect_provider(),'qwen-omni-api')
  parsed=r._validate_report_json('```json\n{"visual":"画面正常","heard":"人声清晰","judgement":"通过","issues":[]}\n```',5.0,5.0)
  self.assertEqual(parsed['issues'],[])

 def test_unlogged_cli_fallback(self):
  import os, tempfile
  from unittest import mock
  from ll_av_gate import reader as r
  r._clear_provider_cache()
  with tempfile.TemporaryDirectory() as td:
   fake_codex = Path(td)/'codex'
   fake_codex.write_text('#!/bin/sh\nexit 1\n')
   fake_codex.chmod(0o755)
   with mock.patch.dict(os.environ,{'LL_AV_PROVIDER':'','GEMINI_API_KEY':'g-key','GOOGLE_API_KEY':'','DASHSCOPE_API_KEY':'','OPENAI_API_KEY':''},clear=False):
    with mock.patch.object(r,'_find_cli',side_effect=lambda name: fake_codex if name=='codex' else None):
     # codex binary exists on disk, but login status exits 1 -> must automatically fall back to gemini-api
     self.assertFalse(r._is_provider_ready('codex'))
     self.assertEqual(r._detect_provider(),'gemini-api')

 def test_handoff_two_phase_and_honest_capability_grading(self):
  import json, os, subprocess, tempfile
  from unittest import mock
  import ll_av_gate as av
  av.reader._clear_provider_cache()
  with tempfile.TemporaryDirectory() as td:
   td = Path(td)
   src = td/'raw.mp4'
   fin = td/'final.mp4'
   stem = td/'voice.wav'
   subprocess.run(['ffmpeg','-v','error','-y','-f','lavfi','-i','testsrc=size=1920x1080:rate=30:duration=2',
                   '-f','lavfi','-i','sine=frequency=440:duration=2','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac',str(src)],check=True)
   subprocess.run(['ffmpeg','-v','error','-y','-f','lavfi','-i','testsrc2=size=1920x1080:rate=30:duration=2',
                   '-f','lavfi','-i','sine=frequency=440:duration=2','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac',str(fin)],check=True)
   subprocess.run(['ffmpeg','-v','error','-y','-i',str(src),'-vn','-ac','2','-ar','48000','-c:a','pcm_s16le',str(stem)],check=True)

   # 1) L3 text-only model: must stop at draft_technical_only and NEVER approve
   out_text = td/'out_text'
   with mock.patch.dict(os.environ,{'LL_AV_PROVIDER':'text-only'},clear=False):
    with self.assertRaises(av.reader.TechnicalDraftOnlyError):
     av.run(src,out_text,stage='source',consent=True,human_audio_verified=True)
    self.assertFalse(av.verified(src,out_text,'source'))
    self.assertEqual(json.loads((out_text/'视频理解.json').read_text())['status'],'draft_technical_only')

   # 2) Two-phase --handoff on source video (Pass 1 slices persistent package, Pass 2 validates subagent response)
   out_src = td/'out_src'
   with self.assertRaises(av.reader.HandoffPendingError):
    av.run(src,out_src,stage='source',consent=True,handoff=True)
   self.assertFalse(av.verified(src,out_src,'source'))
   manifest = json.loads((out_src/'handoff/manifest.json').read_text())
   self.assertEqual(manifest['pending_count'],1)
   win = manifest['windows'][0]
   self.assertTrue(Path(win['clip_file']).is_file())
   self.assertTrue(Path(win['frames_dir']).is_dir())
   Path(win['response_file']).write_text(json.dumps({
    'visual':'0至2秒测试彩条连续运动无遮挡',
    'heard':'0至2秒440Hz连续正弦音无杂音',
    'judgement':'测试信号声画连续可用',
    'issues':[],
    'audio_heard':True,
   },ensure_ascii=False),encoding='utf-8')
   av.run(src,out_src,stage='source',consent=True,handoff=True)
   self.assertTrue(av.verified(src,out_src,'source'))

   # 3) L2 vision-only grading on final deliverable: must NEVER fake audio=True, must pause at pending_human_audio, then pass with human_audio_verified=True
   proj = {
    'genre':'产品短片','goal':'验证诚实分级门禁','script':'两秒测试画面与正弦基准音',
    'sources':[{'path':str(src),'start':0,'seconds':2.0,'at':0,'intent':'主镜头'}],
    'tracks':{'voice':str(stem)},
    'cuts':[],'regions':[[0,0,1,1]],
   }
   seven = {k:{'结论':'通过','证据':'0.0-2.0秒画面清晰稳定（原声转人工复听）'} for k in '人声 创意 画面 节奏 产品表达 素材利用 技术质量'.split()}
   out_l2 = td/'out_l2'
   with mock.patch.dict(os.environ,{'LL_AV_AGENT_TIER':'vision'},clear=False):
    # Pass 1 of handoff in vision tier: slices blind + source0 + region0 (no fake stem job!)
    with self.assertRaises(av.reader.HandoffPendingError):
     av.run(fin,out_l2,stage='final',consent=True,project=proj,handoff=True)
    m1 = json.loads((out_l2/'handoff/manifest.json').read_text())
    self.assertFalse(any(w['mode']=='stem' for w in m1['windows']))
    for w in m1['windows']:
     Path(w['response_file']).write_text(json.dumps({
      'visual':'0至2秒测试图案运动正常',
      'heard':'本通道仅核验画面，原声由本地声学引擎与人工复听独立签收',
      'judgement':'画面连续无异常',
      'issues':[],
      'audio_heard':False,
     },ensure_ascii=False),encoding='utf-8')
    # Pass 2 slices guided window
    with self.assertRaises(av.reader.HandoffPendingError):
     av.run(fin,out_l2,stage='final',consent=True,project=proj,handoff=True)
    m2 = json.loads((out_l2/'handoff/manifest.json').read_text())
    for w in m2['windows']:
     if w['status']!='completed':
      Path(w['response_file']).write_text(json.dumps({
       'visual':'0至2秒成片画面连续清晰',
       'heard':'本通道仅核验画面，原声由本地声学引擎与人工复听独立签收',
       'judgement':'0至2秒画面与目标一致',
       'issues':[],
       '七项':seven,
       'audio_heard':False,
      },ensure_ascii=False),encoding='utf-8')
    # Pass 3 without human_audio_verified MUST hold at PendingHumanAudioError and keep approved=False
    with self.assertRaises(av.reader.PendingHumanAudioError):
     av.run(fin,out_l2,stage='final',consent=True,project=proj,handoff=True,human_audio_verified=False)
    self.assertFalse(av.verified(fin,out_l2,'final'))
    rep_pending = json.loads((out_l2/'视频理解.json').read_text())
    self.assertEqual(rep_pending['status'],'pending_human_audio')
    self.assertFalse(rep_pending['audioVerified'])
    detail_pending = av._detail(out_l2,rep_pending)
    self.assertTrue(all(q['audio'] is False for win_item in detail_pending['analysis'] for q in win_item['receipts']))
    # Pass 4 WITH human_audio_verified=True signs off cleanly while keeping receipt audio=False truthful
    av.run(fin,out_l2,stage='final',consent=True,project=proj,handoff=True,human_audio_verified=True)
    self.assertTrue(av.verified(fin,out_l2,'final'))
    rep_done = json.loads((out_l2/'视频理解.json').read_text())
    self.assertEqual(rep_done['audioVerification'],'human_signed')
    self.assertFalse(rep_done['audioVerified'])

 def test_workbench_local_agent_and_wechat_inbox(self):
  import json, os, subprocess, tempfile
  from unittest import mock
  edit_dir = Path(__file__).resolve().parents[1]/'apps/edit'
  if str(edit_dir) not in sys.path:
   sys.path.insert(0,str(edit_dir))
  import local_agent
  with tempfile.TemporaryDirectory() as td:
   with mock.patch.object(local_agent,'invoke_readonly_json',return_value=({'decision':'proceed','summary':'帧数与音轨校验一致'},{'provider':'gemini-api','model':'gemini-2.5-flash','tokens':42})):
    for role in ('liuliang-koubo-edit','liuliang-film','liuliang-review'):
     res = local_agent.advise(role,{'frames':300,'fps':30,'passed':True},td)
     self.assertTrue(res['ok'],res)
     self.assertEqual(res['provider'],'gemini-api')
   # WeChat topic inbox zero-config local SQLite test
   db_path = Path(td)/'inbox.sqlite3'
   bridge = Path(__file__).resolve().parents[1]/'skills/wechat-topic-inbox/scripts/wechat_inbox_bridge.py'
   env = {k:v for k,v in os.environ.items() if not k.startswith('CONTENT_AGENT_')}
   env['TOPIC_INBOX_DB'] = str(db_path)
   out = subprocess.check_output([sys.executable,str(bridge),json.dumps({'msgid':'m-1001','message_type':'text','text':'测试选题'})],env=env,text=True)
   self.assertEqual(json.loads(out)['status'],'saved')
   out_dup = subprocess.check_output([sys.executable,str(bridge),json.dumps({'msgid':'m-1001','message_type':'text','text':'测试选题'})],env=env,text=True)
   self.assertEqual(json.loads(out_dup)['status'],'duplicate')


if __name__=='__main__':unittest.main()
