import {createRequire} from 'node:module'
import {fileURLToPath} from 'node:url'
import {dirname,join,delimiter} from 'node:path'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'

const root = dirname(fileURLToPath(import.meta.url))
const esbuild = createRequire(import.meta.url)('esbuild')
const out = join(root,'.local','web')
const result = esbuild.buildSync({
  entryPoints:[join(root,'main.tsx')],bundle:true,outfile:join(out,'gallery.js'),write:false,
  nodePaths:(process.env.NODE_PATH||'').split(delimiter).filter(Boolean),
  alias:{'@':join(root,'src')}, target:['es2022','safari16'],jsx:'automatic',format:'esm',
  minify:true,legalComments:'inline',
  define:{'process.env.NODE_ENV':'"production"','import.meta.env.DEV':'false'}
})
mkdirSync(out,{recursive:true})
for(const file of result.outputFiles) {
  const extras=file.path.endsWith('.css') ? readFileSync(join(root,'studio-ui.css'),'utf8') : ''
  writeFileSync(file.path,file.text+'\n'+extras)
}
