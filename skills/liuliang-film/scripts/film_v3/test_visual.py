"""Pixel-level tests only. No movie, soundtrack or production receipt is written."""
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase, main
from unittest.mock import patch
import numpy as np
import visual


FONT = "/System/Library/Fonts/Hiragino Sans GB.ttc"
from film_paths import LIBRARY as SOURCE_LIBRARY
LIBRARY = SOURCE_LIBRARY / 'video-shotcraft'


def design(mode="caption", **opts):
    values = {"text":"第12秒","font":FONT,"in":1,"read":13,"until":26,"out":30,
              "region":[.08,.68,.84,.21],"protected":[[0,0,.25,.25]],"mode":mode}
    if mode in visual.TEMPLATES:
        ref = visual.TEMPLATES[mode]
        values.update(fx="shotcraft-"+ref,asset=str(LIBRARY/ref/"preview.mp4"))
    return dict(values,**opts)


class Frames(TestCase):
    def setUp(self):
        self.pixels = np.random.default_rng(41).integers(0,226,(360,640,3),dtype="uint8")

    def test_real_templates_substituted_copy(self):
        signatures = set()
        for mode in visual.TEMPLATES:
            with self.subTest(mode=mode):
                title = visual.Titles(design(mode),(640,360),30)
                self.assertGreater(len(title.pulse),3)
                self.assertEqual(title.pulse[-1],1)
                self.assertEqual("".join(s[0] for s in title.events["slots"]),"12")
                self.assertTrue(np.array_equal(title.apply(self.pixels,0),self.pixels))
                self.assertTrue(np.array_equal(title.apply(self.pixels,29),self.pixels))
                f = title.apply(self.pixels,13)
                self.assertFalse(np.array_equal(f,self.pixels))
                self.assertTrue(np.array_equal(f,title.apply(self.pixels,25)))
                sums = []
                for i in range(2,13):
                    image = title.apply(self.pixels,i)
                    self.assertTrue(np.array_equal(image[:180],self.pixels[:180]))
                    sums.append(int(image.sum()))
                signatures.add(tuple(sums))
        self.assertEqual(len(signatures),10)

    def test_transition_motion_real_reference(self):
        size = (640,360)
        previous = dict(sourceOut=1,file="previous",sha="A")
        clip = dict(sourceIn=0,sourceOut=1,file="next",sha="B",tracking={"path":[[0,.32,.57]]})
        incoming = 255-self.pixels
        outputs = set()
        for key in sorted(visual.TRANSITIONS):
            asset = LIBRARY/key.removeprefix("shotcraft-")/"preview.mp4"
            tr = dict(fx=key,asset=str(asset),frames=9,previous=previous)
            shot = dict(transition=tr,start=30,stop=60,clip=clip,design=design(text=""))
            with self.subTest(fx=key):
                visual._check_transition(dict(shots=[{"clip":previous},shot]),1,shot)
                with self.assertRaisesRegex(ValueError,"相邻"):
                    visual._check_transition({"shots":[shot]},0,shot)
                join = visual.Transition(shot,size,30)
                self.assertEqual(join.info["handle"],[1,1.3])
                self.assertTrue(np.array_equal(join.apply(self.pixels,incoming,0),self.pixels))
                self.assertTrue(np.array_equal(join.apply(self.pixels,incoming,8),incoming))
                mids = join.apply(self.pixels,incoming,4)
                self.assertFalse(np.array_equal(mids,incoming))
                outputs.add(int(mids.sum()))
                def decode(file,start,n,size,fps):
                    if file=="previous":
                        self.assertEqual((start,n,fps),(1,9,30))
                        return (np.roll(self.pixels,i,axis=1) for i in range(n))
                    return (np.roll(incoming,i,axis=1) for i in range(n))
                with patch.object(visual,"_decode",side_effect=decode):
                    result = list(visual._frames(shot,size,{},30))
                    self.assertEqual(len(result),30)
                    self.assertTrue(np.array_equal(result[8],np.roll(incoming,8,axis=1)))
                    self.assertTrue(np.array_equal(result[0],self.pixels))
                with patch.object(visual,"_decode",side_effect=lambda file,*a: decode(file,*a) if file=="next" else (p for p in [])):
                    with self.assertRaisesRegex(ValueError,"余量不足"):
                        list(visual._frames(shot,size,{},30))
        self.assertEqual(len(outputs),9)

    def test_motion_proof_and_phone(self):
        fonts = [{"file":FONT,"font":"Hiragino Sans GB"}]
        shot = dict(start=0,stop=30,design=design("blur",fontTests=fonts),
                    clip=dict(sourceIn=0,sourceOut=1,file="unused"))
        with TemporaryDirectory() as tmp, patch.object(visual,"PROOF",Path(tmp)), \
             patch.object(visual,"_dimensions",return_value=(640,360)), \
             patch.object(visual,"_decode",return_value=(np.roll(self.pixels,i,axis=0) for i in range(30))):
            report = visual.proof({"shots":[shot],"fps":30})
            self.assertTrue(Path(report["sheet"]).stat().st_size>1024)
            self.assertTrue(Path(report["fontSheet"]).stat().st_size>1024)
            checks = report["shots"][0]["lettering"]["phoneContrast"]
            self.assertEqual([v["relativeFrame"] for v in checks],[13,19,25])
            self.assertTrue(all(v["medianLumaChange"]>0 for v in checks))

    def test_broken_registration(self):
        for d in [design("mask",fx=""),design("grain",asset=design("mask")["asset"]),
                  design("digits",text="没有数值"),design("blur",read=2)]:
            with self.assertRaises(ValueError):
                visual.Titles(d,(640,360),30)

    def test_text_bounds_and_collision(self):
        for d in [design(protected=[[.45,.68,.1,.21]]),design(region=[.5,.5,.6,.1]),
                  design(text="非常长的标题"*40),design(until=31)]:
            with self.assertRaises(ValueError):
                visual.Titles(d,(640,360),30)
        two = visual.Titles(design(text="保留原有文字"*11),(640,360),30)
        self.assertEqual(len(two.runs),2)

    def test_clipping_and_duplicate_frames(self):
        s = dict(start=0,stop=30,design=design(),clip=dict(sourceIn=0,sourceOut=1,file="unused"))
        with patch.object(visual,"_decode",return_value=(self.pixels for _ in range(30))):
            with self.assertRaisesRegex(ValueError,"相同底图"):
                list(visual._frames(s,(640,360),{}))
        with self.assertRaisesRegex(ValueError,"区间"):
            list(visual._frames(s,(640,360),{},60))
        with patch.object(visual,"_decode",return_value=(np.roll(self.pixels,i,axis=0) for i in range(30))):
            s["clip"]["sourceOut"] = .5
            info = {}
            self.assertEqual(len(list(visual._frames(s,(640,360),info,60))),30)
            self.assertEqual(info["maxIdenticalSteps"],0)


if __name__=="__main__":
    main()
