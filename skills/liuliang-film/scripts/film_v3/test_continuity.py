"""Read-only tests. No movie creation. Optionally set LL_FILM_RAW to a real recording."""
import json
import os
import unittest
from unittest.mock import patch
from pathlib import Path

import cv2
import numpy as np

from film_v3 import continuity as ct


def track(kind='object', seed=0):
    rng = np.random.default_rng(seed)
    bg = rng.integers(20, 140, (108, 192), np.uint8)
    cv2.rectangle(bg, (10+seed*34, 3), (44+seed*34, 91), 160, -1)
    frames = []
    for i in range(12):
        b = bg.copy()
        if kind == 'pan':
            b = np.roll(b, i*2, 1)
        elif kind == 'zoom':
            b = cv2.warpAffine(b, cv2.getRotationMatrix2D((96,54), 0, 1+.01*i), (192,108))
        elif kind == 'object':
            cv2.circle(b, (42+i*6, 48), 14, 255, -1)
        frames.append(b)
    return ct._measure(frames, np.arange(12)/8)


def record(i):
    obs = dict(origin=0, until=5, visual=['出现结果', '行人走动', '局部特写'][i], heard='',
               judgement='IN=0.2 PEAK=0.5 OUT=2.0 FIT=82')
    return dict(role='video', file=str(i), sha=str(i), audio=True, start=0., end=5., video={'width':1920},
                mode='test', motion=[.5], primaryMotion=.5, observations=[obs], accents=[])


class TestContinuity(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tracks = [track(seed=i) for i in range(3)]
        cls.rows = [record(i) for i in range(3)]

    def plan(self, cfg, continuous=False, rows=None):
        records = rows or self.rows[:1 if continuous else 3]
        with patch.object(ct, '_sample', side_effect=lambda f,*_: self.tracks[int(f)]):
            seq = ct.select(cfg, records, ['画面', '下一步'], [0, 30, 60], continuous, None)
        json.dumps(seq, allow_nan=False)
        ct.check([dict(clip=c) for c in seq])
        return seq

    def test_filter_actual_pixels(self):
        for kind in ['still', 'pan', 'zoom']:
            with self.subTest(kind=kind), self.assertRaisesRegex(ValueError, '静止|独立运动'):
                ct.check([dict(clip=dict(tracking=track(kind)))])
        self.assertFalse(ct._risk(self.tracks[0]))
        self.assertGreater(self.tracks[0]['exit'][0], self.tracks[0]['entry'][0])
        self.assertTrue(all(0<=x<=1 and 0<=y<=1 for t,x,y in self.tracks[0]['path']))

    def test_distinct_ranked_openings_and_choice(self):
        for kind in ['result', 'action', 'detail']:
            a,b = self.plan({'opening':kind})
            rows = a['openings']
            self.assertEqual(len(set((r['file'], r['sourceIn']) for r in rows)), 3)
            self.assertEqual(a['opening'], kind)
            self.assertGreaterEqual(rows[0]['score'], rows[-1]['score'])
            self.assertNotEqual(a['sha'], b['sha'])
            self.assertIn('max_velocity_change', b['join'])
            self.assertIn('max_px', b['join'])
        with self.assertRaisesRegex(ValueError, '缺少可核实'):
            self.plan({'opening':'detail'}, rows=self.rows[:2])

    def test_continuous_and_duplicate(self):
        a,b = self.plan({'fps':60}, continuous=True)
        self.assertEqual([a['sourceIn'], a['sourceOut'], b['sourceIn'], b['sourceOut']], [0,.5,.5,1])
        b['sourceIn'] += .1
        with self.assertRaisesRegex(ValueError, '时码'):
            ct.check([dict(clip=a), dict(clip=b)])
        a,b = self.plan({'jumpCuts':[2]})
        self.assertEqual(b['join']['mode'], 'jump')
        self.assertEqual(b['join']['penalty'], 0)
        b['tracking'] = a['tracking']
        with self.assertRaisesRegex(ValueError, '构图'):
            ct.check([dict(clip=a), dict(clip=b)])

    def test_joint_search_reserves_only_long_source(self):
        rows = [record(0), dict(record(1), end=1.1)]
        with patch.object(ct, '_sample', side_effect=lambda f,*_:self.tracks[int(f)]):
            seq = ct.select({}, rows, ['出现结果', '下一步'], [0,30,90], False, None)
        self.assertEqual([c['file'] for c in seq], ['1','0'])

    def test_manual_notes_distinct_from_video_read(self):
        rows = [dict(record(i), observations=[], mode='local') for i in range(3)]
        cfg = {'sourceNotes':['近景特写', '下一步', '画面出现结果'], 'opening':'结果'}
        a,b = self.plan(cfg, rows=rows)
        self.assertEqual([a['file'], b['file']], ['2', '1'])
        self.assertEqual(a['observations'], [])
        self.assertEqual(a['noteOrigin'], '人工提供')
        self.assertGreater(a['noteScore'], 0)
        self.assertEqual(a['mode'], 'local')
        self.assertTrue(any('人工提供' in r['reason'] for r in a['openings']))
        self.assertTrue(all('sourceNote' not in r for r in rows))
        with self.assertRaisesRegex(ValueError, 'sourceNotes'):
            self.plan({'sourceNotes':['特写']}, rows=rows)
        with self.assertRaisesRegex(ValueError, '缺少可核实'):
            self.plan(dict(cfg, sourceNotes=['无结果', '', '']), rows=rows)

    def test_pin_and_scoped_notes(self):
        cfg=dict(sourceNotes=['0-1秒 起跳，2-4秒 落地','',''],shotDesigns=[dict(take=dict(video=1,start=2.2)),{}])
        a,b=self.plan(cfg)
        self.assertEqual((a['file'],a['sourceIn'],a['sourceOut']),('0',2.2,3.2))
        self.assertTrue(a['pinned'])
        self.assertEqual(a['actionNote'],'落地')
        self.assertNotEqual(a['sha'],b['sha'])
        for t in [dict(video=0,start=0),dict(video=1,start=-.1),dict(video=1,start=4.5),dict(video=1,start=float('nan'))]:
            with self.assertRaises(ValueError):self.plan(dict(cfg,shotDesigns=[dict(take=t),{}]))
        with self.assertRaisesRegex(ValueError,'连续同期'):
            self.plan(dict(shotDesigns=cfg['shotDesigns']),continuous=True)
        with self.assertRaisesRegex(ValueError,'不重复'):
            self.plan(dict(cfg,shotDesigns=cfg['shotDesigns'][:1]*2))

    def test_real_source_without_export(self):
        if not os.environ.get('LL_FILM_RAW'):
            self.skipTest('可用 LL_FILM_RAW 指定实拍动态原片')
        path = Path(os.environ['LL_FILM_RAW']).resolve(strict=True)
        t = ct._sample(str(path), 0, 1.5)
        self.assertFalse(ct._risk(t))
        self.assertGreaterEqual(len(t['path']), 8)


if __name__ == '__main__':
    unittest.main()
