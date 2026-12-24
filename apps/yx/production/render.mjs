// 将可信的本地 React 组件编译一次。AI 和用户数据只作为属性传入。
import { createRequire } from 'node:module'
import { compileFunction } from 'node:vm'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { homedir } from 'node:os'
import { readFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { pipeline } from 'node:stream/promises'

const dir = dirname(fileURLToPath(import.meta.url))
const web = join(dir,'..')
const require = createRequire(join(web, 'package.json'))
const sharp = require('sharp')
sharp.cache(false)
sharp.concurrency(2)
const read = file => JSON.parse(readFileSync(file, 'utf8'))
const { direction: {shots, fps}, ratio } = read('brief.json')
const cues = read('cues.json')
const [width,height] = {'16:9':[1920,1080], '9:16':[1080,1920], '1:1':[1080,1080]}[ratio]
const component = cues.station ? 'RainFilm' : 'Illustration'
const built = require('esbuild').buildSync({
  platform:'node', bundle:true, format:'cjs', write:false, jsx:'automatic',
  entryPoints:[join(dir,component+'.tsx')], external:['react','react-dom'],
  nodePaths:[join(web,'node_modules')], define:{'process.env.NODE_ENV':'"production"'}
})
const module = {exports:{}}
compileFunction(built.outputFiles[0].text,['module','exports','require'])(module,module.exports,require)
const draw = module.exports[component]
const {createElement} = require('react')
const {renderToStaticMarkup} = require('react-dom/server')
const total = shots.at(-1).endFrame
// 单独重出末镜时保留绝对帧号。前段与音轨由本机返修流程直接复用。
const tailOnly = process.argv[2] === '--last-shot'
async function frame(n) {
  const index = shots.findIndex(s=>n<s.endFrame)
  const {startFrame,endFrame,phase} = shots[index]
  const t = (n-startFrame)/Math.max(1,endFrame-startFrame-1)
  const cue = cues.shots[index]
  const gallery = cue.rig?.effect==='gallery' && index>=2 ?
    {stills:cues.shots.slice(index-2,index), progress:(n-startFrame)/Math.max(1,Math.min(.36*(endFrame-startFrame),fps*.95))} : undefined
  const svg = renderToStaticMarkup(createElement(draw,{phase,t,seconds:n/fps,cue,width,height,gallery,
    beat:cue.beat, light:cue.light, push:cue.push}))
  const rgb = await sharp(Buffer.from(svg)).removeAlpha().raw().toBuffer()
  if (rgb.length !== width*height*3) throw Error('渲染尺寸与执行单不符')
  return rgb
}

async function* frames() {
  for (let start=tailOnly?shots.at(-1).startFrame:0;start<total;start+=4) {
    const group = await Promise.all(Array.from({length:Math.min(4,total-start)},(_,i)=>frame(start+i)))
    yield* group
    if (start%12===0 || start+4>=total) console.log(Math.min(total,start+4))
  }
}

const encoder = spawn('ffmpeg',['-hide_banner','-nostdin','-loglevel','error','-n',
  '-f','rawvideo','-pix_fmt','rgb24','-s',width+'x'+height,'-framerate',String(fps),'-i','pipe:0',
  ...(tailOnly?['-map','0:v','-an']:['-i','sound.wav','-map','0:v','-map','1:a']),
  '-vf','scale=out_color_matrix=bt709,format=yuv420p',
  '-c:v','libx264','-preset','fast','-threads','5','-crf','16','-colorspace','bt709','-color_primaries','bt709',
  '-color_trc','bt709',...(tailOnly?[]:['-c:a','aac','-ar','48000','-b:a','256k']),
  '-movflags','+faststart',tailOnly?'tail.mp4':'render.mp4'],
  {stdio:['pipe','ignore','inherit']})
const exited = once(encoder,'close')
try {
  await pipeline(frames(),encoder.stdin)
  const [code] = await exited
  if (code!==0) throw Error('视频编码失败 '+code)
} finally {
  if (encoder.exitCode===null) encoder.kill()
}
