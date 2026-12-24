import {compileFunction} from 'node:vm'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {createRequire} from 'node:module'

const here=fileURLToPath(new URL('./',import.meta.url))
const require=createRequire(import.meta.url)
const {buildSync}=require('esbuild')
export function modules(source){
 const module={exports:{}}
 const js=buildSync({stdin:{contents:source,resolveDir:here,loader:'ts'},platform:'node',target:'node20',format:'cjs',bundle:true,write:false}).outputFiles[0].text
 compileFunction(js,['module','exports'])(module,module.exports)
 return module.exports
}
export function buildFx(){
 const js=buildSync({entryPoints:[join(here,'offline.ts')],format:'iife',bundle:true,write:false,target:['es2022','safari16'],minify:true,legalComments:'eof'}).outputFiles[0].text
 const style=readFileSync(join(here,'editor.css'),'utf8')
 const {scenes,portable}=modules("export {scenes} from './options';export {portable} from './portable'")
 mkdirSync(join(here,'独立工程'),{recursive:true})
 for(const row of scenes){
   const path=join(here,'独立工程',row.id+'.html')
   const html=portable(row.code,{},js,style)
   writeFileSync(path,html)
 }
 return {__RFX_SCRIPT__:JSON.stringify(js),__RFX_STYLE__:JSON.stringify(style)}
}
if(process.argv[1]===fileURLToPath(import.meta.url))buildFx()
