// 平铺短选项。长列表在独立页面搜索，原表单和未提交的输入保留在 DOM 中。
;(()=>{
 const make=(tag,cls,text)=>{
  const el=document.createElement(tag)
  if(cls)el.className=cls
  if(text!=null)el.textContent=text
  if(tag==='button')el.type='button'
  return el
 }
 function itemButton(item,i,current){
  const b=make('button','jxOpt',item.textContent)
  b.value=item.value;b.dataset.index=i;b.disabled=item.disabled
  b.setAttribute('aria-pressed',String(i===current))
  return b
 }
 const narrow=matchMedia('(max-width:760px)')
 narrow.addEventListener('change',()=>{
  for(const el of document.querySelectorAll('jx-choice'))el.paint()
 })
 class JXChoice extends HTMLElement{
  static observedAttributes=['disabled','required']
  static formAssociated=true
  constructor(){
   super()
   this._form=this.attachInternals?.()
   this.options=[];this._index=-1;this._default=-1
   this.addEventListener('click',e=>{
    const b=e.target.closest('button')
    if(!b||this.disabled||b.disabled)return
    if(b.classList.contains('jxChoose'))openOptions(this)
    else if(b.classList.contains('jxOpt'))this.commit(+b.dataset.index)
   })
  }
  connectedCallback(){
   if(!this.hasAttribute('role'))this.setAttribute('role','group')
   if(!this.hasAttribute('aria-label')){
    const caption=this.closest('.field')?.querySelector(':scope > span')?.textContent
    this.setAttribute('aria-label',caption||'选择项目')
   }
   if(this.querySelector('jx-item'))this.readItems()
   else this.paint()
  }
  attributeChangedCallback(){if(this.isConnected)this.paint()}
  formResetCallback(){this.selectedIndex=this._default}
  get value(){return this.options[this._index]?.value??''}
  set value(v){this.selectedIndex=this.options.findIndex(item=>item.value===String(v))}
  get selectedIndex(){return this._index}
  set selectedIndex(index){
   this._index=this.options[index]?Number(index):-1
   this.update()
  }
  get disabled(){return this.hasAttribute('disabled')}
  set disabled(v){this.toggleAttribute('disabled',!!v)}
  get required(){return this.hasAttribute('required')}
  set required(v){this.toggleAttribute('required',!!v)}
  get innerHTML(){return super.innerHTML}
  set innerHTML(html){super.innerHTML=html;this.readItems()}
  readItems(){
   this.options=[];this._index=this._default=-1
   for(const node of this.querySelectorAll('jx-item')){
    this.add({textContent:node.textContent,value:node.getAttribute('value')??node.textContent,
     selected:node.hasAttribute('selected'),disabled:node.hasAttribute('disabled')},true)
   }
   this.paint()
  }
  add(item,batch=false){
   const owner=this,i=this.options.length
   let label=item.textContent
   this.options.push({value:String(item.value),disabled:!!item.disabled,
    get textContent(){return label},
    set textContent(next){if(label!==next){label=next;owner.paint()}},
    get selected(){return owner.selectedIndex===i}
   })
   if(item.selected||this._index<0&&!item.disabled)this._default=this._index=i
   if(this.isConnected&&!batch)this.paint()
  }
  paint(){
   const items=this.options
   this.replaceChildren()
   if(!items.length)this.append(make('span','jxEmpty','暂无可选项'))
   else if(items.length>5||(narrow.matches&&items.length>4)||items.some(x=>x.textContent.length>15)||items.reduce((n,x)=>n+x.textContent.length,0)>38){
    const b=make('button','jxChoose')
    b.append(make('span','jxCurrent'),make('span','jxChange','更改'));this.append(b)
   }else items.forEach((item,i)=>this.append(itemButton(item,i,this._index)))
   this.update()
  }
  update(){
   const item=this.options[this._index],invalid=!this.disabled&&this.required&&!this.value
   this._form?.setFormValue(item&&!this.disabled?item.value:null)
   this._form?.setValidity(invalid?{valueMissing:true}:{},invalid?'请选择一项':'')
   if(this.required)this.setAttribute('aria-invalid',String(invalid))
   else this.removeAttribute('aria-invalid')
   this.setAttribute('aria-disabled',String(this.disabled))
   const b=this.querySelector('.jxChoose')
   if(b){
    b.firstElementChild.textContent=item?.textContent||'请选择'
    b.title=b.firstElementChild.textContent
    b.disabled=this.disabled
   }else for(const b of this.querySelectorAll('.jxOpt')){
    b.setAttribute('aria-pressed',String(+b.dataset.index===this._index))
    b.disabled=this.disabled||this.options[+b.dataset.index].disabled
   }
  }
  focus(opts){
   const b=this.querySelector('.jxOpt[aria-pressed=true]:enabled')||this.querySelector('button:enabled')
   b?.focus(opts)
  }
  commit(index){
   if(this.disabled||!this.options[index]||this.options[index].disabled)return
   if(index!==this._index){
    this.selectedIndex=index
    this.dispatchEvent(new Event('input',{bubbles:true}))
    this.dispatchEvent(new Event('change',{bubbles:true}))
   }
   queueMicrotask(()=>{
    if(document.activeElement===document.body){
     const el=this.isConnected?this:this.id&&document.getElementById(this.id)
     if(el)el.focus({preventScroll:true})
    }
   })
  }
 }
 customElements.define('jx-choice',JXChoice)
 function openOptions(owner){
  if(document.getElementById('jxChoicePage'))return
  const y=scrollY,items=owner.options,perPage=24
  const page=make('section'),label=owner.getAttribute('aria-label')||'选择项目'
  page.id='jxChoicePage';page.setAttribute('aria-label',label)
  const back=make('button','jxChoiceBack line','返回'),search=make('input'),list=make('div','jxChoices')
  search.type='search';search.autocomplete='off';search.id='jxOptionSearch';search.placeholder='搜索选项'
  search.setAttribute('aria-label','搜索选项')
  const selected=make('p','jxChoiceCurrent','当前所选　'+(items[owner.selectedIndex]?.textContent||'无'))
  const count=make('div','jxChoiceCount'),pages=make('div','jxChoicePages')
  count.setAttribute('role','status')
  list.setAttribute('role','group');list.setAttribute('aria-label',label)
  const prev=make('button','line','上一页'),next=make('button','line','下一页'),number=make('span')
  pages.append(prev,number,next)
  page.append(back,make('h2',null,label),selected,search,count,list,pages)
  let start=Math.max(0,Math.floor(owner.selectedIndex/perPage)*perPage),matches
  function drawItems(){
   list.replaceChildren()
   count.textContent=matches.length?'共 '+matches.length+' 项':'没有匹配的选项，试试其他关键词'
   pages.hidden=matches.length<=perPage
   prev.disabled=start===0;next.disabled=start+perPage>=matches.length
   number.textContent=(1+start/perPage)+' / '+Math.ceil(matches.length/perPage)
   for(const i of matches.slice(start,start+perPage))list.append(itemButton(items[i],i,owner.selectedIndex))
  }
  function filter(){
   const q=search.value.trim().toLowerCase()
   matches=items.map((_,i)=>i).filter(i=>items[i].textContent.toLowerCase().includes(q))
   drawItems()
  }
  function finish(index){
   window.removeEventListener('hashchange',leave)
   page.remove()
   if(!owner.isConnected)return
   window.scrollTo({top:y,behavior:'instant'})
   owner.focus({preventScroll:true})
   if(index!=null&&items===owner.options)owner.commit(index)
  }
  const leave=()=>finish()
  function changePage(delta){
   start+=delta*perPage;drawItems()
   list.querySelector('button:enabled')?.focus({preventScroll:true})
   window.scrollTo({top:0,behavior:'instant'})
  }
  back.onclick=leave;prev.onclick=()=>changePage(-1);next.onclick=()=>changePage(1)
  search.oninput=()=>{start=0;filter()}
  list.onclick=e=>{const b=e.target.closest('button:enabled');if(b)finish(+b.dataset.index)}
  page.onkeydown=e=>{
   e.stopPropagation()
   if(e.isComposing)return
   if(e.key==='Escape'){e.preventDefault();leave()}
   if(e.target===search&&['Enter','ArrowDown'].includes(e.key)){
    e.preventDefault()
    const b=list.querySelector('button:enabled')
    if(e.key==='Enter'&&matches.length===1)b?.click()
    else b?.focus()
   }
  }
  window.addEventListener('hashchange',leave)
  filter();document.body.append(page)
  window.scrollTo({top:0,behavior:'instant'});search.focus({preventScroll:true})
 }
})()
