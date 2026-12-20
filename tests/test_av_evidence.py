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
if __name__=='__main__':unittest.main()
