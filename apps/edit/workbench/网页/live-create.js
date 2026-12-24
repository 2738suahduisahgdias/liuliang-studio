// Live creation and the existing editor share the same origin. Never put
// briefs, media, pairing credentials or arbitrary actions into the URL.
(() => {
  'use strict';
  const roles = [2, 1, 5, 4, 3];
  const names = ['口播', '旅行', '文案', '商品演示', '品牌广告'];
  const media = f => f instanceof File && f.size > 0 && (/^video\//i.test(f.type) || /\.(mov|mp4|webm|m4v)$/i.test(f.name));
  const bank = 'll.storyboards.v3';
  const origin = location.origin;
  const message = e => e.message || '请检查本机连接与配对状态，再试一次。';
  const base = /^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?$/.test(origin) ? origin : 'http://127.0.0.1:8867';
  function references(assets) {
    const valid = Object.entries(assets || {}).filter(([k,a]) => /^(?:\d+|music)$/.test(k) && a &&
      ['link','video','audio'].includes(a.kind));
    return Object.fromEntries(valid.map(([k,a]) => {
      const {id,src,title,sourceUrl,start,end,kind,rights,detail,keepAudio,reason} = a;
      return [k,{id,src,title,sourceUrl,start,end,kind,rights,detail,keepAudio,reason}];
    }));
  }
  async function proxy(asset, api) {
    const audio = asset.kind === 'audio';
    const seconds = Math.round((asset.end - asset.start) * 1000) / 1000;
    if (!(seconds > 0) || seconds > (audio ? 15 : 90)) throw Error('请在素材库重新选择区间。');
    const part = await api(audio ? 'jx-listen' : 'jx-preview',
      {id:asset.id, start:Number(asset.start), seconds:audio ? seconds : Math.max(1,seconds)});
    if (part?.id !== asset.id || !/^\/stream\/[\w-]+$/.test(part.url) || !(part.end > part.start)) throw Error('请重新选择可播放的素材。');
    return {url:base + part.url, seconds:Math.min(seconds, part.end-part.start)};
  }
  // The old editor owns its authenticated session and blob cache. Use a
  // fixed allowlist of preview-only requests, just as board.js does.
  async function prepareAssets(assets, notice) {
    const entries = Object.entries(references(assets));
    if (!entries.length) return [];
    let session;
    async function post(name,data) {
      const res = await fetch(base + '/api/' + name, {
        method:'POST', credentials:'omit', cache:'no-store', referrerPolicy:'no-referrer',
        headers:{'Content-Type':'application/json','X-LL-Session':session || 'open'},
        body:JSON.stringify(data)
      });
      const value = await res.json();
      if (!res.ok) throw Error(value.error || '请检查本机配对状态。');
      return value;
    }
    async function read(name,data) {
      if (!session) session = origin === base ? (await post('session',{})).token : sessionStorage.getItem('ll.session');
      if (!session) throw Error('请先连接本机。');
      return post(name,data);
    }
    const prepared = [];
    for (const [k,a] of entries) {
      const item = {key:k, asset:a};
      prepared.push(item);
      if (a.kind === 'link') continue;
      notice('正在关联本机试剪素材 ' + prepared.length + ' / ' + entries.length + '…');
      try {
        const {url,seconds} = await proxy(a, read);
        const response = await fetch(url,{credentials:'omit', cache:'no-store', referrerPolicy:'no-referrer'});
        if (!response.ok) throw Error('预览失效');
        const audio = a.kind === 'audio';
        const file = new File([await response.blob()], (a.title || '镜寻') + '-' + a.start + (audio ? '.m4a' : '.mp4'),
          {type:audio ? 'audio/mp4' : 'video/mp4'});
        const length = await window.LLStudioTracks.probe(file,audio);
        const cache = {_file:file};
        if (!await window.LLTracks.cache(cache)) throw Error('本机缓存空间不足');
        item.layer = {name:file.name, assetId:cache.assetId, fingerprint:cache.fingerprint,
          length, kind:audio ? 'voice' : 'broll', foley:audio, mute:!audio && a.keepAudio === true,
          volume:audio ? .25 : 1, at:0, in:0, duration:Math.min(length,seconds), rights:a.rights || '待核实',
          ref:audio ? undefined : {id:a.id, name:a.title, start:Number(a.start), seconds}};
      } catch (e) { item.error = message(e); }
    }
    notice('');
    return prepared;
  }
  function attachAssets(id, prepared, stamp) {
    if (!prepared.length) return '';
    const rows = JSON.parse(localStorage.getItem(bank) || '[]');
    const plan = rows.find(p => p.id === id);
    if (!plan || plan.updatedAt !== stamp) return '工程已有变动，未覆盖本次修改。请核对素材。';
    const notes = [];
    let attached = 0;
    for (const {key,asset:a,layer,error} of prepared) {
      const music = key === 'music';
      const label = (music ? '配乐' : '镜 ' + (+key+1)) + ' · ' + a.title;
      if (!layer) {
        notes.push(label + ' · ' + (a.kind === 'link' ? '仅记录出处 ' + (a.sourceUrl || '') : '未关联，' + error));
        continue;
      }
      if (music) {
        let offset = 0;
        for (const shot of plan.shots) {
          if (shot.hold) continue;
          const duration = Math.min(shot.seconds, layer.duration - offset);
          if (duration < .05) break;
          (shot.layers ||= []).push({...layer, in:offset, duration});
          offset += duration;
        }
        if (offset) attached++;
        else notes.push(label + ' · 暂无可放入的镜头');
      } else {
        const shot = plan.shots[+key];
        if (!shot || shot.hold) { notes.push(label + ' · 原镜缺失或暂缓，未使用'); continue; }
        (shot.layers ||= []).push({...layer, duration:Math.min(shot.seconds, layer.duration)});
        attached++;
      }
    }
    plan.assetSources = plan.pendingAssets || Object.fromEntries(prepared.map(x=>[x.key,x.asset]));
    delete plan.pendingAssets;
    plan.review = [plan.review, ...notes].filter(Boolean).join('\n');
    plan.updatedAt = Math.max(Date.now(), stamp + 1);
    localStorage.setItem(bank, JSON.stringify(rows));
    return '已关联 ' + attached + ' 份试剪素材。' + (notes.length ? notes.join('　') : '');
  }

  // This script also runs after work.js and resume.js on legacy.html.
  async function edit() {
    const anchor = location.hash.slice(1);
    const notice = line => {
      const node = document.getElementById('response');
      if (node) { node.hidden = false; node.textContent = line; }
    };
    const showDraft = (id, prepared, stamp) => {
      let note;
      try { note = attachAssets(id, prepared, stamp); }
      catch { note = '素材关联未保存，请检查本机缓存和浏览器可用空间。'; }
      window.openLayersDraft(id,true);
      if (note) document.getElementById('planStatus').textContent += '　' + note;
    };
    if (anchor.startsWith('layers-')) {
      const id = decodeURIComponent(anchor.slice(7));
      const row = JSON.parse(localStorage.getItem(bank) || '[]').find(p => p.id === id);
      return showDraft(id,await prepareAssets(row?.pendingAssets,notice),row?.updatedAt);
    }
    if (anchor.startsWith('quick-')) {
      const id = decodeURIComponent(anchor.slice(6));
      const draft = JSON.parse(localStorage.getItem('ll.quick.drafts.v1') || '[]').find(p => p.id === id);
      return window.llOpenSaved(id, draft?.playhead || 0);
    }
    if (!/^handoff-[\da-f-]{36}$/.test(anchor) || !window.opener) return;
    const source = window.opener;
    const timeout = setTimeout(() => {
      window.removeEventListener('message', receive);
      notice('未收到素材。请回到创作页重新打开剪辑器。');
    }, 20000);
    async function receive(event) {
      if (event.origin !== origin || event.source !== source || event.data?.request !== anchor || event.data?.type !== 'll.create') return;
      clearTimeout(timeout);
      window.removeEventListener('message', receive);
      history.replaceState(null, '', location.pathname);
      const {key, brief, files, scene, pace, rhythm} = event.data;
      try {
        if (!Array.isArray(files) || !files.every(media)) throw Error('请重新选择可用的视频文件。');
        if (key === 'original') {
          // Use the original script parser, including its hold markers.
          const prepared = await prepareAssets(event.data.assets, notice);
          const before = new Set(JSON.parse(localStorage.getItem(bank) || '[]').map(p => p.id));
          const script = document.getElementById('scriptText');
          document.getElementById('projectKind').value = '5';
          script.value = brief;
          document.getElementById('board').showModal();
          document.getElementById('manual').click();
          if (prepared.length) {
            const current = JSON.parse(localStorage.getItem(bank) || '[]').find(p => !before.has(p.id) && p.role === 5 && p.brief === brief);
            if (current) showDraft(current.id,prepared,current.updatedAt);
            else document.getElementById('planStatus').textContent += '　素材未关联，请先核对原稿及草稿存储。';
          }
        } else if (key === 'manual') {
          window.launch([2, 1, 0, 3, 3][scene], 'none', {files, commerce: scene === 3, brief});
        } else if (key === 'listen') {
          await window.llVoiceClean(files[0], {pace});
        } else if (key === 'select') {
          window.llTripSelect(files);
        } else if (['voice', 'travel', 'survey', 'review'].includes(key)) {
          await window.llAssign({key, files, brief, pace, rhythm, report: notice});
        }
      } catch (e) { notice(message(e)); }
    }
    window.addEventListener('message', receive);
    source.postMessage({type: 'll.create.ready', request: anchor}, origin);
  }

  if (location.pathname.endsWith('/legacy.html')) {
    edit().catch(e => {
      const node = document.getElementById('response');
      if (node) { node.hidden = false; node.textContent = message(e); }
    });
    return;
  }

  const node = (parent, tag, text = '', cls = '') => {
    const child = document.createElement(tag);
    if (cls) child.className = 'llc-' + cls;
    if (text) child.textContent = text;
    parent.append(child);
    return child;
  };
  function button(parent, text, fn, cls = '') {
    const b = node(parent, 'button', text, cls);
    b.type = 'button';
    b.onclick = fn;
    return b;
  }
  function link(parent, label, hash) {
    const a = node(parent, 'a', label);
    a.href = hash;
    a.target = '_blank';
    a.rel = 'noopener';
    return a;
  }

  function openEditor(payload, status) {
    const request = 'handoff-' + crypto.randomUUID();
    const child = window.open('./legacy.html#' + request, '_blank');
    if (!child) throw Error('请允许打开新标签页，再点击一次。');
    status('正在打开剪辑器…');
    const timeout = setTimeout(() => {
      window.removeEventListener('message', onReady);
      status('未能连接剪辑器。请检查新标签页或重新打开。', true);
    }, 20000);
    function onReady(e) {
      if (e.source !== child || e.origin !== origin || e.data?.type !== 'll.create.ready' || e.data.request !== request) return;
      window.removeEventListener('message', onReady);
      clearTimeout(timeout);
      try {
        child.postMessage({type: 'll.create', request, ...payload}, origin);
        status('已交给新标签页，请在那里查看进度。');
      } catch (err) { status(message(err), true); }
    }
    window.addEventListener('message', onReady);
  }

  const used = result => Number.isInteger(result.tokens) ? result.tokens.toLocaleString('zh-CN') + ' tokens' : '用量未核实';
  function savePlan(result, role, seconds, brief, draft) {
    const rows = JSON.parse(localStorage.getItem(bank) || '[]');
    if (!Array.isArray(rows) || rows.some(p => !p?.id || !Array.isArray(p.shots))) throw Error('草稿目录异常');
    const id = crypto.randomUUID();
    const plan = {...result, id, role, brief, version: 1, aiDesk: true, goal: seconds, updatedAt: Date.now(),
      portrait: /9\s*[:：]\s*16|竖屏/.test(draft.format || ''),
      pendingAssets:references(draft.assets), shots: result.shots.map(s => ({...s, layers: []}))};
    localStorage.setItem(bank, JSON.stringify([plan, ...rows]));
    window.dispatchEvent(new Event('ll:drafts-changed'));
    return id;
  }

  function mount(box, {scene = 0, draft = {}, refs = '', files = [], onOpen, onClose} = {}) {
    scene = Number(scene);
    const role = roles[scene];
    const videos = Array.from(files).filter(media);
    const source = String(draft.text || '');
    const assets = references(draft.assets);
    const extra = String(draft.extra || '');
    const text = [source, extra].filter(Boolean).join('\n');
    const options = [['剪辑方式',draft.mode], ['声音',draft.sound], ['画幅',draft.format], ['参考',refs]]
      .filter(([,v]) => typeof v === 'string' && v.trim()).map(([k,v]) => k + ' · ' + v);
    const initial = [text, ...options].filter(Boolean).join('\n');
    const roleKey = ['voice', 'travel', 'script', 'brand', 'brand'][scene];
    const intent = value => window.llIntent?.(value, videos.length, roleKey);
    const hint = intent(text);
    const analysis = hint === 'survey';
    const review = hint === 'review';
    const cut = analysis ? 'survey' : review ? 'review' : scene === 0 ? 'voice' : 'travel';
    const single = videos.length === 1;
    const raw = videos.length > 0 && !analysis && !review;
    const routes = [];
    if (scene < 2 || analysis || review) {
      routes.push([cut, {voice:'口播净剪', travel:'旅行选镜', survey:'只分析素材', review:'审片'}[cut]]);
    }
    if (scene === 2 && !analysis && !review) routes.push(['original', '按原稿配画']);
    if (!analysis && !review) routes.push(['plan', 'Codex 分镜']);
    if (raw && scene === 0 && single) routes.push(['render', '按时间段出片']);
    if (raw && scene > 1) routes.push(['manual', '剪已有视频']);
    if (scene === 2 && draft.orig !== true && !/【(暂缓|出镜|旁白|录屏|实拍|画面)|原稿|逐字|原文/.test(text + draft.mode)) routes.sort(([a],[b]) => Number(b === 'plan') - Number(a === 'plan'));

    box.replaceChildren();
    const root = node(box, 'div', '', 'root');
    const head = node(root, 'div', '', 'head');
    node(head, 'h2', names[scene] + '制作');
    const pause = () => root.querySelectorAll('audio,video').forEach(n => n.pause());
    const back = button(head, '返回修改', () => { pause(); onClose?.(); }, 'back');
    const tabs = node(root, 'div', '', 'tabs');
    const body = node(root, 'div', '', 'body');
    const status = node(root, 'div', '', 'status');
    status.setAttribute('role', 'status');
    function say(line, fail = false) { status.textContent = line; status.dataset.error = String(fail); }
    function lock(busy) {
      root.setAttribute('aria-busy', String(busy));
      for (const control of root.querySelectorAll('button,input,textarea,select')) control.disabled = busy;
    }
    const guarded = fn => async () => {
      if (root.getAttribute('aria-busy') === 'true') return;
      pause(); lock(true); say('');
      try { await fn(); }
      catch (e) { say(message(e), true); }
      finally { lock(false); }
    };
    const duration = text.match(/(\d{1,3})\s*(分钟|秒)/);
    let seconds = Number(draft.seconds || draft.duration) || (duration ? +duration[1] * (duration[2] === '分钟' ? 60 : 1) : scene === 2 ? Math.ceil(source.length/4) || 30 : 30);
    seconds = Math.min(600, Math.max(6, Math.round(seconds)));
    let brief = initial, original = source, receipt, ticket;
    let rhythmStyle = 'auto', rhythmSeconds = '';
    const tabsByKey = new Map();
    function showAssets(wrap) {
      const entries = Object.entries(assets);
      if (!entries.length) return;
      const details = node(wrap, 'details', '', 'assets');
      node(details, 'summary', '已选素材 · ' + entries.length + ' 份，展开预览');
      node(details, 'small', '进入多轨工程时按镜号放入试剪片段，跳过暂缓镜。配乐从首镜连续铺到所选区间结束，音量 25%。网络链接仅记录出处。');
      for (const [k,a] of entries) {
        const row = node(details, 'div', '', 'asset');
        node(row, 'span', (k === 'music' ? '配乐' : '第 ' + (+k+1) + ' 镜') + '　' + a.title);
        if (a.kind === 'link') { node(row,'small','仅记录出处'); continue; }
        const btn = button(row, a.kind === 'audio' ? '试听' : '预览', async () => {
          btn.disabled = true;
          try {
            const {url,seconds} = await proxy(a, (key,payload) => window.LL.api(key,payload));
            if (!row.isConnected) return;
            for (const n of details.querySelectorAll('audio,video')) { n.pause(); n.remove(); }
            const player = node(row, a.kind);
            player.playsInline = player.controls = true;
            player.muted = a.kind === 'video' && a.keepAudio === true;
            player.src = url + '#t=0,' + seconds;
            player.onerror = () => say('无法播放这段素材，请重新选择。',true);
            player.play().catch(()=>{});
          } catch (e) { say(message(e),true); }
          finally { btn.disabled = false; }
        });
      }
      details.ontoggle = () => { if (!details.open) for (const n of details.querySelectorAll('audio,video')) n.pause(); };
    }
    const renderValues = {title:'',start:'0',end:''};
    const copied = async field => {
      try { await navigator.clipboard.writeText(field.value); say('已复制。'); }
      catch { field.focus(); field.select(); say('文字已选中，请手动复制。'); }
    };
    function showResult(result, brief, goal) {
      tabs.hidden = true;
      body.replaceChildren();
      let id;
      try { id = savePlan(result, role, goal, brief, draft); } catch {}
      node(body, 'h3', result.title);
      node(body, 'small', result.shots.length + ' 镜 · ' + goal + ' 秒 · ' + used(result));
      node(body, 'p', result.hook);
      const actions = node(body, 'div', '', 'actions');
      if (id) link(actions, '继续配画和剪辑 ↗', './legacy.html#layers-' + encodeURIComponent(id));
      showAssets(body);
      const bill = [result.title, result.hook];
      let at = 0;
      for (const [i,s] of result.shots.entries()) {
        const row = node(body, 'details');
        row.open = !i;
        const title = (i+1) + '　' + at + '–' + (at + s.seconds) + ' 秒　' + (s.purpose || s.source || '分镜');
        node(row, 'summary', title);
        bill.push('', title);
        for (const [k,v] of [['画面',s.visual],['台词',s.dialogue],['声音',s.voice],['素材',s.need],['需核实',s.proof]]) {
          if (v && v !== '无') { node(row, 'p', k + '　' + v); bill.push(k + '　' + v); }
        }
        at += s.seconds;
      }
      node(body, 'p', '复查　' + result.review);
      bill.push('', '复查　' + result.review);
      button(actions, '复制分镜', async () => {
        const field = node(body, 'textarea');
        field.value = bill.join('\n');
        field.setAttribute('aria-label', '分镜全文');
        await copied(field);
        if (document.activeElement !== field) field.remove();
      });
      say(id ? '已存入本浏览器的多轨工程。还需配入素材才能出片。' : '浏览器未能保存工程，请先复制分镜。', !id);
      back.textContent = '返回创作';
      root.scrollIntoView?.({block:'nearest'});
    }

    function draw(key) {
      pause(); body.replaceChildren(); say('');
      tabsByKey.forEach((b,k) => b.setAttribute('aria-pressed', String(k === key)));
      const plan = key === 'plan', verbatim = key === 'original';
      if (files.length) {
        const note = plan || verbatim ? '本步只用文字，附件未参与。' :
          videos.length + ' 条视频' + (single ? ' · ' + videos[0].name : '') +
          (files.length > videos.length ? ' · 其余 ' + (files.length-videos.length) + ' 个附件未使用' : '');
        node(body, 'small', note);
      }
      if (!plan && !verbatim && !videos.length) {
        node(body, 'p', '请返回添加' + (key === 'voice' ? '一条带原声的口播视频。' : '要处理的视频。'));
        if (key === 'travel') button(body, '回到旅行选片', () => onClose?.());
        if (key === 'voice') button(body, '回到口播录制', () => onClose?.());
        return;
      }
      if ((key === 'voice' && !single) || (key === 'review' && videos.length > 2)) {
        node(body, 'p', key === 'voice' ? '口播净剪一次处理一条视频，请返回选择一条原片。' : '审片支持单条或双版对照，请返回调整视频数量。');
        return;
      }
      if (key === 'render') return render(videos[0]);

      const descriptions = {
        voice:'本机检测低音量停顿，保留原声。Codex 可按要求选择剪口，口误需试听确认。',
        travel:'本机抽帧并匹配已有镜寻标签，Codex 按候选片段安排初剪。请在时间线上复听现场声。',
        review:'本机抽帧后由 Codex 排列疑点，打开对应画面复查。',
        survey:'只查看推荐片段和剪辑建议，不创建初剪。',
        original:'普通文案按句拆镜。可在行首标明【出镜】【录屏】【实拍】【旁白】【暂缓】。连接镜寻后查找候选素材。',
        manual:'在新标签页按原片剪辑，手动选段、加标题和调整声音。',
        plan:'按文字生成 3–8 个镜头，逐镜列出画面、声音和所需素材。'
      };
      node(body, 'p', descriptions[key]);
      if (plan || verbatim) showAssets(body);
      else if (Object.keys(assets).length) node(body, 'small', '这一步只处理所选视频。自选镜头和配乐可在分镜中预览和关联。');
      if (key === 'manual') {
        button(body, '打开视频剪辑 ↗', guarded(() => openEditor({key, files:videos, scene, brief}, say)), 'primary');
        return;
      }
      const label = node(body, 'label', verbatim ? '原文' : plan ? '发送给 Codex 的文字' : '剪辑要求（可留空）');
      const field = node(label, 'textarea');
      field.rows = plan || verbatim ? 5 : 3;
      field.value = verbatim ? original : brief;
      const limit = plan || verbatim ? 1800 : 480;
      const count = node(body, 'small');
      field.oninput = () => {
        if (verbatim) original = field.value;
        else brief = field.value;
        const n = Array.from(field.value).length;
        count.textContent = n + ' / ' + limit + ' 字';
        count.dataset.error = String(n > limit);
      };
      field.oninput();
      let travelDuration;
      if (key === 'travel') {
        const modes = node(body, 'div', '', 'actions');
        modes.setAttribute('role', 'group');
        modes.setAttribute('aria-label', '自动排片节奏');
        node(modes, 'span', '自动排片');
        const label = node(body, 'label', '目标时长（秒）', 'duration');
        travelDuration = node(label, 'input');
        Object.assign(travelDuration, {type:'number', min:'1', step:'0.1', value:rhythmSeconds, placeholder:'自动'});
        travelDuration.oninput = () => { rhythmSeconds = travelDuration.value; };
        const hint = node(body, 'small');
        const choices = new Map();
        function selectStyle(style) {
          rhythmStyle = style;
          choices.forEach((b,k) => b.setAttribute('aria-pressed', String(k === style)));
          label.style.display = style === 'off' ? 'none' : '';
          hint.textContent = style === 'off' ? '只选镜，沿用原有片段时长。' :
            '短镜铺垫，长镜收尾。留空时按剪辑要求或镜头数估算时长。无法保全指定声音时沿用原剪。';
        }
        for (const [k,title] of [['auto','自动混合'],['pair','两短一长'],['build','多短一长'],['off','关闭']]) {
          choices.set(k, button(modes, title, () => selectStyle(k)));
        }
        selectStyle(rhythmStyle);
      }
      if (plan) {
        const label = node(body, 'label', '目标时长（秒）', 'duration');
        const dur = node(label, 'input');
        Object.assign(dur, {type:'number', min:'6', max:'600', step:'1', value:String(seconds)});
        dur.oninput = () => { seconds = Number(dur.value); };
      }
      if (!verbatim) node(body, 'small', plan ? '使用当前账号额度。只提交上方文字、片型和时长。' : 'AI 初选会将要求、候选时码和检测标签交给 Codex，使用账号额度。在浏览器中导出前可选择声画审片。');
      const actions = node(body, 'div', '', 'actions');
      const pace = /紧凑|利落|明快/.test(initial) ? 'short' : /慢一点|舒缓/.test(initial) ? 'calm' : 'natural';
      button(actions, {voice:'AI 选剪口 ↗',travel:'AI 选镜初剪 ↗',survey:'只分析素材 ↗',review:'查看审片疑点 ↗',plan:'生成文字分镜',original:'按原稿查素材 ↗'}[key], guarded(async () => {
        const value = field.value.trim();
        if ((plan || verbatim) && !value) throw Error(verbatim ? '请填入原文。' : '请先写下要拍的内容。');
        if (Array.from(value).length > limit) throw Error('文字超过 ' + limit + ' 字，请缩短后再提交。');
        if (!plan) {
          const action = intent(value) === 'survey' && !verbatim ? 'survey' : key;
          const rhythm = action === 'travel' ? {style:rhythmStyle} : undefined;
          if (rhythm && rhythm.style !== 'off') {
            if (!travelDuration.validity.valid) throw Error('目标时长至少 1 秒，最多一位小数，也可留空。');
            if (travelDuration.value) rhythm.seconds = Number(travelDuration.value);
          }
          return openEditor({key: action, brief:value, files:verbatim ? [] : videos, scene, pace, rhythm, assets:verbatim ? assets : {}}, say);
        }
        if (!Number.isInteger(seconds) || seconds < 6 || seconds > 600) throw Error('目标时长请填写 6 到 600 之间的整数秒。');
        say('Codex 正在编排分镜，请保留此页…');
        const result = await window.LL.api('plan', {brief:value, role, seconds, confirm:true});
        if (!result?.ok || !result.shots?.length) throw Error((result?.reason || '没有收到有效分镜。') + ' · ' + used(result || {}));
        showResult(result, value, seconds);
      }), 'primary');
      if (key === 'voice' || key === 'travel') button(actions, key === 'voice' ? '自己听剪口 ↗' : '自己挑片段 ↗', guarded(() => openEditor({key:key === 'voice' ? 'listen' : 'select', files:videos, pace}, say)));
      button(actions, '复制文字', () => copied(field));
    }

    function render(file) {
      node(body,'p','按下面的时间范围保留原声和原画幅，可加片头标题。此步骤不按文字要求自动选剪口。');
      node(body,'small','支持 12 GB 以内的 MP4 或 MOV，单视频轨、单原声轨、8 位 SDR、整数恒帧率。确认后将原片复制到本机任务目录。');
      const interval = node(body, 'div', '', 'times');
      for (const [name,label] of [['start','入点（秒）'],['end','出点（秒）']]) {
        const field = node(node(interval,'label',label),'input');
        Object.assign(field,{type:'number', min:'0', step:'.001', placeholder:'到片尾', value:renderValues[name]});
        field.oninput = () => { renderValues[name] = field.value; };
      }
      const title = node(node(body,'label','片头标题（可选）'),'input');
      title.maxLength = 48;
      title.value = renderValues.title;
      title.oninput = () => { renderValues.title = title.value; };
      const ref = draft.mapping?.at === 0 && typeof draft.mapping.id === 'string' ? draft.mapping.id : '';
      if (ref) node(body,'small','填入片头标题后，按「' + draft.mapping.name + '」所属类别制作标题动效。');
      if (Object.keys(assets).length) node(body,'small','此处只导出原片选段，不叠加自选镜头或配乐。');
      const check = node(body, 'label', '', 'check');
      const model = node(check,'input');
      model.type = 'checkbox';
      node(check,'span','另用 Codex 复核技术统计，消耗当前账号额度。');
      const review = LLVideoRead.choice();
      if (!receipt) body.append(review);
      const run = button(body, receipt ? '查看制作进度' : '确认并开始本机制作', () => {
        if (!receipt && !LLVideoRead.ready(review)) return;
        return guarded(async () => {
        if (!receipt) {
          if (!/\.(mp4|mov)$/i.test(file.name) || file.size > 12 * 1024 ** 3) throw Error('请选择符合条件的 MP4 或 MOV。');
          const start = Number(renderValues.start), end = renderValues.end ? Number(renderValues.end) : null;
          if (!(start >= 0 && start < 86400) || end !== null && (!(end - start >= .05) || end >= 86400)) throw Error('请检查入点和出点，至少保留 0.05 秒。');
          say('正在核对本机任务和可用空间…');
          const api = (...args) => window.LL.api(...args);
          const info = await api('info',{});
          if (info.busy) throw Error('已有任务在制作，请完成或停止后重试。');
          if (info.skills?.includes(false)) throw Error('本机剪辑、合成或审片技能未就绪。');
          if (model.checked && info.codex === false) throw Error('本机未检测到 Codex，请检查安装。');
          say('正在导入到本机任务目录，请保留此页…');
          if (!ticket || Date.now() - ticket.time > 3500000) ticket = {...await api('upload',file), time:Date.now()};
          const stop = end ?? ticket.media.seconds;
          if (stop - start < .05 || stop > ticket.media.seconds + .001) throw Error('请在 0 至 ' + ticket.media.seconds + ' 秒内选择有效片段。');
          say('正在创建本机任务…');
          try {
            receipt = await api('start',{id:ticket.id,kind:'upload',mode:model.checked?'agents':'scripts',cuts:[[start,stop]],name:file.name,title:title.value.trim(),accent:'#ff6031',ref:title.value.trim() ? ref : ''});
          } catch (e) {
            // A lost response can leave a real render running. Resolve by job ID,
            // never submit a second start automatically.
            try { receipt = await api('job',{id:ticket.id}); } catch {}
            if (!receipt?.id) {
              if (/重新导入/.test(message(e))) ticket = null;
              throw e;
            }
          }
        }
        if (!receipt?.id) throw Error('未收到任务编号，请打开本机任务列表核对。');
        say('本机已接收任务。');
        run.textContent = '查看制作进度';
        if (onOpen) await onOpen(receipt);
        else location.href = './produce.html#' + encodeURIComponent(receipt.id);
        })();
      }, 'primary');
    }
    for (const [k,name] of routes) tabsByKey.set(k, button(tabs, name, () => draw(k)));
    tabs.hidden = routes.length < 2;
    draw(routes[0][0]);
  }
  window.LLCreate = Object.freeze({mount});
})();
