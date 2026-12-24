import {mountEditor} from './editor'
import {portable} from './portable'
const {code,params}=JSON.parse(document.getElementById('project')!.textContent!)
const script=document.getElementById('engine')!.textContent!
const style=document.getElementById('theme')!.textContent!
mountEditor(document.querySelector('main')!,code,params,p=>portable(code,p,script,style))
