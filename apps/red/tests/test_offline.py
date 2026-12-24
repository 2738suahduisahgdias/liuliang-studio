import contextlib, io, sys, tempfile, time, unittest
from unittest.mock import patch
from pathlib import Path
import xhs

class OfflineTest(unittest.TestCase):
    def test_queue(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(xhs,'DATA',Path(tmp)), patch.object(xhs,'ensure'):
            def run(*args):
                with patch.object(sys,'argv',['xhs.py','search','示例',*args]),contextlib.redirect_stderr(io.StringIO()),contextlib.redirect_stdout(io.StringIO()):
                    xhs.main()
            with self.assertRaises(SystemExit): run()
            with xhs.db() as c:
                xhs.put(c,'token','fixture')
            with self.assertRaises(SystemExit): run()
            with xhs.db() as c:
                self.assertEqual(c.execute('select count(*) from tasks').fetchone()[0],0)
            run('--queue-offline')
            with xhs.db() as c:
                xhs.put(c,'seen',time.time())
            run()
            with xhs.db() as c:
                self.assertEqual(c.execute('select count(*) from tasks').fetchone()[0],2)
