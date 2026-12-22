"""Geometry, motion and material checks. Numerical operations in memory only."""
import unittest
import numpy as np
from cinetic import motion,stage,fx_preview

class Geometry(unittest.TestCase):
    def test_match_and_spacing(self):
        p=stage.Pose.match((0,0),(10,0),(7,5),(7,25))
        np.testing.assert_allclose(p.point((5,0)),(7,15))
        self.assertEqual(stage.Pose.fit([(0,0),(0,1),(1,1)],[(2,3),(2,4),(3,4)]).point((0,0)),(2,3))
        a=stage.Pose().corners((1,2,11,12))
        b=stage.Pose().corners((13,2,17,12))
        self.assertAlmostEqual(motion.quad_gap(a,b),2.)
        self.assertLess(motion.quad_gap(a,a),0.)
        u,v=stage.row_offsets([(2,7),(4,10)],2,limits=(0,20),center=10)
        self.assertAlmostEqual(4+v-7-u,2.)
    def test_mark_bounds_and_cut_exposure(self):
        self.assertEqual(motion.center_mark([(10,10,20,30),(22,10,40,25)],frame=(100,80)),(25,20))
        with self.assertRaises(ValueError):motion.center_mark([(0,0,100,80)],frame=(100,80))
        n=stage.sample_count(lambda t:[(t*2400,0)],1,fps=60)
        self.assertGreater(n,1)
        self.assertGreaterEqual(min(stage.shutter_times(60,60,n,cut=True)),1.)
    def test_contact_trace(self):
        pen=motion.imprint([[(0,2,6,1.5),(1,24,6,1.5)]],(32,12))
        before=pen.at(.2)[0]
        after=pen.at(.9)[0]
        self.assertGreater(after.sum(),before.sum())
        self.assertEqual(before[6,20],0)
        self.assertGreater(after[6,20],0)
    def test_eight_effects_seek(self):
        f=fx_preview.plates(320)
        self.assertEqual(len(fx_preview.CASES),8)
        for name in fx_preview.CASES:
            with self.subTest(name=name):
                mid=f(name,42)
                self.assertEqual(mid.shape,(180,320,3))
                self.assertFalse(np.array_equal(mid,f(name,15)))
                self.assertFalse(np.array_equal(mid,f(name,75)))
                np.testing.assert_array_equal(mid,f(name,42))
