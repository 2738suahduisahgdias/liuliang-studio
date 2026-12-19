'use strict';

const PLATFORMS = {
  douyin: {
    name: '抖音',
    url: 'https://creator.douyin.com/creator-micro/content/manage',
    pattern: 'https://creator.douyin.com/*'
  },
  channels: {
    name: '视频号',
    url: 'https://channels.weixin.qq.com/platform/post/list',
    pattern: 'https://channels.weixin.qq.com/*'
  },
  xiaohongshu: {
    name: '小红书',
    url: 'https://creator.xiaohongshu.com/new/note-manager',
    pattern: 'https://creator.xiaohongshu.com/*'
  },
  wechat_mp: {
    name: '公众号',
    url: 'https://mp.weixin.qq.com/',
    pattern: 'https://mp.weixin.qq.com/*'
  }
};

const CSV_COLUMNS = [
  ['平台', (row) => row.platform_name],
  ['作品ID', (row) => row.id],
  ['标题', (row) => row.title],
  ['正文/描述', (row) => row.desc],
  ['链接', (row) => row.url],
  ['封面', (row) => row.cover],
  ['发布时间', (row) => row.published_at],
  ['时长(秒)', (row) => row.duration_sec],
  ['类型', (row) => row.type],
  ['可见性', (row) => row.visibility],
  ['状态', (row) => row.status],
  ['播放/阅读', (row) => pick(row, 'views')],
  ['点赞', (row) => pick(row, 'likes')],
  ['评论', (row) => pick(row, 'comments')],
  ['分享/转发', (row) => pick(row, 'shares')],
  ['收藏', (row) => pick(row, 'collects')],
  ['涨粉', (row) => pick(row, 'followers_gained')],
  ['完播率(%)', (row) => pick(row, 'completion_rate')],
  ['平均播放时长(秒)', (row) => pick(row, 'avg_play_sec')],
  ['快速划走率(%)', (row) => pick(row, 'fast_flip_rate')],
  ['在看', (row) => row.extra && row.extra.wow != null ? row.extra.wow : ''],
  ['赞赏(元)', (row) => row.extra && row.extra.reward_money != null ? row.extra.reward_money : ''],
  ['转载数', (row) => row.extra && row.extra.reprint_num != null ? row.extra.reprint_num : ''],
  ['话题标签', (row) => (row.tags || []).join(' ')],
  ['采集时间', (row) => row.collected_at]
];

const jobs = {};
const pending = new Map();
let queueRunning = false;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function pick(row, key) {
  const value = row.metrics ? row.metrics[key] : null;
  return value == null ? '' : value;
}

// Do not persist or export platform authentication fields or signed query strings.
function stripCredentials(value) {
  return JSON.parse(JSON.stringify(value, (key, item) => {
    if (/^(?:(?:access|refresh|xsec|auth|session|csrf|xsrf)[_-]?)?token$|^(?:authorization|cookies?|set-cookie|sessionid|password|secret|api[_-]?key)$/i.test(key)) return undefined;
    if (typeof item !== 'string') return item;
    return item.replace(/([?&](?:(?:access|refresh|xsec|auth|session|csrf|xsrf)[_-]?)?token|[?&](?:auth|auth_key|signature|sessionid|key|pass_ticket|ticket|sign|sig))=[^&#\s"']+/gi, '$1=');
  }));
}

async function getDatasets() {
  const stored = await chrome.storage.local.get('cz_datasets');
  return stripCredentials(stored.cz_datasets || {});
}

async function saveDataset(platform, dataset) {
  const datasets = await getDatasets();
  datasets[platform] = stripCredentials(dataset);
  await chrome.storage.local.set({ cz_datasets: datasets });
  return datasets;
}

async function getStoredJobs() {
  const stored = await chrome.storage.local.get('cz_jobs');
  return stored.cz_jobs || {};
}

async function persistJobs() {
  await chrome.storage.local.set({ cz_jobs: stripCredentials(jobs) });
}

function updateJob(platform, patch) {
  jobs[platform] = Object.assign({
    status: 'idle',
    message: '',
    count: 0,
    updated_at: ''
  }, jobs[platform] || {}, patch, { updated_at: new Date().toISOString() });
  persistJobs();
  broadcast();
}

function broadcast() {
  chrome.runtime.sendMessage({ type: 'CZ_STATE' }, () => {
    void chrome.runtime.lastError;
  });
}

async function getState() {
  const datasets = await getDatasets();
  const storedJobs = await getStoredJobs();
  const summary = {};
  let latestPlatform = null;

  for (const platform of Object.keys(PLATFORMS)) {
    const dataset = datasets[platform];
    summary[platform] = {
      name: PLATFORMS[platform].name,
      count: dataset && Array.isArray(dataset.items) ? dataset.items.length : 0,
      account: dataset && dataset.account ? dataset.account.name : '',
      collected_at: dataset ? dataset.collected_at : '',
      note: dataset ? dataset.note : null,
      extras: dataset && dataset.extras ? Object.keys(dataset.extras) : []
    };
    if (dataset && (!latestPlatform || (dataset.collected_at || '') > (datasets[latestPlatform].collected_at || ''))) {
      latestPlatform = platform;
    }
  }

  const preview = latestPlatform && datasets[latestPlatform]
    ? {
      platform: latestPlatform,
      name: PLATFORMS[latestPlatform].name,
      items: datasets[latestPlatform].items.slice(0, 10)
    }
    : null;

  return {
    platforms: summary,
    jobs: Object.assign({}, storedJobs, jobs),
    preview,
    busy: queueRunning
  };
}

async function ensureTab(platform) {
  const config = PLATFORMS[platform];
  if (!config) throw new Error(`未知平台：${platform}`);

  const tabs = await chrome.tabs.query({ url: config.pattern });
  const existing = tabs.find((tab) => tab.id != null);

  if (!existing) {
    const created = await chrome.tabs.create({ url: config.url, active: false });
    return created.id;
  }

  let target = null;
  if (platform === 'wechat_mp') {
    const url = existing.url || '';
    if (!/[?&]token=/.test(url)) target = config.url;
  } else if (!(existing.url || '').startsWith(config.url)) {
    target = config.url;
  }

  if (target) {
    await chrome.tabs.update(existing.id, { url: target });
  }
  return existing.id;
}

async function waitTabComplete(tabId, timeoutMs) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    try {
      const tab = await chrome.tabs.get(tabId);
      if (tab.status === 'complete') return;
    } catch (error) {
      throw new Error('目标标签页已关闭');
    }
    await sleep(300);
  }
  throw new Error('页面加载超时');
}

async function waitMpToken(tabId) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < 10000) {
    const tab = await chrome.tabs.get(tabId);
    if (/[?&]token=/.test(tab.url || '')) return;
    await sleep(500);
  }
  throw new Error('公众号未登录或登录已过期，请先扫码登录后台');
}

async function sendCollect(tabId, requestId, platform) {
  let lastError = null;
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      const response = await chrome.tabs.sendMessage(tabId, {
        type: 'CZ_START_COLLECT',
        requestId,
        platform
      });
      if (response && response.ok) return;
    } catch (error) {
      lastError = error;
    }
    await sleep(500);
  }
  throw new Error(`采集脚本未就绪${lastError ? `（${lastError.message}）` : ''}，请刷新页面后重试`);
}

function waitForResult(requestId, timeoutMs) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(requestId);
      reject(new Error('采集超时，请检查网络或登录状态'));
    }, timeoutMs);

    pending.set(requestId, {
      resolve: (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      reject: (error) => {
        clearTimeout(timer);
        reject(error);
      }
    });
  });
}

async function createCollectTab(platform) {
  const tab = await chrome.tabs.create({ url: PLATFORMS[platform].url, active: false });
  return tab.id;
}

async function sendSnapshot(tabId, requestId, platform, kind) {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    try {
      const response = await chrome.tabs.sendMessage(tabId, {
        type: 'CZ_SNAPSHOT',
        requestId,
        platform,
        kind
      });
      if (response && response.ok) return;
    } catch (error) {
      // 页面脚本尚未注入，继续重试
    }
    await sleep(400);
  }
  throw new Error('页面脚本未就绪，无法读取数据');
}

function requestSnapshot(tabId, platform, kind) {
  const requestId = `snap-${platform}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(requestId);
      reject(new Error('读取页面数据超时'));
    }, 20000);
    pending.set(requestId, {
      resolve: (value) => { clearTimeout(timer); resolve(value); },
      reject: (error) => { clearTimeout(timer); reject(error); }
    });
    sendSnapshot(tabId, requestId, platform, kind).catch((error) => {
      pending.delete(requestId);
      clearTimeout(timer);
      reject(error);
    });
  });
}

function snapshotTargets(platform, token) {
  if (platform === 'xiaohongshu') {
    return [
      { key: 'account_overview', kind: 'xhs_datacenter', url: 'https://creator.xiaohongshu.com/statistics/account/v2' },
      { key: 'content_analysis', kind: 'xhs_datacenter', url: 'https://creator.xiaohongshu.com/statistics/data-analysis' },
      { key: 'fans', kind: 'xhs_datacenter', url: 'https://creator.xiaohongshu.com/statistics/fans-data' }
    ];
  }
  if (platform === 'wechat_mp') {
    const base = 'https://mp.weixin.qq.com';
    return [
      { key: 'growth', kind: 'mp_growth', url: `${base}/misc/useranalysis?&token=${token}&lang=zh_CN` },
      { key: 'content_analysis', kind: 'mp_content', url: `${base}/misc/appmsganalysis?action=report&type=daily_v2&token=${token}&lang=zh_CN` },
      { key: 'regular_readers', kind: 'mp_regular', url: `${base}/misc/useranalysis?action=activity_analysis_page&attr_type=4&token=${token}&lang=zh_CN` }
    ];
  }
  return [];
}

async function collectSnapshots(tabId, platform) {
  let token = '';
  if (platform === 'wechat_mp') {
    const tab = await chrome.tabs.get(tabId);
    const match = (tab.url || '').match(/[?&]token=(\d+)/);
    token = match ? match[1] : '';
    if (!token) throw new Error('公众号 token 缺失，无法读取分析页');
  }

  const targets = snapshotTargets(platform, token);
  const result = {};
  for (const target of targets) {
    try {
      await chrome.tabs.update(tabId, { url: target.url });
      await waitTabComplete(tabId, 30000);
      await sleep(platform === 'wechat_mp' ? 2500 : 2000);
      result[target.key] = await requestSnapshot(tabId, platform, target.kind);
    } catch (error) {
      result[target.key] = { error: (error && error.message) || String(error) };
    }
  }
  return result;
}

async function runPlatform(platform) {
  const config = PLATFORMS[platform];
  updateJob(platform, { status: 'running', message: '打开后台页面…', count: 0 });

  let tabId = null;
  try {
    tabId = await createCollectTab(platform);
    try {
      await waitTabComplete(tabId, 45000);
    } catch (error) {
      // 页面可能仍在加载，sendCollect 会继续等待页面脚本就绪
    }

    if (platform === 'wechat_mp') {
      await waitMpToken(tabId);
    }

    const requestId = `${platform}-${Date.now()}`;
    const resultPromise = waitForResult(requestId, 180000);
    updateJob(platform, { message: '连接页面脚本…' });
    await sendCollect(tabId, requestId, platform);
    const payload = await resultPromise;

    const extras = Object.assign({}, payload.extras || {});
    if (platform === 'xiaohongshu' || platform === 'wechat_mp') {
      updateJob(platform, { message: '读取账号与流量数据…' });
      try {
        const snapshots = await collectSnapshots(tabId, platform);
        Object.assign(extras, snapshots);
      } catch (error) {
        extras.snapshots_error = (error && error.message) || String(error);
      }
    }

    const dataset = {
      platform,
      platform_name: config.name,
      account: payload.account || { name: '', id: '' },
      items: (payload.items || []).map((item) => Object.assign({}, item, {
        platform,
        platform_name: config.name,
        collected_at: payload.collected_at || new Date().toISOString()
      })),
      extras,
      note: payload.note || {},
      collected_at: payload.collected_at || new Date().toISOString()
    };

    await saveDataset(platform, dataset);
    updateJob(platform, {
      status: 'done',
      message: `完成：${dataset.items.length} 条`,
      count: dataset.items.length
    });
    return dataset;
  } finally {
    if (tabId != null) {
      try {
        await chrome.tabs.remove(tabId);
      } catch (error) {
        // 标签页已关闭时忽略
      }
    }
  }
}

function startQueue(platforms) {
  if (queueRunning) return false;
  queueRunning = true;
  broadcast();

  (async () => {
    for (const platform of platforms) {
      try {
        await runPlatform(platform);
      } catch (error) {
        updateJob(platform, {
          status: 'error',
          message: (error && error.message) || String(error)
        });
      }
    }
    queueRunning = false;
    broadcast();
  })();

  return true;
}

function handlePageEvent(payload) {
  if (!payload || !payload.platform) return;
  const platform = payload.platform;

  if (payload.__cz === 'progress') {
    updateJob(platform, {
      status: 'running',
      message: payload.message || '',
      count: payload.count || 0
    });
    return;
  }

  if (payload.__cz === 'snapshot_result') {
    const snapshotEntry = pending.get(payload.requestId);
    if (snapshotEntry) {
      pending.delete(payload.requestId);
      if (payload.error) snapshotEntry.reject(new Error(payload.error));
      else snapshotEntry.resolve(payload.data);
    }
    return;
  }

  const entry = pending.get(payload.requestId);
  if (entry) {
    pending.delete(payload.requestId);
    if (payload.__cz === 'result') entry.resolve(payload);
    else entry.reject(new Error(payload.message || '采集失败'));
  }

  if (payload.__cz === 'error') {
    updateJob(platform, { status: 'error', message: payload.message || '采集失败' });
  }
}

function dateStamp() {
  const date = new Date();
  const pad = (value) => String(value).padStart(2, '0');
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
}

function csvCell(value) {
  let text = value == null ? '' : String(value);
  if (typeof value === 'string' && /^\s*[=+@-]/.test(text)) text = "'" + text;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function toCsv(rows) {
  const header = CSV_COLUMNS.map(([title]) => csvCell(title)).join(',');
  const body = rows.map((row) => CSV_COLUMNS.map(([, getter]) => csvCell(getter(row))).join(','));
  return [header].concat(body).join('\r\n');
}

const ACCOUNT_COLUMNS = [
  ['平台', (row) => row.platform_name],
  ['数据集', (row) => row.set_name],
  ['指标', (row) => row.path],
  ['值', (row) => row.value],
  ['采集时间', (row) => row.collected_at]
];

function flattenExtra(rows, platformName, setName, value, path, depth, context) {
  if (rows.length >= 8000 || depth > 8) return;
  if (value == null) return;

  if (Array.isArray(value)) {
    if (!value.length) return;
    const primitive = value.every((item) => item == null || typeof item !== 'object');
    if (primitive) {
      rows.push({
        platform_name: platformName,
        set_name: setName,
        path: `${path}`,
        value: value.join(' / '),
        collected_at: context.collected_at
      });
      return;
    }
    value.forEach((item, index) => {
      flattenExtra(rows, platformName, setName, item, `${path}[${index}]`, depth + 1, context);
    });
    return;
  }

  if (typeof value === 'object') {
    for (const key of Object.keys(value)) {
      flattenExtra(rows, platformName, setName, value[key], path ? `${path}.${key}` : key, depth + 1, context);
    }
    return;
  }

  rows.push({
    platform_name: platformName,
    set_name: setName,
    path,
    value,
    collected_at: context.collected_at
  });
}

function buildAccountRows(datasets) {
  const rows = [];
  for (const platform of Object.keys(PLATFORMS)) {
    const dataset = datasets[platform];
    if (!dataset || !dataset.extras) continue;
    for (const setName of Object.keys(dataset.extras)) {
      flattenExtra(rows, PLATFORMS[platform].name, setName, dataset.extras[setName], '', 0, dataset);
    }
  }
  return rows;
}

function toAccountCsv(rows) {
  const header = ACCOUNT_COLUMNS.map(([title]) => csvCell(title)).join(',');
  const body = rows.map((row) => ACCOUNT_COLUMNS.map(([, getter]) => csvCell(getter(row))).join(','));
  return [header].concat(body).join('\r\n');
}

async function downloadText(filename, text, mime, overwrite) {
  const url = `data:${mime};charset=utf-8,${encodeURIComponent(text)}`;
  await chrome.downloads.download({
    url,
    filename,
    saveAs: false,
    conflictAction: overwrite ? 'overwrite' : 'uniquify'
  });
}

async function exportData(options) {
  const format = options && options.format ? options.format : 'csv';
  const scope = options && options.scope ? options.scope : 'summary';
  const datasets = await getDatasets();
  const platforms = Object.keys(PLATFORMS).filter((platform) => {
    const dataset = datasets[platform];
    return dataset && Array.isArray(dataset.items) && dataset.items.length;
  });

  if (!platforms.length && format !== 'account') throw new Error('还没有可导出的数据，请先抓取');

  const stamp = dateStamp();
  const files = [];

  if (format === 'account') {
    const rows = buildAccountRows(datasets);
    if (!rows.length) throw new Error('还没有账号级数据，请先抓取');
    const filename = `账号数据_${stamp}.csv`;
    await downloadText(filename, `\ufeff${toAccountCsv(rows)}`, 'text/csv');
    files.push(filename);
    return { files };
  }

  if (format === 'agent') {
    const agentPlatforms = Object.keys(PLATFORMS).filter((platform) => datasets[platform]);
    if (!agentPlatforms.length) throw new Error('还没有可导出的数据，请先抓取');
    const payload = {
      schema_version: 1,
      exported_at: new Date().toISOString(),
      source: '全平台内容数据采集器',
      platforms: {}
    };
    for (const platform of agentPlatforms) payload.platforms[platform] = datasets[platform];

    const index = {
      schema_version: 1,
      exported_at: payload.exported_at,
      data_file: '内容数据_latest.json',
      platforms: Object.fromEntries(agentPlatforms.map((platform) => [platform, {
        name: PLATFORMS[platform].name,
        items: Array.isArray(datasets[platform].items) ? datasets[platform].items.length : 0,
        account: datasets[platform].account ? datasets[platform].account.name : '',
        collected_at: datasets[platform].collected_at,
        extras: Object.keys(datasets[platform].extras || {})
      }]))
    };

    const dataName = '公众号数据采集/内容数据_latest.json';
    const indexName = '公众号数据采集/index.json';
    await downloadText(dataName, JSON.stringify(payload), 'application/json', true);
    await downloadText(indexName, JSON.stringify(index), 'application/json', true);
    files.push(dataName, indexName);
    return { files, dir: 'Downloads/公众号数据采集' };
  }

  if (format === 'json') {
    const payload = {
      schema_version: 1,
      exported_at: new Date().toISOString(),
      source: '全平台内容数据采集器',
      platforms: {}
    };
    for (const platform of platforms) {
      payload.platforms[platform] = datasets[platform];
    }
    const filename = `内容数据_${stamp}.json`;
    await downloadText(filename, JSON.stringify(payload), 'application/json');
    files.push(filename);
    return { files };
  }

  if (scope === 'summary') {
    const rows = [];
    for (const platform of platforms) rows.push(...datasets[platform].items);
    const filename = `内容数据_汇总_${stamp}.csv`;
    await downloadText(filename, `\ufeff${toCsv(rows)}`, 'text/csv');
    files.push(filename);
    return { files };
  }

  for (const platform of platforms) {
    const dataset = datasets[platform];
    const filename = `内容数据_${PLATFORMS[platform].name}_${stamp}.csv`;
    await downloadText(filename, `\ufeff${toCsv(dataset.items)}`, 'text/csv');
    files.push(filename);
  }
  return { files };
}

async function openPlatform(platform) {
  const tabId = await ensureTab(platform);
  return { tabId };
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || !message.type) return false;

  if (message.type === 'CZ_PAGE_EVENT') {
    handlePageEvent(message.payload);
    return false;
  }

  if (message.type === 'CZ_GET_STATE') {
    getState().then(sendResponse).catch((error) => sendResponse({ error: error.message }));
    return true;
  }

  if (message.type === 'CZ_COLLECT') {
    const platforms = message.platform === 'all'
      ? Object.keys(PLATFORMS)
      : [message.platform].filter((platform) => PLATFORMS[platform]);
    if (!platforms.length) {
      sendResponse({ ok: false, error: '未知平台' });
      return false;
    }
    const started = startQueue(platforms);
    sendResponse({ ok: started, busy: !started });
    return false;
  }

  if (message.type === 'CZ_EXPORT') {
    exportData(message.options || {}).then((result) => {
      sendResponse({ ok: true, files: result.files });
    }).catch((error) => {
      sendResponse({ ok: false, error: error.message });
    });
    return true;
  }

  if (message.type === 'CZ_OPEN') {
    openPlatform(message.platform).then((result) => {
      sendResponse({ ok: true, tabId: result.tabId });
    }).catch((error) => {
      sendResponse({ ok: false, error: error.message });
    });
    return true;
  }

  return false;
});

(async () => {
  const storedJobs = await getStoredJobs();
  let changed = false;
  for (const platform of Object.keys(PLATFORMS)) {
    jobs[platform] = Object.assign({
      status: 'idle',
      message: '',
      count: 0,
      updated_at: ''
    }, storedJobs[platform] || {});

    const job = jobs[platform];
    const updatedAt = job.updated_at ? new Date(job.updated_at).getTime() : 0;
    if (job.status === 'running' && Date.now() - updatedAt > 10 * 60 * 1000) {
      job.status = 'error';
      job.message = '上次采集被中断，请重新抓取';
      changed = true;
    }
  }
  if (changed) await persistJobs();
})();
