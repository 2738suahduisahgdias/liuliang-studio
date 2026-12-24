/* The private site keeps the open project. The local window only issues codes. */
function wireMacPair(link, form, context, allowed) {
  const mac='http://127.0.0.1:8867';
  const input=form.querySelector('input');
  let child, nonce, busy=false;
  function prepare(){
    const p = new URLSearchParams({from:context(),theme:document.documentElement.dataset.llTheme||'dark'});
    link.href=mac+'/pair.html#'+p.toString();
  }
  function cleanup(){child=null;nonce=null;busy=false}
  function post(type){
    if(child&&!child.closed) child.postMessage({type,nonce},mac);
  }
  function complete(ok){
    post(ok?'ll.code.done':'ll.code.failed');
    busy=false;
    if(ok){input.value='';cleanup()}
  }
  prepare();
  link.onclick=e=>{
    prepare();
    if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
    if(child&&!child.closed){e.preventDefault();child.focus();return}
    nonce=crypto.randomUUID();
    child=window.open(link.href+'&request='+nonce,'_blank');
    if(child)e.preventDefault();
  };
  window.addEventListener('message',e=>{
    if(!child||!nonce||e.origin!==mac||e.source!==child||e.data?.nonce!==nonce||!allowed())return;
    if(e.data.type==='ll.code.ready')post('ll.code.linked');
    if(e.data.type==='ll.code.approve'&&!busy&&/^[A-F0-9]{10}$/.test(e.data.code)){
      busy=true;
      input.value=e.data.code;
      form.requestSubmit();
    }
  });
  const clean=txt=>txt.replace(/[\s-]/g,'').toUpperCase();
  input.oninput=()=>{input.value=clean(input.value)};
  input.onpaste=e=>{
    const text=clean(e.clipboardData.getData('text'));
    if(/^[A-F0-9]{10}$/.test(text)){e.preventDefault();input.value=text}
  };
  return {complete,prepare,cleanup};
}
