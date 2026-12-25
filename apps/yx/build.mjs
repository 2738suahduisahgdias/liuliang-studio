import {createRequire} from 'node:module'
import {fileURLToPath} from 'node:url'
import {dirname,join,delimiter} from 'node:path'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'

const root = dirname(fileURLToPath(import.meta.url))
const esbuild = createRequire(import.meta.url)('esbuild')
const out = join(root,'.local','web')
import {buildFx} from './video-fx/package.mjs'
function template(file){return esbuild.buildSync({entryPoints:[join(root,file)],write:false,bundle:true,format:'iife',target:['es2022','safari16'],minify:true,legalComments:'eof'}).outputFiles[0].text}
const result = esbuild.buildSync({
  entryPoints:[join(root,'main.tsx')],bundle:true,outfile:join(out,'gallery.js'),write:false,
  nodePaths:(process.env.NODE_PATH||'').split(delimiter).filter(Boolean),
  alias:{'@':join(root,'src')}, target:['es2022','safari16'],jsx:'automatic',format:'esm',
  minify:true,legalComments:'inline',
  define:{...buildFx(),__KOUBO_STYLE__:JSON.stringify(readFileSync(join(root,'motion-sfx/koubo/editor.css'),'utf8')),__KOUBO_TEMPLATE__:JSON.stringify(template('motion-sfx/koubo/offline.ts')),__SFX_TEMPLATE__:JSON.stringify(template('motion-sfx/template.ts')),'process.env.NODE_ENV':'"production"','import.meta.env.DEV':'false'}
})
mkdirSync(out,{recursive:true})
for(const file of result.outputFiles) {
  const extras=file.path.endsWith('.css') ? ['studio-ui.css','workspace.css'].map(x=>readFileSync(join(root,x),'utf8')).join('\n') : ''
  writeFileSync(file.path,file.text+'\n'+extras)
}
import {exportLibraryIndex} from './export-library-index.mjs'
await exportLibraryIndex()
