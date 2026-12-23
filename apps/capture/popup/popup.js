'use strict';

const PLATFORM_LIST = [
  { key: 'douyin', name: '抖音' },
  { key: 'channels', name: '视频号' },
  { key: 'xiaohongshu', name: '小红书' },
  { key: 'wechat_mp', name: '公众号' }
];

const cards = {};
let latestState = null;

function send(message) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(message, (response) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }
      resolve(response);
    });
  });
}

function formatTime(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const pad = (part) => String(part).padStart(2, '0');
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function statusLabel(status, count) {
  if (status === 'running') return '采集中';
  if (status === 'error') return '失败';
  if (count > 0) return '已采集';
  return '未采集';
}

function buildPlatformCards() {
  const container = document.getElementById('platformList');
  for (const platform of PLATFORM_LIST) {
    const card = document.createElement('div');
    card.className = 'platform';
    card.dataset.platform = platform.key;

    const main = document.createElement('div');
    main.className = 'platform-main';

    const titleRow = document.createElement('div');
    titleRow.className = 'platform-title';
    const name = document.createElement('strong');
    name.textContent = platform.name;
    const chip = document.createElement('span');
    chip.className = 'chip';
    chip.dataset.role = 'status';
    chip.textContent = '未采集';
    titleRow.append(name, chip);

    const meta = document.createElement('div');
    meta.className = 'platform-meta';
    const count = document.createElement('span');
    count.dataset.role = 'count';
    count.textContent = '0 条';
    const time = document.createElement('span');
    time.dataset.role = 'time';
    meta.append(count, time);

    const meter = document.createElement('meter');
    meter.className = 'volume';
    meter.min = 0;
    meter.max = 1;
    meter.value = 0;
    meter.setAttribute('aria-label', platform.name + '的作品数，相对本次最多作品数');
    const message = document.createElement('div');
    message.className = 'platform-msg';
    message.dataset.role = 'message';

    main.append(titleRow, meta, meter, message);

    const actions = document.createElement('div');
    actions.className = 'platform-actions';
    const collectButton = document.createElement('button');
    collectButton.className = 'btn small';
    collectButton.dataset.action = 'collect';
    collectButton.textContent = '抓取';
    const openButton = document.createElement('button');
    openButton.className = 'btn small ghost';
    openButton.dataset.action = 'open';
    openButton.textContent = '打开';
    actions.append(collectButton, openButton);

    card.append(main, actions);
    container.appendChild(card);
    cards[platform.key] = { card, chip, count, time, message, meter, collectButton };
  }
}

function renderPlatforms(state) {
  const high = Math.max(1, ...Object.values(state.platforms || {}).map(s => s.count || 0));
  for (const platform of PLATFORM_LIST) {
    const refs = cards[platform.key];
    const summary = (state.platforms && state.platforms[platform.key]) || {};
    const job = (state.jobs && state.jobs[platform.key]) || { status: 'idle' };
    const count = summary.count || 0;
    const status = job.status === 'running' ? 'running' : (job.status === 'error' ? 'error' : (count ? 'done' : 'idle'));

    refs.chip.textContent = statusLabel(job.status, count);
    refs.chip.className = `chip ${status === 'idle' ? '' : status}`;
    refs.count.textContent = `${count} 条${(summary.extras || []).length ? ' + 账号数据' : ''}`;
    refs.meter.max = high;
    refs.meter.value = count;
    refs.meter.title = count + ' 条，四个平台中最多 ' + high + ' 条';
    refs.time.textContent = summary.collected_at ? `采集于 ${formatTime(summary.collected_at)}` : '未采集';

    const detail = job.message || (summary.account ? `账号：${summary.account}` : '');
    refs.message.textContent = job.status === 'done' && detail.startsWith('完成：') ? '' : detail;
    refs.card.classList.toggle('running', status === 'running');
    refs.message.className = `platform-msg${job.status === 'error' ? ' error' : ''}`;
    refs.collectButton.disabled = job.status === 'running' || !!state.busy;
  }

  document.getElementById('collectAll').disabled = !!state.busy;
  document.getElementById('busyDot').title = state.busy ? '采集中' : '空闲';
  document.getElementById('busyDot').className = `dot${state.busy ? ' running' : ''}`;
}

function renderPreview(preview) {
  const container = document.getElementById('previewTable');
  const meta = document.getElementById('previewMeta');
  container.textContent = '';

  if (!preview || !preview.items || !preview.items.length) {
    const empty = document.createElement('p');
    empty.className = 'empty';
    empty.textContent = '还没有采集数据';
    container.appendChild(empty);
    meta.textContent = '';
    return;
  }

  meta.textContent = `${preview.name} · 前 ${preview.items.length} 条`;

  const table = document.createElement('table');
  const thead = document.createElement('thead');
  const headRow = document.createElement('tr');
  for (const title of ['标题', '播放/阅读', '点赞', '发布']) {
    const th = document.createElement('th');
    th.textContent = title;
    headRow.appendChild(th);
  }
  thead.appendChild(headRow);

  const tbody = document.createElement('tbody');
  const sort = document.getElementById('sort').value;
  const items = [...preview.items];
  const result=document.createElement('p');result.textContent=diagnose(items);container.append(result)
  if (sort === 'views' || sort === 'likes') {
    items.sort((a, b) => Number(b.metrics?.[sort] ?? -1) - Number(a.metrics?.[sort] ?? -1));
  }
  for (const item of items) {
    const row = document.createElement('tr');
    const titleCell = document.createElement('td');
    titleCell.className = 'title';
    titleCell.textContent = item.title || '(无标题)';
    titleCell.title = item.title || '';
    const viewsCell = document.createElement('td');
    viewsCell.className = 'num';
    viewsCell.textContent = item.metrics && item.metrics.views != null ? item.metrics.views.toLocaleString('zh-CN') : '-';
    const likesCell = document.createElement('td');
    likesCell.className = 'num';
    likesCell.textContent = item.metrics && item.metrics.likes != null ? item.metrics.likes.toLocaleString('zh-CN') : '-';
    const dateCell = document.createElement('td');
    dateCell.textContent = item.published_at || '';
    row.append(titleCell, viewsCell, likesCell, dateCell);
    tbody.appendChild(row);
  }

  table.append(thead, tbody);
  container.appendChild(table);
}

function render(state) {
  latestState = state;
  renderPlatforms(state);
  renderPreview(state.preview);
  const exportHint = document.getElementById('exportHint');
  const total = Object.values(state.platforms || {}).reduce((sum, item) => sum + (item.count || 0), 0);
  document.getElementById('sort').disabled = !state.preview?.items?.length;
  exportHint.textContent = total ? `共 ${total} 条` : '';
}

async function refresh() {
  try {
    const state = await send({ type: 'CZ_GET_STATE' });
    if (state && !state.error) render(state);
  } catch (error) {
    // 后台尚未就绪时忽略，下一次轮询会恢复
  }
}

function showExportMessage(text, isError) {
  const node = document.getElementById('exportMsg');
  node.textContent = text;
  node.className = `message${isError ? ' error' : ''}`;
}

async function exportData(kind) {
  showExportMessage('正在生成文件…', false);
  const options = kind === 'json'
    ? { format: 'json' }
    : (kind === 'account' ? { format: 'account' } : (kind === 'agent' ? { format: 'agent' } : { format: 'csv', scope: kind }));

  try {
    const response = await send({ type: 'CZ_EXPORT', options });
    if (!response || !response.ok) throw new Error((response && response.error) || '导出失败');
    showExportMessage(`已下载：${response.files.join('、')}`, false);
  } catch (error) {
    showExportMessage(error.message, true);
  }
}

function bindEvents() {
  document.getElementById('sort').addEventListener('change', () => renderPreview(latestState?.preview));
  document.getElementById('collectAll').addEventListener('click', async () => {
    const button = document.getElementById('collectAll');
    button.disabled = true;
    button.textContent = '采集中…';
    try {
      await send({ type: 'CZ_COLLECT', platform: 'all' });
    } catch (error) {
      showExportMessage(error.message, true);
    }
    setTimeout(() => {
      button.textContent = '一键抓取全部平台';
      refresh();
    }, 800);
  });

  document.getElementById('platformList').addEventListener('click', async (event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    const action = target.dataset.action;
    if (!action) return;
    const card = target.closest('.platform');
    if (!card) return;
    const platform = card.dataset.platform;

    if (action === 'collect') {
      target.disabled = true;
      try {
        await send({ type: 'CZ_COLLECT', platform });
      } catch (error) {
        showExportMessage(error.message, true);
      }
      setTimeout(refresh, 600);
    }

    if (action === 'open') {
      try {
        await send({ type: 'CZ_OPEN', platform });
      } catch (error) {
        showExportMessage(error.message, true);
      }
    }
  });

  document.querySelector('.export-grid').addEventListener('click', (event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    const kind = target.dataset.export;
    if (!kind) return;
    exportData(kind);
  });
}

chrome.runtime.onMessage.addListener((message) => {
  if (!llDemo && message && message.type === 'CZ_STATE') refresh();
  return false;
});


const llKey='ll.sandbox.capture',llDemo=localStorage.getItem(llKey)!=='personal'
function llBar(reset,extra=''){
 const b=document.getElementById('ll-seed')||document.body.insertBefore(document.createElement('div'),document.body.firstChild)
 b.style.cssText='padding:10px;display:flex;gap:9px;flex-wrap:wrap;align-items:center;font:14px system-ui;position:relative;z-index:5;flex:none;grid-column:1/-1'
 b.innerHTML=(llDemo?'脱敏演示 · 修改仅保存在本机 <button type="button" id="ll-reset">恢复演示数据</button>':'个人空间')+'<button type="button" id="ll-mode">'+(llDemo?'使用我的数据':'体验演示数据')+'</button>'+(llDemo?extra:'')
 b.querySelector('#ll-mode').onclick=()=>{localStorage.setItem(llKey,llDemo?'personal':'demo');location.reload()}
 if(llDemo)b.querySelector('#ll-reset').onclick=async e=>{try{await reset();location.reload()}catch(err){e.target.textContent='恢复失败 · 重试'}}
}

buildPlatformCards();
llBar(()=>localStorage.removeItem(llKey+'.platform'))
if(llDemo){
 const records={"douyin": [{"title": "匿名作品 1", "published_at": "2026-12-14", "metrics": {"collects": 0, "comments": 0, "likes": 0, "shares": 0, "views": 0}}, {"title": "匿名作品 2", "published_at": "2026-12-13", "metrics": {"collects": 1, "comments": 1, "likes": 16, "shares": 3, "views": 836}}, {"title": "匿名作品 3", "published_at": "2026-12-13", "metrics": {"collects": 0, "comments": 0, "likes": 0, "shares": 0, "views": 0}}, {"title": "匿名作品 4", "published_at": "2026-12-13", "metrics": {"collects": 0, "comments": 0, "likes": 3, "shares": 0, "views": 97}}, {"title": "匿名作品 5", "published_at": "2026-12-08", "metrics": {"collects": 0, "comments": 0, "likes": 2, "shares": 0, "views": 27}}, {"title": "匿名作品 6", "published_at": "2026-12-04", "metrics": {"collects": 0, "comments": 0, "likes": 0, "shares": 0, "views": 0}}, {"title": "匿名作品 7", "published_at": "2026-12-03", "metrics": {"collects": 0, "comments": 0, "likes": 0, "shares": 0, "views": 0}}, {"title": "匿名作品 8", "published_at": "2026-12-03", "metrics": {"collects": 10, "comments": 0, "likes": 15, "shares": 2, "views": 0}}, {"title": "匿名作品 9", "published_at": "2026-12-03", "metrics": {"collects": 3, "comments": 0, "likes": 3, "shares": 0, "views": 0}}, {"title": "匿名作品 10", "published_at": "2026-11-30", "metrics": {"collects": 0, "comments": 1, "likes": 0, "shares": 0, "views": 0}}, {"title": "匿名作品 11", "published_at": "2026-11-25", "metrics": {"collects": 0, "comments": 0, "likes": 1, "shares": 0, "views": 0}}, {"title": "匿名作品 12", "published_at": "2026-11-22", "metrics": {"collects": 0, "comments": 0, "likes": 2, "shares": 0, "views": 0}}, {"title": "匿名作品 13", "published_at": "2026-11-15", "metrics": {"collects": 0, "comments": 0, "likes": 2, "shares": 0, "views": 38}}, {"title": "匿名作品 14", "published_at": "2026-11-04", "metrics": {"collects": 0, "comments": 0, "likes": 0, "shares": 0, "views": 0}}, {"title": "匿名作品 15", "published_at": "2026-10-31", "metrics": {"collects": 0, "comments": 0, "likes": 2, "shares": 0, "views": 117}}, {"title": "匿名作品 16", "published_at": "2026-10-28", "metrics": {"collects": 1, "comments": 0, "likes": 1, "shares": 0, "views": 0}}, {"title": "匿名作品 17", "published_at": "2026-10-28", "metrics": {"collects": 0, "comments": 0, "likes": 1, "shares": 0, "views": 0}}, {"title": "匿名作品 18", "published_at": "2026-10-16", "metrics": {"collects": 5, "comments": 0, "likes": 7, "shares": 1, "views": 0}}, {"title": "匿名作品 19", "published_at": "2026-09-25", "metrics": {"collects": 0, "comments": 0, "likes": 0, "shares": 0, "views": 0}}, {"title": "匿名作品 20", "published_at": "2026-09-23", "metrics": {"collects": 0, "comments": 2, "likes": 6, "shares": 0, "views": 335}}, {"title": "匿名作品 21", "published_at": "2026-09-22", "metrics": {"collects": 0, "comments": 1, "likes": 0, "shares": 0, "views": 147}}, {"title": "匿名作品 22", "published_at": "2026-09-20", "metrics": {"collects": 3, "comments": 0, "likes": 7, "shares": 0, "views": 471}}, {"title": "匿名作品 23", "published_at": "2026-09-18", "metrics": {"collects": 1, "comments": 0, "likes": 1, "shares": 0, "views": 138}}, {"title": "匿名作品 24", "published_at": "2026-09-16", "metrics": {"collects": 0, "comments": 0, "likes": 0, "shares": 0, "views": 80}}, {"title": "匿名作品 25", "published_at": "2026-09-14", "metrics": {"collects": 2, "comments": 0, "likes": 19, "shares": 4, "views": 647}}, {"title": "匿名作品 26", "published_at": "2026-08-21", "metrics": {"collects": 5, "comments": 18, "likes": 390, "shares": 1, "views": 3154}}, {"title": "匿名作品 27", "published_at": "2026-08-19", "metrics": {"collects": 1, "comments": 0, "likes": 1, "shares": 0, "views": 82}}, {"title": "匿名作品 28", "published_at": "2026-08-18", "metrics": {"collects": 0, "comments": 0, "likes": 4, "shares": 0, "views": 292}}, {"title": "匿名作品 29", "published_at": "2026-08-15", "metrics": {"collects": 0, "comments": 0, "likes": 1, "shares": 0, "views": 0}}, {"title": "匿名作品 30", "published_at": "2026-08-14", "metrics": {"collects": 0, "comments": 2, "likes": 3, "shares": 4, "views": 488}}, {"title": "匿名作品 31", "published_at": "2024-08-05", "metrics": {"collects": 10, "comments": 0, "likes": 15, "shares": 2, "views": 8779}}, {"title": "匿名作品 32", "published_at": "2024-07-31", "metrics": {"collects": 0, "comments": 0, "likes": 3, "shares": 0, "views": 129}}, {"title": "匿名作品 33", "published_at": "2024-07-31", "metrics": {"collects": 0, "comments": 0, "likes": 4, "shares": 0, "views": 196}}, {"title": "匿名作品 34", "published_at": "2024-02-14", "metrics": {"collects": 1, "comments": 0, "likes": 8, "shares": 0, "views": 0}}, {"title": "匿名作品 35", "published_at": "2024-02-12", "metrics": {"collects": 0, "comments": 2, "likes": 1, "shares": 0, "views": 0}}, {"title": "匿名作品 36", "published_at": "2024-02-07", "metrics": {"collects": 2, "comments": 1, "likes": 13, "shares": 0, "views": 0}}, {"title": "匿名作品 37", "published_at": "2023-11-23", "metrics": {"collects": 0, "comments": 2, "likes": 3, "shares": 0, "views": 0}}, {"title": "匿名作品 38", "published_at": "2023-10-24", "metrics": {"collects": 0, "comments": 2, "likes": 4, "shares": 0, "views": 0}}, {"title": "匿名作品 39", "published_at": "2023-09-22", "metrics": {"collects": 0, "comments": 0, "likes": 3, "shares": 0, "views": 0}}, {"title": "匿名作品 40", "published_at": "2023-09-15", "metrics": {"collects": 0, "comments": 0, "likes": 2, "shares": 0, "views": 0}}, {"title": "匿名作品 41", "published_at": "2023-09-11", "metrics": {"collects": 0, "comments": 1, "likes": 0, "shares": 1, "views": 0}}, {"title": "匿名作品 42", "published_at": "2023-09-04", "metrics": {"collects": 0, "comments": 2, "likes": 8, "shares": 0, "views": 0}}, {"title": "匿名作品 43", "published_at": "2023-09-01", "metrics": {"collects": 0, "comments": 0, "likes": 0, "shares": 0, "views": 0}}, {"title": "匿名作品 44", "published_at": "2023-08-31", "metrics": {"collects": 0, "comments": 0, "likes": 1, "shares": 0, "views": 0}}, {"title": "匿名作品 45", "published_at": "2023-08-26", "metrics": {"collects": 0, "comments": 0, "likes": 1, "shares": 0, "views": 0}}, {"title": "匿名作品 46", "published_at": "2023-08-25", "metrics": {"collects": 0, "comments": 0, "likes": 1, "shares": 0, "views": 0}}, {"title": "匿名作品 47", "published_at": "2023-08-14", "metrics": {"collects": 0, "comments": 0, "likes": 0, "shares": 0, "views": 0}}, {"title": "匿名作品 48", "published_at": "2023-08-14", "metrics": {"collects": 0, "comments": 0, "likes": 1, "shares": 0, "views": 0}}, {"title": "匿名作品 49", "published_at": "2023-08-07", "metrics": {"collects": 0, "comments": 0, "likes": 10, "shares": 0, "views": 0}}, {"title": "匿名作品 50", "published_at": "2023-07-18", "metrics": {"collects": 0, "comments": 0, "likes": 0, "shares": 0, "views": 0}}, {"title": "匿名作品 51", "published_at": "2021-05-10", "metrics": {"collects": 0, "comments": 0, "likes": 1, "shares": 0, "views": 0}}, {"title": "匿名作品 52", "published_at": "2021-05-06", "metrics": {"collects": 0, "comments": 0, "likes": 0, "shares": 0, "views": 0}}, {"title": "匿名作品 53", "published_at": "2021-05-04", "metrics": {"collects": 0, "comments": 0, "likes": 0, "shares": 0, "views": 0}}, {"title": "匿名作品 54", "published_at": "2018-10-27", "metrics": {"collects": 0, "comments": 1, "likes": 2, "shares": 0, "views": 0}}, {"title": "匿名作品 55", "published_at": "2018-09-04", "metrics": {"collects": 0, "comments": 0, "likes": 2, "shares": 1, "views": 0}}], "channels": [{"title": "匿名作品 1", "published_at": "2026-12-14", "metrics": {"collects": 0, "comments": 0, "likes": 0, "shares": 0, "views": 0}}, {"title": "匿名作品 2", "published_at": "2026-12-13", "metrics": {"avg_play_sec": 24.2, "collects": 3, "comments": 0, "completion_rate": 24.01, "likes": 1, "shares": 9, "views": 937}}, {"title": "匿名作品 3", "published_at": "2026-12-13", "metrics": {"avg_play_sec": 19.9, "collects": 7, "comments": 1, "completion_rate": 4.04, "likes": 2, "shares": 17, "views": 545}}, {"title": "匿名作品 4", "published_at": "2026-12-08", "metrics": {"avg_play_sec": 11.2, "collects": 3, "comments": 0, "completion_rate": 4.26, "likes": 1, "shares": 10, "views": 305}}, {"title": "匿名作品 5", "published_at": "2026-11-30", "metrics": {"avg_play_sec": 15.9, "collects": 7, "comments": 1, "completion_rate": 26.83, "likes": 0, "shares": 0, "views": 876}}, {"title": "匿名作品 6", "published_at": "2026-11-25", "metrics": {"avg_play_sec": 25.2, "collects": 8, "comments": 5, "completion_rate": 6.5, "likes": 2, "shares": 18, "views": 1230}}, {"title": "匿名作品 7", "published_at": "2026-11-22", "metrics": {"avg_play_sec": 11.5, "collects": 0, "comments": 0, "completion_rate": 2.62, "likes": 0, "shares": 0, "views": 382}}, {"title": "匿名作品 8", "published_at": "2026-11-15", "metrics": {"avg_play_sec": 24, "collects": 14, "comments": 1, "completion_rate": 7.97, "likes": 4, "shares": 11, "views": 941}}, {"title": "匿名作品 9", "published_at": "2026-11-04", "metrics": {"avg_play_sec": 3.8, "collects": 0, "comments": 0, "completion_rate": 0, "likes": 0, "shares": 0, "views": 199}}, {"title": "匿名作品 10", "published_at": "2026-10-31", "metrics": {"avg_play_sec": 11.5, "collects": 11, "comments": 5, "completion_rate": 12.84, "likes": 3, "shares": 16, "views": 857}}, {"title": "匿名作品 11", "published_at": "2026-10-27", "metrics": {"avg_play_sec": 2.9, "collects": 0, "comments": 0, "completion_rate": 0.31, "likes": 0, "shares": 0, "views": 327}}, {"title": "匿名作品 12", "published_at": "2026-10-16", "metrics": {"avg_play_sec": 21.4, "collects": 12, "comments": 3, "completion_rate": 0.71, "likes": 6, "shares": 13, "views": 983}}, {"title": "匿名作品 13", "published_at": "2026-09-25", "metrics": {"avg_play_sec": 52.5, "collects": 56, "comments": 22, "completion_rate": 15.69, "likes": 21, "shares": 7, "views": 4937}}, {"title": "匿名作品 14", "published_at": "2026-09-23", "metrics": {"avg_play_sec": 5.2, "collects": 14, "comments": 10, "completion_rate": 36, "likes": 5, "shares": 7, "views": 2511}}, {"title": "匿名作品 15", "published_at": "2026-09-22", "metrics": {"avg_play_sec": 22.8, "collects": 16, "comments": 0, "completion_rate": 1.71, "likes": 6, "shares": 1, "views": 760}}, {"title": "匿名作品 16", "published_at": "2026-09-20", "metrics": {"avg_play_sec": 34, "collects": 41, "comments": 18, "completion_rate": 12.33, "likes": 16, "shares": 29, "views": 2312}}, {"title": "匿名作品 17", "published_at": "2026-09-18", "metrics": {"avg_play_sec": 21, "collects": 16, "comments": 14, "completion_rate": 7.95, "likes": 9, "shares": 6, "views": 1761}}, {"title": "匿名作品 18", "published_at": "2026-09-16", "metrics": {"avg_play_sec": 20.3, "collects": 21, "comments": 2, "completion_rate": 12.44, "likes": 14, "shares": 14, "views": 2002}}, {"title": "匿名作品 19", "published_at": "2026-09-14", "metrics": {"avg_play_sec": 25, "collects": 36, "comments": 17, "completion_rate": 11.83, "likes": 17, "shares": 25, "views": 2376}}, {"title": "匿名作品 20", "published_at": "2026-08-21", "metrics": {"avg_play_sec": 41.4, "collects": 35, "comments": 8, "completion_rate": 11.9, "likes": 21, "shares": 1, "views": 4732}}, {"title": "匿名作品 21", "published_at": "2026-08-19", "metrics": {"avg_play_sec": 11.6, "collects": 7, "comments": 0, "completion_rate": 3.56, "likes": 2, "shares": 0, "views": 450}}, {"title": "匿名作品 22", "published_at": "2026-08-18", "metrics": {"avg_play_sec": 17.2, "collects": 15, "comments": 5, "completion_rate": 4, "likes": 8, "shares": 5, "views": 1251}}, {"title": "匿名作品 23", "published_at": "2026-08-14", "metrics": {"avg_play_sec": 29.2, "collects": 181, "comments": 4, "completion_rate": 6.2, "likes": 123, "shares": 21, "views": 1659}}, {"title": "匿名作品 24", "published_at": "2026-08-07", "metrics": {"avg_play_sec": 47.6, "collects": 17, "comments": 9, "completion_rate": 8.28, "likes": 9, "shares": 5, "views": 1775}}, {"title": "匿名作品 25", "published_at": "2024-08-03", "metrics": {"avg_play_sec": 27.2, "collects": 8, "comments": 0, "completion_rate": 9.26, "likes": 9, "shares": 12, "views": 928}}, {"title": "匿名作品 26", "published_at": "2024-07-31", "metrics": {"avg_play_sec": 23.7, "collects": 42, "comments": 5, "completion_rate": 6.85, "likes": 18, "shares": 23, "views": 2541}}, {"title": "匿名作品 27", "published_at": "2024-07-30", "metrics": {"avg_play_sec": 26.1, "collects": 77, "comments": 19, "completion_rate": 12.9, "likes": 27, "shares": 46, "views": 3277}}], "xiaohongshu": [{"title": "匿名作品 1", "published_at": "2026-12-14", "metrics": {"collects": 0, "comments": 0, "likes": 1, "shares": 0, "views": 20}}, {"title": "匿名作品 2", "published_at": "2026-12-13", "metrics": {"collects": 1, "comments": 0, "likes": 9, "shares": 7, "views": 935}}, {"title": "匿名作品 3", "published_at": "2026-12-13", "metrics": {"collects": 0, "comments": 0, "likes": 0, "shares": 0, "views": 129}}, {"title": "匿名作品 4", "published_at": "2026-12-08", "metrics": {"collects": 0, "comments": 0, "likes": 0, "shares": 0, "views": 22}}, {"title": "匿名作品 5", "published_at": "2026-12-04", "metrics": {"collects": 0, "comments": 0, "likes": 0, "shares": 0, "views": 29}}, {"title": "匿名作品 6", "published_at": "2026-12-03", "metrics": {"collects": 0, "comments": 0, "likes": 1, "shares": 1, "views": 30}}, {"title": "匿名作品 7", "published_at": "2026-12-03", "metrics": {"collects": 0, "comments": 0, "likes": 0, "shares": 0, "views": 1}}, {"title": "匿名作品 8", "published_at": "2026-12-03", "metrics": {"collects": 2, "comments": 0, "likes": 2, "shares": 1, "views": 142}}, {"title": "匿名作品 9", "published_at": "2026-11-30", "metrics": {"collects": 2, "comments": 0, "likes": 2, "shares": 0, "views": 139}}, {"title": "匿名作品 10", "published_at": "2026-11-30", "metrics": {"collects": 0, "comments": 0, "likes": 0, "shares": 0, "views": 6}}, {"title": "匿名作品 11", "published_at": "2026-11-24", "metrics": {"collects": 7, "comments": 0, "likes": 3, "shares": 3, "views": 108}}, {"title": "匿名作品 12", "published_at": "2026-11-22", "metrics": {"collects": 0, "comments": 0, "likes": 1, "shares": 0, "views": 131}}, {"title": "匿名作品 13", "published_at": "2026-11-15", "metrics": {"collects": 1, "comments": 2, "likes": 3, "shares": 1, "views": 143}}, {"title": "匿名作品 14", "published_at": "2026-11-04", "metrics": {"collects": 0, "comments": 0, "likes": 4, "shares": 0, "views": 117}}, {"title": "匿名作品 15", "published_at": "2026-10-31", "metrics": {"collects": 0, "comments": 0, "likes": 0, "shares": 0, "views": 140}}, {"title": "匿名作品 16", "published_at": "2026-10-28", "metrics": {"collects": 0, "comments": 0, "likes": 0, "shares": 0, "views": 2}}, {"title": "匿名作品 17", "published_at": "2026-09-25", "metrics": {"collects": 1, "comments": 115, "likes": 29, "shares": 0, "views": 3066}}, {"title": "匿名作品 18", "published_at": "2026-09-24", "metrics": {"collects": 0, "comments": 0, "likes": 0, "shares": 0, "views": 4}}, {"title": "匿名作品 19", "published_at": "2026-09-23", "metrics": {"collects": 0, "comments": 0, "likes": 1, "shares": 0, "views": 123}}, {"title": "匿名作品 20", "published_at": "2026-09-22", "metrics": {"collects": 0, "comments": 0, "likes": 2, "shares": 0, "views": 137}}, {"title": "匿名作品 21", "published_at": "2026-09-20", "metrics": {"collects": 0, "comments": 0, "likes": 0, "shares": 0, "views": 1}}, {"title": "匿名作品 22", "published_at": "2026-09-18", "metrics": {"collects": 2, "comments": 0, "likes": 4, "shares": 0, "views": 177}}, {"title": "匿名作品 23", "published_at": "2026-09-16", "metrics": {"collects": 1, "comments": 0, "likes": 3, "shares": 0, "views": 125}}, {"title": "匿名作品 24", "published_at": "2026-09-14", "metrics": {"collects": 0, "comments": 0, "likes": 1, "shares": 0, "views": 169}}, {"title": "匿名作品 25", "published_at": "2026-08-21", "metrics": {"collects": 0, "comments": 0, "likes": 1, "shares": 0, "views": 18}}, {"title": "匿名作品 26", "published_at": "2026-08-19", "metrics": {"collects": 0, "comments": 0, "likes": 3, "shares": 0, "views": 139}}, {"title": "匿名作品 27", "published_at": "2026-08-18", "metrics": {"collects": 4, "comments": 1, "likes": 16, "shares": 2, "views": 609}}, {"title": "匿名作品 28", "published_at": "2026-08-14", "metrics": {"collects": 0, "comments": 0, "likes": 1, "shares": 0, "views": 83}}], "wechat_mp": [{"title": "匿名作品 1", "published_at": "2026-12-13", "metrics": {"comments": 0, "likes": 0, "shares": 5, "views": 107}}, {"title": "匿名作品 2", "published_at": "2026-12-04", "metrics": {"comments": 3, "likes": 9, "shares": 36, "views": 425}}, {"title": "匿名作品 3", "published_at": "2026-12-04", "metrics": {"comments": 0, "likes": 0, "shares": 1, "views": 1049}}, {"title": "匿名作品 4", "published_at": "2026-11-30", "metrics": {"comments": 0, "likes": 1, "shares": 0, "views": 19}}, {"title": "匿名作品 5", "published_at": "2026-11-30", "metrics": {"comments": 1, "likes": 0, "shares": 1, "views": 5}}, {"title": "匿名作品 6", "published_at": "2026-11-29", "metrics": {"comments": 0, "likes": 0, "shares": 1, "views": 29}}, {"title": "匿名作品 7", "published_at": "2026-11-29", "metrics": {"comments": 0, "likes": 1, "shares": 13, "views": 156}}, {"title": "匿名作品 8", "published_at": "2026-11-14", "metrics": {"comments": 0, "likes": 1, "shares": 1, "views": 150}}, {"title": "匿名作品 9", "published_at": "2026-11-02", "metrics": {"comments": 1, "likes": 1, "shares": 0, "views": 105}}, {"title": "匿名作品 10", "published_at": "2026-10-28", "metrics": {"comments": 0, "likes": 0, "shares": 0, "views": 352}}, {"title": "匿名作品 11", "published_at": "2026-10-27", "metrics": {"comments": 0, "likes": 0, "shares": 6, "views": 159}}, {"title": "匿名作品 12", "published_at": "2026-10-12", "metrics": {"comments": 1, "likes": 1, "shares": 9, "views": 306}}, {"title": "匿名作品 13", "published_at": "2026-10-10", "metrics": {"comments": 1, "likes": 0, "shares": 7, "views": 685}}, {"title": "匿名作品 14", "published_at": "2026-10-07", "metrics": {"comments": 0, "likes": 0, "shares": 2, "views": 60}}, {"title": "匿名作品 15", "published_at": "2026-10-07", "metrics": {"comments": 0, "likes": 3, "shares": 13, "views": 187}}, {"title": "匿名作品 16", "published_at": "2026-10-06", "metrics": {"comments": 0, "likes": 0, "shares": 2, "views": 78}}, {"title": "匿名作品 17", "published_at": "2026-10-06", "metrics": {"comments": 0, "likes": 2, "shares": 9, "views": 193}}, {"title": "匿名作品 18", "published_at": "2026-09-22", "metrics": {"comments": 0, "likes": 0, "shares": 4, "views": 78}}, {"title": "匿名作品 19", "published_at": "2023-04-03", "metrics": {"comments": 4, "likes": 1, "shares": 9, "views": 3495}}, {"title": "匿名作品 20", "published_at": "2022-06-16", "metrics": {"comments": 0, "likes": 0, "shares": 6, "views": 476}}, {"title": "匿名作品 21", "published_at": "2022-06-15", "metrics": {"comments": 1, "likes": 0, "shares": 0, "views": 317}}, {"title": "匿名作品 22", "published_at": "2022-06-13", "metrics": {"comments": 0, "likes": 1, "shares": 0, "views": 311}}, {"title": "匿名作品 23", "published_at": "2022-05-12", "metrics": {"comments": 5, "likes": 7, "shares": 23, "views": 1994}}, {"title": "匿名作品 24", "published_at": "2022-04-26", "metrics": {"comments": 0, "likes": 0, "shares": 1, "views": 214}}, {"title": "匿名作品 25", "published_at": "2022-04-20", "metrics": {"comments": 0, "likes": 6, "shares": 7, "views": 854}}, {"title": "匿名作品 26", "published_at": "2022-04-11", "metrics": {"comments": 1, "likes": 4, "shares": 0, "views": 661}}, {"title": "匿名作品 27", "published_at": "2022-03-29", "metrics": {"comments": 1, "likes": 8, "shares": 6, "views": 880}}, {"title": "匿名作品 28", "published_at": "2022-03-29", "metrics": {"comments": 1, "likes": 0, "shares": 2, "views": 118}}, {"title": "匿名作品 29", "published_at": "2022-03-22", "metrics": {"comments": 0, "likes": 14, "shares": 4, "views": 1516}}, {"title": "匿名作品 30", "published_at": "2022-03-10", "metrics": {"comments": 0, "likes": 0, "shares": 0, "views": 361}}, {"title": "匿名作品 31", "published_at": "2022-03-10", "metrics": {"comments": 1, "likes": 3, "shares": 0, "views": 248}}, {"title": "匿名作品 32", "published_at": "2022-03-07", "metrics": {"comments": 0, "likes": 2, "shares": 2, "views": 337}}, {"title": "匿名作品 33", "published_at": "2022-03-07", "metrics": {"comments": 0, "likes": 0, "shares": 0, "views": 144}}, {"title": "匿名作品 34", "published_at": "2022-03-01", "metrics": {"comments": 0, "likes": 3, "shares": 0, "views": 366}}, {"title": "匿名作品 35", "published_at": "2021-11-25", "metrics": {"comments": 0, "likes": 0, "shares": 0, "views": 694}}, {"title": "匿名作品 36", "published_at": "2021-11-23", "metrics": {"comments": 0, "likes": 4, "shares": 0, "views": 468}}, {"title": "匿名作品 37", "published_at": "2021-11-09", "metrics": {"comments": 0, "likes": 3, "shares": 1, "views": 566}}, {"title": "匿名作品 38", "published_at": "2021-01-22", "metrics": {"comments": 1, "likes": 5, "shares": 13, "views": 1085}}, {"title": "匿名作品 39", "published_at": "2021-01-08", "metrics": {"comments": 2, "likes": 12, "shares": 6, "views": 1720}}, {"title": "匿名作品 40", "published_at": "2021-01-08", "metrics": {"comments": 0, "likes": 0, "shares": 1, "views": 155}}, {"title": "匿名作品 41", "published_at": "2020-12-24", "metrics": {"comments": 0, "likes": 7, "shares": 3, "views": 818}}, {"title": "匿名作品 42", "published_at": "2020-12-24", "metrics": {"comments": 0, "likes": 2, "shares": 2, "views": 266}}, {"title": "匿名作品 43", "published_at": "2020-12-11", "metrics": {"comments": 0, "likes": 9, "shares": 0, "views": 1845}}, {"title": "匿名作品 44", "published_at": "2017-07-13", "metrics": {"likes": 0, "shares": 0, "views": 1200}}, {"title": "匿名作品 45", "published_at": "2017-06-30", "metrics": {"likes": 0, "shares": 0, "views": 207}}, {"title": "匿名作品 46", "published_at": "2017-06-18", "metrics": {"likes": 0, "shares": 1, "views": 1319}}, {"title": "匿名作品 47", "published_at": "2017-02-27", "metrics": {"likes": 0, "shares": 0, "views": 1496}}, {"title": "匿名作品 48", "published_at": "2017-02-24", "metrics": {"likes": 0, "shares": 1, "views": 578}}, {"title": "匿名作品 49", "published_at": "2017-02-22", "metrics": {"likes": 0, "shares": 0, "views": 809}}, {"title": "匿名作品 50", "published_at": "2017-02-19", "metrics": {"likes": 0, "shares": 1, "views": 531}}, {"title": "匿名作品 51", "published_at": "2017-02-18", "metrics": {"likes": 1, "shares": 5, "views": 407}}, {"title": "匿名作品 52", "published_at": "2017-01-23", "metrics": {"likes": 7, "shares": 0, "views": 1675}}, {"title": "匿名作品 53", "published_at": "2016-11-28", "metrics": {"likes": 0, "shares": 0, "views": 1810}}, {"title": "匿名作品 54", "published_at": "2016-09-17", "metrics": {"likes": 0, "shares": 0, "views": 415}}, {"title": "匿名作品 55", "published_at": "2016-09-12", "metrics": {"likes": 0, "shares": 0, "views": 367}}, {"title": "匿名作品 56", "published_at": "2016-06-22", "metrics": {"likes": 0, "shares": 0, "views": 344}}, {"title": "匿名作品 57", "published_at": "2016-05-10", "metrics": {"likes": 0, "shares": 0, "views": 284}}, {"title": "匿名作品 58", "published_at": "2016-04-27", "metrics": {"likes": 0, "shares": 0, "views": 514}}, {"title": "匿名作品 59", "published_at": "2016-04-18", "metrics": {"likes": 3, "shares": 1, "views": 1230}}]}
 const platforms=Object.fromEntries(PLATFORM_LIST.map(({key})=>[key,{count:records[key].length,account:'脱敏归档'}]))
 function pick(key){
  localStorage.setItem(llKey+'.platform',key)
  render({platforms,preview:{name:PLATFORM_LIST.find(p=>p.key===key).name,items:records[key]}})
  for(const p of PLATFORM_LIST){
   const b=cards[p.key].collectButton
   b.textContent='查看作品';b.onclick=()=>pick(p.key)
   cards[p.key].time.textContent='历史归档'
  }
 }
 document.querySelector('#collectAll').hidden=true
 document.querySelector('#sort').onchange=()=>renderPreview(latestState.preview)
 document.querySelectorAll('[data-export]').forEach(b=>{
  const type=b.dataset.export
  if(!['json','summary'].includes(type)){b.hidden=true;return}
  b.onclick=()=>{
   const rows=['平台,作品,日期,播放阅读,点赞,评论,分享,收藏']
   for(const p of PLATFORM_LIST)for(const a of records[p.key])rows.push([p.name,a.title,a.published_at,...['views','likes','comments','shares','collects'].map(k=>a.metrics[k])].join(','))
   const a=document.createElement('a')
   a.href=URL.createObjectURL(new Blob([type==='json'?JSON.stringify(records):'\ufeff'+rows.join('\r\n')]))
   a.download='脱敏作品.'+(type==='json'?'json':'csv');a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
  }
 })
 pick(localStorage.getItem(llKey+'.platform')||'douyin')
}else{
bindEvents();
refresh();
setInterval(() => {
  if (latestState && latestState.busy) refresh();
}, 2000);

}

;;(()=>{
const [id,steps,example]=["capture", ["在同一 Chrome 配置内登录有管理权限的创作者后台。", "先选一个平台采集，出现登录或验证提示时由本人完成。", "导出 JSON 文件，在刘量 · AI 图文运营工作台个人空间导入。"], "切换平台、排序、导出匿名作品。"]
const demo=localStorage.getItem('ll.sandbox.'+id)!=='personal'
const key='ll.guide.v3.'+id+(demo?'.example':'.own')
const root=document.getElementById('ll-seed')||document.body.prepend(document.createElement('section'))||document.body.firstChild
const box=document.createElement('section')
box.style.cssText='padding:12px;line-height:1.65;width:100%;box-sizing:border-box;flex-basis:100%;grid-column:1/-1;overflow-wrap:anywhere'
root.append(box)
function add(tag,text,click){
 const node=document.createElement(tag);node.textContent=text
 if(click){node.type='button';node.onclick=click;node.style.cssText='margin:5px;padding:6px 12px;cursor:pointer;border:1px solid #bbb;border-radius:6px;color:inherit;background:transparent'}
 box.append(node);return node
}
let step=Number(localStorage.getItem(key)||0)
function go(n){step=n;localStorage.setItem(key,String(n));draw()}
function draw(){
 box.replaceChildren()
 if(step>=steps.length){add('button','重新查看接入指南',()=>go(0));return}
 add('strong',demo?'演示空间 · '+example:'接入我的数据 · '+(step+1)+' / '+steps.length)
 if(demo)add('button','切换到个人空间',()=>document.getElementById('ll-mode')?.click())
 else{
 add('p',steps[step])
 if(step)add('button','上一步',()=>go(step-1))
 add('button',step===steps.length-1?'完成阅读':'下一步',()=>go(step+1))
 }
 add('button','收起指南',()=>go(steps.length))
 const a=add('a','联系刘量定制接入');a.href='https://llmseeding.cn/';a.target='_blank';a.rel='noopener noreferrer'
}
draw()

if(demo){
 const {report:r,separatePost:p,recommendation,scope}={"report": {"start": "2026-11-13", "end": "2026-12-12", "exposure": 5085, "views": 785, "ctr": 5.8, "avgSeconds": 23.2, "likes": 14, "comments": 3, "saves": 13, "shares": 11, "published": 11}, "separatePost": {"date": "2026-11-24", "asOf": "2026-12-09", "ctr": 7.9, "ctrMedian": 20.1, "interaction": 13.1, "interactionMedian": 5.1}, "recommendation": "这篇图文的互动率高于同类中位数，封面点击率偏低。下次保留正文结构，先测试更具体的封面问题。", "scope": "诊断是同一工作台的历史账号数据。图文工坊草稿晚于诊断周期，不能把历史表现归因给这篇草稿。"}
 add('button','复盘自有账号',e=>{
 e.target.disabled=true
 add('p',r.start+' 至 '+r.end+' · 曝光 '+r.exposure+' · 阅读 '+r.views+' · 封面点击率 '+r.ctr+'%')
 add('p',p.date+' 单篇 · 互动率 '+p.interaction+'%（同类 '+p.interactionMedian+'%） · 封面点击率 '+p.ctr+'%（同类 '+p.ctrMedian+'%）')
 add('p',recommendation+scope)
 
 })
}

})()


function diagnose(rows){
 const metrics=rows.filter(r=>Number.isFinite(r.metrics?.views)&&r.metrics.views>0)
 const rates=metrics.filter(r=>Number.isFinite(r.metrics.likes))
 const median=xs=>{xs.sort((a,b)=>a-b);return (xs[Math.floor(xs.length/2)]+xs[Math.floor((xs.length-1)/2)])/2}
 if(metrics.length<3)return '有播放或阅读数据的作品不足 3 条，暂不作判断。'
 const m=median(metrics.map(r=>r.metrics.views))
 if(rates.length<3)return '播放或阅读中位数 '+m+'，点赞数据不足。'
 const rate=r=>100*r.metrics.likes/r.metrics.views
 const mid=median(rates.map(rate))
 const focus=rates.filter(r=>r.metrics.views<m&&rate(r)>mid).sort((a,b)=>b.metrics.views-a.metrics.views)[0]
 return '同平台样本 '+metrics.length+' 条 · 播放或阅读中位数 '+m+' · 点赞率中位数 '+mid.toFixed(2)+'%。'+(focus?'《'+focus.title+'》点赞率 '+rate(focus).toFixed(2)+'%，但触达低于中位数。下轮保留内容方向，对照测试标题和封面。':'暂未发现低触达且高点赞率的作品。')+' 仅比较本次样本，不代表因果。'
}

window.addEventListener('load',()=>{
;(()=>{
 const id='capture'
 const target=document.querySelector('#ll-seed')
 if(!target||llDemo)return
 const key='ll.personal.preferences.v1.'+id
 const labels={brand:'品牌或门店名称',audience:'目标客户',voice:'内容风格',region:'服务区域',topic:'重点选题',competitor:'竞争品牌'}
 const section=document.createElement('section')
 target.after(section)
 function add(type,title){const e=document.createElement(type);e.textContent=title;section.append(e);return e}
 function action(title,fn){const b=add('button',title);b.type='button';b.onclick=fn}
 const fields={}
 add('strong','跨工作台共享配置 · 仅个人空间')
 const status=add('p','只共享勾选字段。下载后在其他工作台导入同一份 JSON，请勿填写密码、密钥或客户联系方式。')
 for(const [k,v] of Object.entries(labels)){
  const check=add('input','');check.type='checkbox';check.setAttribute('aria-label','共享'+v)
  const input=add('input','');input.placeholder=v;input.maxLength=120;input.setAttribute('aria-label',v)
  fields[k]={check,input}
 }
 function apply(d){
  for(const [k,f] of Object.entries(fields))f.input.value=typeof d[k]==='string'?d[k].slice(0,120):''
 }
 function collect(share=false){return Object.fromEntries(Object.entries(fields).filter(([,f])=>!share||f.check.checked).map(([k,f])=>[k,f.input.value.trim()]))}
 apply(JSON.parse(localStorage.getItem(key)||'{}'))
 function save(){localStorage.setItem(key,JSON.stringify(collect()));status.textContent='已保存到当前工作台。'}
 action('保存本机配置',save)
 action('导出选中字段',()=>{
  const data=collect(true);if(!Object.keys(data).length){status.textContent='请先勾选允许共享的字段';return}
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({schema:'ll.preferences.1',data})],{type:'application/json'}));a.download='刘量-共享配置.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)
 })
 const file=add('input','');file.type='file';file.accept='.json';file.setAttribute('aria-label','导入共享配置')
 file.onchange=async()=>{try{
  const f=file.files[0];if(!f||f.size>8192)throw Error()
  const obj=JSON.parse(await f.text());if(obj.schema!=='ll.preferences.1')throw Error()
  apply({...collect(),...obj.data});status.textContent='已填入配置，请核对后保存。'
 }catch{status.textContent='请选择工作台导出的共享配置 JSON'}}
 action('用于当前任务',()=>{
  const d=collect(),desc=Object.keys(d).filter(k=>d[k]).map(k=>labels[k]+' · '+d[k]).join('\n')
  const el=document.querySelector(({tw:'#topic',brand:'#brand',cutskills:'#brief',red:'#query',jx:'#q',edit:'#source',yx:'textarea'})[id]||'#ll-unused')
  if(!el){status.textContent='进入对应编辑区后可手动复制以下内容。';const t=add('textarea',desc);t.select();return}
  const val=id==='brand'?d.brand: ['tw','red','jx'].includes(id)?d.topic||d.brand:desc
  if(!val)return
  if(el.value&&id!=='cutskills'){status.textContent='当前输入框有内容，已保留原文。';return}
  const setter=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value')?.set
  setter.call(el,(el.value?el.value+'\n':'')+val);el.dispatchEvent(new Event('input',{bubbles:true}));el.focus()
 })
 action('清除本机配置',()=>{localStorage.removeItem(key);apply({});status.textContent='已清除当前工作台配置。'})
})()

})
