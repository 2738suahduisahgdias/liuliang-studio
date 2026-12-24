import {options,product,spec,type FxOptions} from './options'

export function portable(code:string,params:Partial<FxOptions>,script:string,style:string){
 const row=spec(code).row
 const state=JSON.stringify({id:row.id,code,version:1,params:options(code,params)}).replaceAll('<','\\u003c')
 return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${row.name} · ${product}</title><style>body{margin:0 auto;max-width:1200px;padding:clamp(12px,3vw,44px);background:#fafaf9;color:#212128;font:15px/1.55 system-ui}h1{font-size:clamp(21px,3vw,30px);margin:12px 0 20px}header{font-size:13px;color:#6a6870}</style><style id="theme">${style}</style>
<header>${product}　/　独立工程 ${code}</header><h1>${row.name}</h1>
<main></main><script type="application/json" id="project">${state}</script><script id="engine">${script.replace(/<\/script/gi,'<\\/script')}</script></html>`
}
