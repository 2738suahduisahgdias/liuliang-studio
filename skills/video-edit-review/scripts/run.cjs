const fs=require('node:fs'),crypto=require('node:crypto'),path=require('node:path'),v=require('./engine.cjs')
const read=p=>fs.readFileSync(p,'utf8').replace(/^\ufeff/,'')
async function sha(file){let h=crypto.createHash('sha256');for await(const part of fs.createReadStream(file))h.update(part);return h.digest('hex')}
async function main(){
 let [srt,opt]=process.argv.slice(2)
 if(srt==='--hash'){if(!opt)throw Error('缺文件路径');console.log(await sha(opt));return}
 if(!srt)throw Error('node run.cjs subtitles.srt [profile.json]    或    node run.cjs --hash file')
 const cfg=opt?JSON.parse(read(opt)):{}
 if(cfg.scriptFile)cfg.script=read(path.resolve(path.dirname(opt),cfg.scriptFile))
 for(let pair of cfg.lockFiles||[]){
  const file=path.resolve(path.dirname(opt),pair.file)
  ;(cfg.locks??=[]).push({name:pair.name||path.basename(file),before:pair.before,after:await sha(file)})
 }
 const out=v.audit(read(srt),cfg)
 console.log(JSON.stringify(out,null,2))
 if(out.issues.some(x=>x.level==='错误'))process.exitCode=2
}
main().catch(e=>{console.error(e.message);process.exitCode=1})
