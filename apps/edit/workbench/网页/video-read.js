// Explicit, in-memory choice for this page. Browsing, text-only calls and paired sites
// do not opt in. Keep the API body untouched so the existing validation still applies.
(() => {
  'use strict';
  const local = /^http:\/\/127\.0\.0\.1(?::\d+)?$/.test(location.origin);
  const submissions = new Set([
    'start', 'resume', 'ko-start', 'jx-start', 'jx-auto', 'jx-render',
    'studio-revise', 'bridge-start', 'bridge-steer', 'bridge-adopt'
  ]);
  const prompt = '请先选择声画审片方式，再提交任务。';
  let mode = local ? null : '0';

  function node(parent, tag, text, cls) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    if (parent) parent.append(n);
    return n;
  }
  function sync(box) {
    for (const b of box.querySelectorAll('[data-vr-mode]')) {
      b.setAttribute('aria-pressed', String(b.dataset.vrMode === mode));
    }
    box.removeAttribute('data-required');
    box.querySelector('.llvr-prompt').textContent = '';
  }
  function choice() {
    const box = node(null, 'div', null, 'llvr llvr-choice');
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', '声画审片方式');
    if (!local) {
      box.textContent = '声画审片 · 仅本机。配对页面不启用 Video Read。';
      return box;
    }
    const head = node(box, 'div', null, 'llvr-head');
    node(head, 'b', '声画审片');
    const options = node(head, 'div', null, 'llvr-options');
    for (const [value, label] of [['1','授权本次视听验收'], ['0','只存未审草稿']]) {
      const b = node(options, 'button', label);
      b.type = 'button';
      b.dataset.vrMode = value;
      b.onclick = () => {
        mode = value;
        document.querySelectorAll('.llvr-choice').forEach(sync);
      };
    }
    node(box, 'div', '启用后会使用当前 Codex 账号额度，本机仅在本次授权后将候选和选定片段、修订前后各版的视听代理、分轨与创作要求交给视频理解服务。', 'llvr-note');
    node(box, 'div', '授权仅用于本次任务。选择草稿不会发送视频，只能在浏览器保存未审草稿，不可发布。', 'llvr-note');
    node(box, 'div', '', 'llvr-prompt').setAttribute('role', 'alert');
    sync(box);
    return box;
  }
  function ready(box) {
    if (mode !== null) return true;
    box.dataset.required = 'true';
    box.querySelector('.llvr-prompt').textContent = prompt;
    box.scrollIntoView({block:'center'});
    box.querySelector('button').focus({preventScroll:true});
    return false;
  }
  function headers(action, base = location.origin) {
    if (!local || base !== location.origin || !submissions.has(action)) return {};
    if (mode === null) throw Error(prompt);
    if (mode !== '1') throw Error('请授权本次视听验收，或在浏览器保存未审草稿。');
    mode=null;
    document.querySelectorAll('.llvr-choice').forEach(sync);
    return {'X-LL-Video-Read':'upload-six-v2'};
  }

  const labels = new Map([
    ['pending', '待完成'], ['passed', '通过'], ['rejected', '未通过'],
    ['observed', '已分析，待核对'], ['error', '审片未完成'], ['local', '仅本机，未启用']
  ]);
  const kinds = new Map([
    ['person','人物'], ['action','动作'], ['rhythm','节奏'], ['transition','转场'],
    ['speech','对白'], ['rumble','低频噪声'], ['sound','声音'], ['framing','构图'],
    ['story','叙事'], ['other','其他']
  ]);
  function time(seconds) {
    const t = Math.round(seconds * 1000);
    return String(Math.floor(t/60000)).padStart(2,'0') + ':' +
      String(Math.floor(t/1000)%60).padStart(2,'0') + '.' + String(t%1000).padStart(3,'0');
  }
  function report(value) {
    if (!value || !labels.has(value.status)) return document.createDocumentFragment();
    const box = node(null, 'div', null, 'llvr llvr-report');
    box.dataset.status = value.status;
    const head = node(box, 'div', null, 'llvr-head');
    const stage = value.stage === 'source' ? '原片 · ' : value.stage === 'final' ? '导出稿 · ' : '';
    node(head, 'b', 'Video Read · ' + stage + labels.get(value.status));
    if (Number.isInteger(value.windows) && value.windows > 0 && !String(value.summary).includes('个读取窗口')) node(head, 'span', value.windows + ' 个读取窗口');
    if (value.summary) node(box, 'div', value.summary, 'llvr-summary');
    for (const it of Array.isArray(value.issues) ? value.issues : []) {
      if (!it?.reason) continue;
      const row = node(box, 'div', null, 'llvr-issue');
      const range = Number.isFinite(it.start) && it.start >= 0
        ? time(it.start) + (it.end > it.start && Number.isFinite(it.end) ? ' – ' + time(it.end) : '') : '';
      const title = [range, kinds.get(it.kind) || it.kind].filter(Boolean).join(' · ');
      if (title) node(row, 'b', title);
      node(row, 'div', it.reason);
    }
    return box;
  }
  function display(host, value) {
    const key = JSON.stringify(value || null);
    if (host._llvrKey === key) return;
    host._llvrKey = key;
    host.replaceChildren(report(value));
    host.hidden = !host.childElementCount;
  }
  const blocked = value => value?.status !== 'passed';

  // The browser submits the timeline and files only after authorization
  // for review. A rejected or incomplete review can only be saved as a draft.
  async function checkExport(blob, host, signal, cuts=[], packageForReview) {
    if (mode === null) throw Error(prompt);
    if (!local || mode !== '1') {
      display(host, {status:'local', summary:'本次导出未调用 Video Read。'});
      return {draft:true};
    }
    mode=null;
    document.querySelectorAll('.llvr-choice').forEach(sync);
    if (!blob.size || blob.size > 2 * 1024 ** 3) {
      display(host, {status:'error', summary:'导出文件为空或超过 2 GB，无法提交审片。'});
      return {draft:true};
    }
    display(host, {status:'pending', summary:'正在将导出文件交给本机审片服务。'});
    let token = 'open', id = '';
    async function send(path, data, raw = false) {
      const headers = {'Content-Type':raw?'application/octet-stream':'application/json', 'X-LL-Session':token};
      if (raw) {headers['X-LL-Video-Read'] = 'upload-six-v2';headers['X-LL-Cuts']=JSON.stringify(cuts)}
      const res = await fetch('/api/' + path, {method:'POST', cache:'no-store', credentials:'same-origin',
        headers, body:raw ? data : JSON.stringify(data)});
      const result = await res.json();
      if (!res.ok || result.error) throw Error(result.error || '本机审片服务暂时不可用。');
      return result;
    }
    const stop = () => send('video-read-stop',{id}).catch(() => {});
    try {
      token = (await send('session',{})).token;
      if (!token) throw Error('请重新连接本机服务。');
      if (signal.aborted) return;
      id = (await send('video-read-export',packageForReview(),true)).id;
      if (!id) throw Error('没有收到审片任务号。');
      if (signal.aborted) { stop(); return; }
      signal.addEventListener('abort', stop, {once:true});
      display(host, {status:'pending', summary:'正在审看导出的样片，可随时停止。'});
      let retries = 0;
      while (!signal.aborted) {
        let job;
        try {
          job = await send('video-read-status',{id});
          retries = 0;
        } catch (e) {
          if (signal.aborted) return;
          if (++retries > 3) { stop(); throw e; }
          display(host, {status:'pending', summary:'暂时无法读取进度，正在重新连接。'});
        }
        if (signal.aborted) return;
        if (job?.videoRead) display(host, job.videoRead);
        if (job && !['running','queued'].includes(job.state)) {
          if (job.state === 'done' && job.videoRead?.status === 'passed') {
            const hash=await crypto.subtle.digest('SHA-256',await blob.arrayBuffer());
            const digest=Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('');
            if (signal.aborted) return;
            if (digest!==job.videoRead.sha256) throw Error('当前导出稿和视听核验记录不一致。仅保留未审草稿。');
            return {draft:false};
          }
          if (!['rejected','error','observed'].includes(job.videoRead?.status)) {
            throw Error(job.message || '未取得完整的声画审片结果。');
          }
          node(host,'div','请根据时间码调整画面或另存重混版本后重新核验。本次只能保留未审草稿。','llvr-note');
          return {draft:true};
        }
        await new Promise(resolve => setTimeout(resolve, 1800));
      }
    } catch (e) {
      if (signal.aborted) return;
      display(host, {status:'error', summary:e.message || '请检查本机连接后重试。'});
      return {draft:true};
    } finally {
      signal.removeEventListener('abort', stop);
    }
  }
  window.LLVideoRead = Object.freeze({choice, ready, headers, report, display, blocked, checkExport});
})();
