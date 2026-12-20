"""Offline HTTP tests for the editor's review gate. No account use or uploads outside loopback."""
from pathlib import Path
from http.client import HTTPConnection
import json
import sys
import tempfile
import threading
import unittest
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import server

class GateTest(unittest.TestCase):
    def setUp(self):
        self.http=server.ThreadingHTTPServer(('127.0.0.1',0),server.Api)
        self.port=self.http.server_port
        self.origin='http://127.0.0.1:'+str(self.port)
        self.settings=patch.multiple(server,HOST='127.0.0.1:'+str(self.port),ORIGIN=self.origin)
        self.settings.start()
        threading.Thread(target=self.http.serve_forever,daemon=True,args=(.01,)).start()
        self.token='open'
        self.token=self.call('session')[1]['token']

    def tearDown(self):
        self.http.shutdown();self.http.server_close()
        self.settings.stop()

    def call(self,name,data=b'{}',raw=False,consent=False):
        c=HTTPConnection('127.0.0.1',self.port,timeout=8)
        headers={'Origin':self.origin,'Content-Type':'application/octet-stream' if raw else 'application/json','X-LL-Session':self.token}
        if consent:headers['X-LL-AV-Consent']='upload-six-v2' if consent is True else consent
        try:
            c.request('POST','/api/'+name,data,headers)
            response=c.getresponse()
            return response.status,json.loads(response.read())
        finally:c.close()

    def test_no_consent(self):
        with patch.object(server.av,'run') as review:
            for route in ('start','resume'):
                for body in (b'{}',b'{"avConsent":1}',b'{"avConsent":"true","passed":true}'):
                    status,r=self.call(route,body)
                    self.assertEqual(status,400)
                    self.assertIn('授权',r['error'])
            self.assertEqual(self.call('av-file',b'bad',True)[0],403)
            review.assert_not_called()

    def test_older_forms_must_refresh(self):
        with patch.object(server.av,'run') as review:
            for route in ('start','resume'):
                for legacy in [False,'1']:
                    status,r=self.call(route,b'{"avConsent":true}',consent=legacy)
                    self.assertEqual(status,400)
                    self.assertIn('授权',r['error'])
            self.assertEqual(self.call('av-file',b'bad',True,'1')[0],403)
            review.assert_not_called()

    def test_reject_missing_evidence(self):
        with patch.object(server.av,'run',return_value={'status':'passed'}):
            self.assertEqual(self.call('av-file',b'bad',True,True)[0],422)
        with patch.object(server.av.reader,'inspect_video') as review:
            self.assertEqual(self.call('av-file',b'bad',True,True)[0],422)
            review.assert_not_called()

    def test_historical_done_without_evidence(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(server,'RUNS',Path(tmp)):
            key=server.key();folder=Path(tmp)/key;folder.mkdir()
            server.save(folder/'任务.json',dict(id=key,state='done',review=True))
            info=server.details(key)
            self.assertEqual(info['state'],'draft')
            self.assertFalse(info['review'])
            self.assertNotIn('links',info)

if __name__=='__main__':unittest.main()
