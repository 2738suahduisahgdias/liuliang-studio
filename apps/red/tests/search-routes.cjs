const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const source = ['search-data','read'].map(name => fs.readFileSync(__dirname+'/../extension/'+name+'.js','utf8')).join('\n');
const id = '1234567890abcdef12345678';
for (const route of ['search_result','search_result_ai','explore']) {
  const href = 'https://www.xiaohongshu.com/'+route+'/'+id;
  const card = {getClientRects:()=>[1], querySelector:s=>s.includes('"/'+route+'/"')?{href}:null};
  const document = {title:'',querySelector:()=>null,querySelectorAll:s=>s==='section.note-item'?[card]:[]};
  const run = pathname=>vm.runInNewContext(source,{document,location:{pathname},getComputedStyle:()=>({visibility:'visible'})});
  for (const path of ['/search_result','/search_result_ai','/search_result_ai/']) {
    assert.equal(run(path).rows[0].id,id);
  }
  assert.equal(run('/'+route+'/'+id).rows.length,0);
  document.title='安全验证';
  assert.equal(run('/search_result_ai').blocked,true);
}
