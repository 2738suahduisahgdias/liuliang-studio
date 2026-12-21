"""End-to-end test of a fresh isolated installation. Uses synthetic media only."""
import sys,os,subprocess,tempfile,urllib.request,urllib.error,json,time,socket,signal,hashlib,secrets
from pathlib import Path
root=Path(sys.argv[1]).resolve()
app=root/'镜寻Demo工程'
assert root.name.startswith('jx-check-') and (root/'isolated').is_file()
media=root/'test-input'
media.mkdir(exist_ok=True)
# The example service uses a second origin on port + 10000.
for _ in range(100):
 with socket.socket() as sock,socket.socket() as demo:
  port=20000+secrets.randbelow(30000)
  try:
   sock.bind(('127.0.0.1',port))
   demo.bind(('127.0.0.1',port+10000))
  except OSError:continue
  break
else:raise RuntimeError('No pair of free local ports')
example=f'http://127.0.0.1:{port+10000}'
url=f'http://127.0.0.1:{port}'
def call(path,data=None,raw=False):
 req=urllib.request.Request(url+path,headers={'Origin':url,'Content-Type':'application/json'},data=json.dumps(data).encode() if data is not None else None)
 with urllib.request.urlopen(req,timeout=240) as r:
  return r.read() if raw else json.load(r)
def wait(predicate):
 for _ in range(180):
  try:
   if predicate():return
  except OSError:pass
  time.sleep(1)
 raise TimeoutError()
env=dict(os.environ,JX_PORT=str(port),JX_ISOLATED_ROOT=str(media),JX_EXPORT_ROOT=str(root/'clips'))
for key in ('JX_LL8_DIR','JX_OUTPUTS_ROOT','JX_DOWNLOADS_ROOT','JX_LISTEN_FD'):env.pop(key,None)
proc=subprocess.Popen([sys.executable,'-B','-s','-E','demo_server.py'],cwd=app,env=env,start_new_session=True)
try:
 wait(lambda:call('/health')['app']=='jxDemo')
 assert call('/health')['videos']==0
 page=call('/',raw=True).decode()
 assert 'window.JXC=' in page and 'const llDemo=false/*LL_EXAMPLE*/' in page
 with urllib.request.urlopen(example+'/',timeout=10) as r:
  demo=r.read().decode()
  assert 'window.JXC=' not in demo and 'const llDemo=true/*LL_EXAMPLE*/' in demo
 try:urllib.request.urlopen(example+'/health',timeout=10)
 except urllib.error.HTTPError as e:assert e.code==404
 else:raise AssertionError('Example exposed business API')
 assert call('/search?q=street')['items']==[]
 print('empty library OK',url,flush=True)
 p=media/'sample.mp4'
 sys.path.insert(0,str(root/'镜寻/.packages'))
 from PIL import Image,ImageFont,ImageDraw
 im=Image.new('RGB',(640,360),'white')
 ImageDraw.Draw(im).text((50,145),'STREET 2026',font=ImageFont.truetype('/System/Library/Fonts/Helvetica.ttc',64),fill='black')
 im.save(root/'frame.png')
 subprocess.run(['/usr/bin/say','-v','Samantha','-o',str(root/'talk.aiff'),'Hello world. This is a video test.'],check=True)
 subprocess.run(['ffmpeg','-v','error','-nostdin','-loop','1','-i',str(root/'frame.png'),'-i',str(root/'talk.aiff'),'-t','4','-c:v','libx264','-threads','2','-pix_fmt','yuv420p','-c:a','aac',str(root/'test.mp4')],check=True)
 (root/'test.mp4').rename(p)
 digest=hashlib.sha256(p.read_bytes()).digest()
 wait(lambda:call('/health')['status'].get('analyzed',0)>=1)
 results=call('/search?q=street')['items']
 assert results
 v=results[0]['vid']
 assert call('/media?id='+str(v),raw=True)==p.read_bytes()
 assert call('/description?id='+str(v),dict(body='street',rev=0))['rev']==1
 assert call('/history?id='+str(v))['items'][0]['body']=='street'
 assert call('/ops/sub',dict(v=v,text='1\n00:00:01,500 --> 00:00:03,000\nTestCaption'))['rows'][0]['t']==1.5
 assert call('/search?q=TestCaption')['evidence'][0]['v']==v
 assert call('/ops/shots',dict(v=v))['rows']
 for op in ('export','review'):
  for value in (None,False,1,'true'):
   try:call('/ops/'+op,dict(v=v,a=.5,b=2.5,avConsent=value))
   except urllib.error.HTTPError as e:
    assert e.code==400 and '未授权' in json.load(e)['error']
   else:raise AssertionError('Unexpected consent-free video handoff')
 try:call('/ops/export',dict(v=v,a=.5,b=2.5,avConsent=True))
 except urllib.error.HTTPError as e:assert e.code==400 and 'JX_LL8_DIR' in json.load(e)['error']
 else:raise AssertionError('Unexpected release without a production entry')
 assert not list((root/'clips').rglob('*.mp4'))
 assert digest==hashlib.sha256(p.read_bytes()).digest()
 assert call('/ai') is not None and call('/compare') is not None
 print('ingest, semantic search, playback bytes, notes, timed subtitle, shot detection, fail-closed video handoff, graph and cleanup OK',flush=True)
 assert call('/ops/preflight',{'path':str(media)})['files']==1
 assert call('/ops/fingerprint',{'v':v})['hash']==digest.hex()
 assert call('/ops/cache',{'v':v})['ok']
 assert b'ftyp' in call('/offline?id='+str(v),raw=True)[:20]
 assert 'STREET' in str(call('/ops/ocr',dict(v=v,a=0,b=1)))
 print('OCR, cache, directory, fingerprint OK',flush=True)
 speech=call('/ops/speech',dict(v=v))['rows']
 assert 'hello' in str(speech).lower(),speech
 print('speech OK',flush=True)
finally:
 os.killpg(proc.pid,signal.SIGTERM)
 proc.wait()
