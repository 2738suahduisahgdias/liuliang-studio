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
  if (message && message.type === 'CZ_STATE') refresh();
  return false;
});

buildPlatformCards();
bindEvents();
refresh();
setInterval(() => {
  if (latestState && latestState.busy) refresh();
}, 2000);
