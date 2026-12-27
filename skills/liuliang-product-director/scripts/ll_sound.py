"""Local read-only sound search, timing and masking diagnostics. No export or approval."""
import argparse, json, hashlib, subprocess, math, re, array, sys
from pathlib import Path
import os
ROOT=Path(os.getenv('LIULIANG_MOTION_SFX_ROOT') or Path.home()/'.liuliang'/'motion-sfx').expanduser()
def load(root):
 def get(f):return json.loads((root/(f+'.json')).read_text(encoding='utf-8-sig'))
 kit=get('sounds');meta={x['id']:x for x in kit['sounds']};out={};errors=[]
 for row in get('index')+get('local'):
  key=row['id'];inf=meta.get(key,row);path=root/'wav'/(key+'.wav')
  if key in out:raise ValueError('重复 ID '+key)
  if not path.is_file() or hashlib.sha256(path.read_bytes()).hexdigest()!=inf['sha256']:
   errors.append(key);continue
  out[key]=dict(id=key,name=row['name'],group=row['group'],tags=row['tags'],seconds=row['seconds'],sync=row['sync'],license=row.get('license',kit['license'] if key in meta else '待核实'),file=str(path),sha256=inf['sha256'],avoid=inf.get('avoid_for',[]),fit=inf.get('fits_seconds'),usage=inf.get('use_for',[]),duck=row.get('duck'))
 if errors:raise ValueError('缺原件或指纹不符 '+','.join(errors))
 return out
def find(data,q,seconds=None,skip=()):
 keys=[x for x in re.split(r'[，、, /]+',q) if x]
 results=[]
 for k,r in data.items():
  if k in skip:continue
  corpus=(k+' '+r['group']+' '+r['name']+' '+r['tags']+' '+' '.join(r['usage'])).lower()
  score=sum(2+(w in r['name']) for w in keys if w.lower() in corpus)
  if not score:continue
  fit=r['fit']
  if seconds and fit and fit[0]<=seconds<=fit[1]:score+=1
  results.append((-score,abs(r['seconds']-(seconds or r['seconds'])),k))
 return [data[k] for _,__,k in sorted(results)]
def rms(file,at,phone=False):
 start=max(0,at-.01);dur=.11
 ff=['ffmpeg','-v','error','-ss',str(start),'-i',str(file),'-t',str(dur),'-map','0:a:0','-ac','1','-ar','48000']
 if phone:ff+=['-af','highpass=f=250,lowpass=f=6000']
 x=array.array('f',subprocess.check_output(ff+['-f','f32le','-']))
 if len(x)<5200:raise ValueError('检查窗口未覆盖 '+str(file))
 return round(10*math.log10(max(sum(t*t for t in x)/len(x),1e-12)),1)
def probe(paths,at):
 res={}
 for mode in ('单声道','限频单声道'):
  m={k:rms(p,at,mode=='限频单声道') for k,p in paths.items()}
  res[mode]=dict(RMS_dBFS=m,相对差值dB={k:round(m['事件']-v,1) for k,v in m.items() if k in ('人声','音乐')})
 return res
def main():
 p=argparse.ArgumentParser();p.add_argument('--root',type=Path,default=ROOT)
 s=p.add_subparsers(dest='op',required=True);q=s.add_parser('find');q.add_argument('query');q.add_argument('--seconds',type=float);q.add_argument('--skip',nargs='*',default=[]);q.add_argument('--limit',type=int,default=5)
 s.add_parser('inventory');m=s.add_parser('probe');m.add_argument('--at',type=float,nargs='+',required=True)
 for k in ['event','voice','music','mix']:m.add_argument('--'+k,required=k in ('event','mix'))
 a=p.parse_args()
 if a.op=='probe':
  if any(t<0 or not math.isfinite(t) for t in a.at):p.error('时间必须是有效秒数')
  paths={key:v for key,v in zip(['事件','人声','音乐','成片'],[a.event,a.voice,a.music,a.mix]) if v}
  result={'说明':'落点前10至后100毫秒。只提示掩蔽风险，限频模拟不等于真机试听，不签发通过记录。','窗口':{t:probe(paths,t) for t in a.at}}
 else:
  data=load(a.root)
  if a.op=='inventory':result={'核实原件':len(data),'组别':sorted(set(r['group'] for r in data.values()))}
  else:result=find(data,a.query,a.seconds,a.skip)[:a.limit]
 print(json.dumps(result,ensure_ascii=False,indent=2))
if __name__=='__main__':main()
