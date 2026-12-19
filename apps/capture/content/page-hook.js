(() => {
  'use strict';

  const HOST = location.hostname;
  const PLATFORM = HOST.indexOf('creator.douyin.com') >= 0 ? 'douyin'
    : HOST === 'channels.weixin.qq.com' ? 'channels'
      : HOST === 'creator.xiaohongshu.com' ? 'xiaohongshu'
        : HOST === 'mp.weixin.qq.com' ? 'wechat_mp'
          : null;
  if (!PLATFORM) return;
  if (window.__czPageHookReady) return;
  window.__czPageHookReady = true;

  const CAPTURE_RULES = {
    xiaohongshu: [
      /\/api\/galaxy\/v2\/creator\/note\/user\/posted/,
      /\/api\/galaxy(\/v2)?\/creator\/datacenter\//
    ]
  };
  const captures = [];
  const CAPTURE_LIMIT = 200;

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  function keepUrl(url) {
    const rules = CAPTURE_RULES[PLATFORM];
    if (!rules) return false;
    return rules.some((rule) => rule.test(url));
  }

  function recordCapture(url, json) {
    if (!json) return;
    captures.push({ url, json, at: Date.now() });
    if (captures.length > CAPTURE_LIMIT) captures.shift();
  }

  function hookFetch() {
    const original = window.fetch;
    if (typeof original !== 'function') return;
    window.fetch = async function patchedFetch(input, init) {
      const response = await original.apply(this, arguments);
      const url = typeof input === 'string' ? input : (input && input.url) || '';
      if (keepUrl(url)) {
        try {
          const json = await response.clone().json();
          recordCapture(url, json);
        } catch (error) {
          // 非 JSON 响应忽略
        }
      }
      return response;
    };
  }

  function hookXhr() {
    const originalOpen = XMLHttpRequest.prototype.open;
    const originalSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function patchedOpen(method, url) {
      this.__czUrl = url;
      return originalOpen.apply(this, arguments);
    };
    XMLHttpRequest.prototype.send = function patchedSend(body) {
      this.addEventListener('load', () => {
        if (!keepUrl(this.__czUrl || '')) return;
        try {
          const json = this.responseType === 'json'
            ? this.response
            : JSON.parse(this.responseText);
          recordCapture(this.__czUrl, json);
        } catch (error) {
          // 非 JSON 响应忽略
        }
      });
      return originalSend.apply(this, arguments);
    };
  }

  hookFetch();
  hookXhr();

  function pad(value) {
    return String(value).padStart(2, '0');
  }

  function formatTime(seconds) {
    if (!seconds) return '';
    const date = new Date(seconds * 1000);
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }

  function compact(text, maxLength) {
    const value = String(text || '').replace(/\s+/g, ' ').trim();
    if (!value) return '';
    const limit = maxLength || 80;
    return value.length > limit ? `${value.slice(0, limit)}…` : value;
  }

  function firstLine(text) {
    const value = String(text || '').split('\n').map((line) => line.trim()).find(Boolean) || '';
    return compact(value, 80);
  }

  function safeNumber(value) {
    return typeof value === 'number' && Number.isFinite(value) ? value : null;
  }

  async function getJson(url) {
    const response = await fetch(url, { credentials: 'include', cache: 'no-store' });
    if (!response.ok) throw new Error(`请求失败（HTTP ${response.status}）`);
    return response.json();
  }

  async function postJson(url, body) {
    const response = await fetch(url, {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      cache: 'no-store'
    });
    if (!response.ok) throw new Error(`请求失败（HTTP ${response.status}）`);
    return response.json();
  }

  async function fetchText(url) {
    const response = await fetch(url, { credentials: 'include', cache: 'no-store' });
    if (!response.ok) throw new Error(`请求失败（HTTP ${response.status}）`);
    return response.text();
  }

  function parseTablesFromHtml(html) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    return parseTablesFromDoc(doc);
  }

  function parseTablesFromDoc(doc) {
    return [...doc.querySelectorAll('table')].map((table) => {
      return [...table.rows].map((row) => [...row.cells].map((cell) => (cell.innerText || '').trim()));
    }).filter((rows) => rows.length > 1);
  }

  function parseTablesFromPage() {
    return parseTablesFromDoc(document);
  }

  function pageTextSummary() {
    const text = (document.body.innerText || '').replace(/\s+/g, ' ');
    return text.slice(0, 4000);
  }

  function emitProgress(emit, message, count) {
    emit({ message, count });
  }

  function mapDouyinAccount(author) {
    if (!author) return { name: '', id: '', followers: null, total_likes: null };
    return {
      name: author.nickname || '',
      id: author.sec_uid || author.uid || '',
      followers: safeNumber(author.follower_count),
      total_likes: author.total_favorited != null ? String(author.total_favorited) : null
    };
  }

  function douyinVisibility(aweme) {
    const status = aweme.status || {};
    if (status.is_prohibited) return '已下架';
    if (status.is_private || status.private_status === 1) return '私密';
    if (status.self_see) return '仅自己可见';
    if (status.in_reviewing) return '审核中';
    return '公开';
  }

  function mapDouyinItem(aweme) {
    const stats = aweme.statistics || {};
    const images = aweme.images || [];
    return {
      id: String(aweme.aweme_id || ''),
      title: aweme.item_title || firstLine(aweme.desc || aweme.caption),
      desc: aweme.desc || aweme.caption || '',
      url: aweme.share_url || `https://www.douyin.com/video/${aweme.aweme_id}`,
      cover: (aweme.Cover && aweme.Cover.url_list && aweme.Cover.url_list[0]) || '',
      published_at: formatTime(aweme.create_time),
      published_ts: safeNumber(aweme.create_time),
      duration_sec: aweme.duration ? Math.round(aweme.duration / 1000) : null,
      type: images.length ? '图文' : '视频',
      visibility: douyinVisibility(aweme),
      status: (aweme.status && aweme.status.is_prohibited) ? '异常' : ((aweme.status && aweme.status.in_reviewing) ? '审核中' : '正常'),
      tags: (aweme.cha_list || []).map((item) => item.cha_name).filter(Boolean),
      metrics: {
        views: safeNumber(stats.play_count),
        likes: safeNumber(stats.digg_count),
        comments: safeNumber(stats.comment_count),
        shares: safeNumber(stats.share_count),
        collects: safeNumber(stats.collect_count),
        followers_gained: null,
        completion_rate: null,
        avg_play_sec: null,
        fast_flip_rate: null
      },
      extra: {
        aweme_type: aweme.aweme_type,
        author_followers: aweme.author ? safeNumber(aweme.author.follower_count) : null
      }
    };
  }

  async function collectDouyin(emit) {
    const seen = new Set();
    const items = [];
    let account = null;
    let cursor = 0;
    let page = 0;
    let declaredTotal = null;

    while (page < 60) {
      const url = `/janus/douyin/creator/pc/work_list?status=0&count=20&max_cursor=${cursor}&scene=star_atlas&device_platform=android&aid=1128`;
      const data = await getJson(url);
      if (data.status_code !== 0) {
        throw new Error(`抖音接口返回 ${data.status_code}，请确认已登录创作者中心`);
      }
      const list = data.aweme_list || [];
      if (list[0] && !account) account = mapDouyinAccount(list[0].author);
      if (data.total != null) declaredTotal = data.total;
      for (const aweme of list) {
        const item = mapDouyinItem(aweme);
        if (!item.id || seen.has(item.id)) continue;
        seen.add(item.id);
        items.push(item);
      }
      emitProgress(emit, `已抓取 ${items.length}${declaredTotal ? `/${declaredTotal}` : ''} 条作品`, items.length);
      if (!data.has_more || !list.length) break;
      cursor = data.max_cursor;
      page += 1;
      await sleep(350);
    }

    if (!items.length) throw new Error('未获取到作品，请确认账号已登录且作品列表可访问');
    return {
      account: account || { name: '', id: '', followers: null, total_likes: null },
      items,
      note: { declared_total: declaredTotal, pages_fetched: page + 1 }
    };
  }

  async function collectDouyinExtras() {
    const extras = {};
    try {
      const dashboard = await getJson('/janus/douyin/creator/data/overview/dashboard?recent_days=7');
      extras.overview = { period_days: 7, metrics: dashboard.metrics || [] };
    } catch (error) {
      extras.overview = { error: (error && error.message) || String(error) };
    }
    try {
      const fans = await getJson('/janus/douyin/creator/data/overview/dashboard/fans?recent_days=7');
      extras.fans = { metrics: fans.metrics || [] };
    } catch (error) {
      extras.fans = { error: (error && error.message) || String(error) };
    }
    try {
      const top = await getJson('/janus/douyin/creator/data/overview/item_contribution_top?dimension=1&recent_days=7');
      extras.top_contributions = {
        metric_name: top.metric_name || '播放量',
        date_range: top.date_range || null,
        items: (top.items || []).slice(0, 10)
      };
    } catch (error) {
      extras.top_contributions = { error: (error && error.message) || String(error) };
    }
    return extras;
  }

  function channelsVisibility(value) {
    const map = { 1: '公开', 2: '仅自己可见', 3: '部分可见', 4: '不给谁看' };
    return map[value] || `可见范围(${value})`;
  }

  function mapChannelsItem(post) {
    const desc = post.desc || {};
    const media = (desc.media && desc.media[0]) || {};
    const description = desc.description || '';
    return {
      id: String(post.objectId || ''),
      title: (desc.shortTitle && desc.shortTitle[0]) || firstLine(description),
      desc: description,
      url: '',
      cover: media.coverUrl || media.thumbUrl || '',
      published_at: formatTime(post.createTime),
      published_ts: safeNumber(post.createTime),
      duration_sec: media.videoPlayLen ? Math.round(media.videoPlayLen) : null,
      type: '视频',
      visibility: channelsVisibility(post.visibleType),
      status: post.disableInfo && post.disableInfo.isDisabled ? '异常' : '正常',
      tags: [],
      metrics: {
        views: safeNumber(post.readCount),
        likes: safeNumber(post.likeCount),
        comments: safeNumber(post.commentCount),
        shares: safeNumber(post.forwardCount),
        collects: safeNumber(post.favCount),
        followers_gained: safeNumber(post.followCount),
        completion_rate: post.fullPlayRate != null ? Math.round(post.fullPlayRate * 10000) / 100 : null,
        avg_play_sec: post.avgPlayTimeSec != null ? Math.round(post.avgPlayTimeSec * 10) / 10 : null,
        fast_flip_rate: post.fastFlipRate != null ? Math.round(post.fastFlipRate * 10000) / 100 : null
      },
      extra: {
        object_id: post.objectId,
        object_nonce: post.objectNonce,
        is_declared_original: post.originalInfo ? post.originalInfo.isDeclared === 1 : null,
        sns_cover_count: post.snscoverCount
      }
    };
  }

  function channelsBaseBody() {
    return {
      timestamp: String(Date.now()),
      _log_finder_uin: '',
      _log_finder_id: '',
      rawKeyBuff: '',
      pluginSessionId: null,
      scene: 7,
      reqScene: 7
    };
  }

  function trimSeries(series, limit) {
    return Array.isArray(series) ? series.slice(-limit) : series;
  }

  function trimFollower(data) {
    if (!data || typeof data !== 'object') return data;
    const output = Object.assign({}, data);
    for (const key of ['add', 'reduce', 'netAdd', 'total']) {
      if (Array.isArray(output[key])) output[key] = trimSeries(output[key], 30);
    }
    if (Array.isArray(output.fansDataByTabtype)) {
      output.fansDataByTabtype = output.fansDataByTabtype.map((source) => Object.assign({}, source, {
        add: trimSeries(source.add, 30),
        reduce: trimSeries(source.reduce, 30),
        netAdd: trimSeries(source.netAdd, 30),
        total: trimSeries(source.total, 30)
      }));
    }
    output.series_note = '数组按时间从旧到新，已截取最后 30 个点';
    return output;
  }

  function channelsPageBody(page) {
    return Object.assign(channelsBaseBody(), {
      pageSize: 20,
      currentPage: page,
      userpageType: 11,
      stickyOrder: true
    });
  }

  async function collectChannels(emit) {
    const seen = new Set();
    const items = [];
    let page = 1;
    let declaredTotal = null;

    while (page <= 60) {
      const pid = (crypto && crypto.randomUUID) ? crypto.randomUUID() : `${Date.now()}-${page}`;
      const url = `/micro/content/cgi-bin/mmfinderassistant-bin/post/post_list?_aid=cz-collector&_rid=${pid}&_pageUrl=${encodeURIComponent(location.href)}`;
      const data = await postJson(url, channelsPageBody(page));
      if (data.errCode !== 0) {
        throw new Error(`视频号接口返回 ${data.errCode}，请确认已登录视频号助手`);
      }
      const list = (data.data && data.data.list) || [];
      if (data.data && data.data.totalCount != null) declaredTotal = data.data.totalCount;
      for (const post of list) {
        const item = mapChannelsItem(post);
        if (!item.id || seen.has(item.id)) continue;
        seen.add(item.id);
        items.push(item);
      }
      emitProgress(emit, `已抓取 ${items.length}${declaredTotal ? `/${declaredTotal}` : ''} 条视频`, items.length);
      if (!list.length) break;
      if (declaredTotal != null && items.length >= declaredTotal) break;
      page += 1;
      await sleep(350);
    }

    if (!items.length) throw new Error('未获取到视频，请确认账号已登录且视频列表可访问');
    const nicknameNode = document.querySelector('.finder-nickname') || document.querySelector('.name');
    return {
      account: { name: nicknameNode ? nicknameNode.textContent.trim() : '', id: '' },
      items,
      note: { declared_total: declaredTotal, pages_fetched: page }
    };
  }

  async function collectChannelsExtras() {
    const base = channelsBaseBody();
    const now = Math.floor(Date.now() / 1000);
    const start = now - 7 * 86400;
    const period = { startTs: String(start), endTs: String(now) };
    const extras = {};

    try {
      const total = await postJson('/cgi-bin/mmfinderassistant-bin/statistic/get-finder-total-statics', base);
      extras.account = total.data || null;
    } catch (error) {
      extras.account = { error: (error && error.message) || String(error) };
    }

    try {
      const trend = await postJson('/cgi-bin/mmfinderassistant-bin/statistic/fans_trend', Object.assign({}, base, period));
      extras.follower = trimFollower(trend.data) || null;
    } catch (error) {
      extras.follower = { error: (error && error.message) || String(error) };
    }

    try {
      const traffic = await postJson('/cgi-bin/mmfinderassistant-bin/statistic/new_post_total_data', Object.assign({}, base, period, { interval: 3 }));
      extras.traffic = traffic.data || null;
    } catch (error) {
      extras.traffic = { error: (error && error.message) || String(error) };
    }

    try {
      const product = await postJson('/cgi-bin/mmfinderassistant-bin/statistic/get-product-statics', Object.assign({}, base, period));
      extras.products = product.data || null;
    } catch (error) {
      extras.products = { error: (error && error.message) || String(error) };
    }

    try {
      const portrait = await postJson('/cgi-bin/mmfinderassistant-bin/statistic/fans_portrait', Object.assign({}, base, period));
      const raw = portrait.data && portrait.data.respJson;
      extras.profile = raw ? JSON.parse(raw) : null;
    } catch (error) {
      extras.profile = { error: (error && error.message) || String(error) };
    }

    return extras;
  }

  function absorbXhsCaptures(seen) {
    for (const capture of captures) {
      const notes = capture.json && capture.json.data && capture.json.data.notes;
      if (!Array.isArray(notes)) continue;
      for (const note of notes) {
        if (note && note.id) seen.set(String(note.id), note);
      }
    }
    return seen.size;
  }

  function findLeafByText(pattern) {
    const nodes = document.querySelectorAll('body *');
    for (const node of nodes) {
      if (node.children.length) continue;
      const text = (node.textContent || '').trim();
      if (!text) continue;
      if (typeof pattern === 'string' ? text === pattern : pattern.test(text)) return node;
    }
    return null;
  }

  function scrollCandidates() {
    const list = [];
    const push = (element) => {
      if (element && list.indexOf(element) < 0) list.push(element);
    };
    push(document.scrollingElement);
    const nodes = document.querySelectorAll('div, main, section');
    for (const node of nodes) {
      const style = getComputedStyle(node);
      if ((style.overflowY === 'auto' || style.overflowY === 'scroll') && node.scrollHeight > node.clientHeight + 100) {
        push(node);
      }
      if (list.length >= 6) break;
    }
    return list;
  }

  function xhsVisibility(note) {
    if (note.permission_msg) return note.permission_msg;
    if (note.permission_code === 0) return '公开';
    if (note.permission_code === 1) return '仅自己可见';
    return note.permission_code != null ? `受限(${note.permission_code})` : '未知';
  }

  function mapXhsItem(note) {
    const hasVideo = note.type === 'video' || note.video_info != null;
    const publishedTs = note.visible_time || null;
    return {
      id: String(note.id || ''),
      title: note.display_title || '',
      desc: note.display_title || '',
      url: `https://www.xiaohongshu.com/explore/${note.id}`,
      cover: (note.images_list && note.images_list[0] && note.images_list[0].url) || '',
      published_at: typeof note.time === 'string' && note.time ? note.time : formatTime(publishedTs),
      published_ts: safeNumber(publishedTs),
      duration_sec: note.video_info && note.video_info.duration ? Math.round(note.video_info.duration) : null,
      type: hasVideo ? '视频' : '图文',
      visibility: xhsVisibility(note),
      status: note.tab_status === 2 ? '审核中' : (note.tab_status === 3 ? '未通过' : '正常'),
      tags: [],
      metrics: {
        views: safeNumber(note.view_count),
        likes: safeNumber(note.likes),
        comments: safeNumber(note.comments_count),
        shares: safeNumber(note.shared_count),
        collects: safeNumber(note.collected_count),
        followers_gained: null,
        completion_rate: null,
        avg_play_sec: null,
        fast_flip_rate: null
      },
      extra: {
        permission_code: note.permission_code,
        tab_status: note.tab_status,
        sticky: !!note.sticky
      }
    };
  }

  async function collectXiaohongshu(emit) {
    const seen = new Map();
    absorbXhsCaptures(seen);

    if (!seen.size) {
      const publishedTab = findLeafByText('已发布');
      if (publishedTab) {
        publishedTab.click();
        await sleep(800);
        const allTab = findLeafByText(/^全部/);
        if (allTab) allTab.click();
        await sleep(1200);
        absorbXhsCaptures(seen);
      }
    }

    let stale = 0;
    let round = 0;
    const startedAt = Date.now();
    const container = document.querySelector('div.content');

    while (round < 40 && stale < 5 && Date.now() - startedAt < 60000) {
      if (container) {
        const step = Math.max(400, Math.floor((container.clientHeight || 800) * 0.9));
        container.scrollTop = Math.min(container.scrollHeight, container.scrollTop + step);
        container.dispatchEvent(new Event('scroll', { bubbles: true }));
      } else {
        for (const element of scrollCandidates()) {
          element.scrollTop = element.scrollHeight;
        }
        window.scrollTo(0, document.body.scrollHeight);
      }
      await sleep(1500);
      const before = seen.size;
      absorbXhsCaptures(seen);
      if (seen.size > before) {
        stale = 0;
        emitProgress(emit, `已抓取 ${seen.size} 条笔记`, seen.size);
      } else {
        stale += 1;
      }
      round += 1;
    }

    if (!seen.size) {
      throw new Error('未捕获到笔记数据：请确认已登录小红书创作服务平台，并停留在“笔记管理”页');
    }

    const items = [];
    const dedupe = new Set();
    for (const note of seen.values()) {
      const item = mapXhsItem(note);
      if (!item.id || dedupe.has(item.id)) continue;
      dedupe.add(item.id);
      items.push(item);
    }

    const nicknameNode = document.querySelector('.name-box');
    return {
      account: { name: nicknameNode ? nicknameNode.textContent.trim() : '', id: '' },
      items,
      note: { pages_scrolled: round, capture_batches: captures.length }
    };
  }

  function wechatMpToken() {
    const fromUrl = new URLSearchParams(location.search).get('token');
    if (fromUrl) return fromUrl;
    if (window.wx && window.wx.commonData && window.wx.commonData.t) return window.wx.commonData.t;
    const match = location.href.match(/[?&]token=(\d+)/);
    return match ? match[1] : '';
  }

  function mapWechatMpItem(article, sentTime, msgid) {
    return {
      id: `${article.appmsgid || msgid}_${article.itemidx || 1}`,
      title: article.title || '',
      desc: article.digest || '',
      url: article.content_url || '',
      cover: article.cover || article.pic_cdn_url_235_1 || '',
      published_at: formatTime(article.line_info && article.line_info.send_time ? article.line_info.send_time : sentTime),
      published_ts: safeNumber(article.line_info && article.line_info.send_time ? article.line_info.send_time : sentTime),
      duration_sec: null,
      type: article.item_show_type === 8 ? '贴图' : '文章',
      visibility: article.is_deleted ? '已删除' : '已发表',
      status: article.is_deleted ? '已删除' : '正常',
      tags: [],
      metrics: {
        views: safeNumber(article.read_num),
        likes: safeNumber(article.like_num),
        comments: safeNumber(article.comment_num),
        shares: safeNumber(article.share_num),
        collects: null,
        followers_gained: null,
        completion_rate: null,
        avg_play_sec: null,
        fast_flip_rate: null
      },
      extra: {
        msgid: msgid || null,
        appmsgid: article.appmsgid || null,
        itemidx: article.itemidx || 1,
        wow: safeNumber(article.old_like_num),
        moment_likes: safeNumber(article.moment_like_num),
        reward_money: article.reward_money || '0.00',
        reprint_num: safeNumber(article.reprint_num),
        copyright_status: article.copyright_status,
        can_modify: article.can_modify,
        total_comment_with_reply: safeNumber(article.total_comment_count_contains_reply)
      }
    };
  }

  async function collectWechatMp(emit) {
    const token = wechatMpToken();
    if (!token) throw new Error('未找到公众号 token，请先登录公众号后台并打开首页');

    const seen = new Set();
    const items = [];
    let begin = 0;
    let pages = 0;
    let declaredTotal = null;

    while (pages < 40) {
      const url = `/cgi-bin/appmsgpublish?sub=list&begin=${begin}&count=10&f=json&ajax=1&token=${token}&lang=zh_CN`;
      const data = await getJson(url);
      if (data.base_resp && data.base_resp.ret !== 0) {
        throw new Error(`公众号接口返回 ${data.base_resp.ret}：${data.base_resp.err_msg || '请重新登录'}`);
      }
      const page = typeof data.publish_page === 'string' ? JSON.parse(data.publish_page) : data.publish_page;
      if (!page) throw new Error('公众号返回结构异常，请刷新后台页面');
      if (page.total_count != null) declaredTotal = page.total_count;
      const publishes = page.publish_list || [];
      if (!publishes.length) break;

      for (const publish of publishes) {
        const info = typeof publish.publish_info === 'string' ? JSON.parse(publish.publish_info) : publish.publish_info;
        if (!info) continue;
        const sentTime = (info.sent_info && info.sent_info.time) || 0;
        const articles = info.appmsg_info || info.appmsgex || [];
        for (const article of articles) {
          const item = mapWechatMpItem(article, sentTime, info.msgid);
          if (!item.id || seen.has(item.id)) continue;
          seen.add(item.id);
          items.push(item);
        }
      }

      begin += 10;
      pages += 1;
      emitProgress(emit, `已抓取 ${items.length} 篇文章 / ${Math.min(begin, declaredTotal || begin)} 次发表`, items.length);
      if (declaredTotal != null && begin >= declaredTotal) break;
      await sleep(350);
    }

    if (!items.length) throw new Error('未获取到公众号文章，请确认已登录且发表记录可访问');
    const nicknameNode = document.querySelector('.acount_box-nickname');
    return {
      account: { name: nicknameNode ? nicknameNode.textContent.trim() : '', id: '' },
      items,
      note: { declared_total: declaredTotal, publish_pages: pages }
    };
  }

  function collectXhsSnapshot() {
    const endpoints = {};
    for (const capture of captures) {
      if (!/datacenter/.test(capture.url)) continue;
      const key = capture.url.split('?')[0].replace('https://creator.xiaohongshu.com', '');
      endpoints[key] = capture.json;
    }
    return {
      url: location.href,
      endpoints,
      capture_count: captures.length
    };
  }

  function collectDomSnapshot(kind) {
    return {
      kind,
      url: location.href,
      tables: parseTablesFromPage(),
      text: pageTextSummary()
    };
  }

  function buildSnapshot(kind) {
    if (kind === 'xhs_datacenter') return collectXhsSnapshot();
    return collectDomSnapshot(kind);
  }

  function localDateString(offsetDays) {
    const date = new Date();
    if (offsetDays) date.setDate(date.getDate() - offsetDays);
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }

  async function fetchWechatPortrait(token) {
    let fallback = null;
    for (const offset of [0, 1, 2, 3]) {
      const date = localDateString(offset);
      try {
        const attr = await getJson(`/misc/useranalysis?action=attr&token=${token}&lang=zh_CN&f=json&ajax=1&begin_date=${date}&end_date=${date}`);
        fallback = { attr, date };
        const list = attr.user_portrait && attr.user_portrait.list;
        if (Array.isArray(list) && list.length) return { attr, date };
      } catch (error) {
        // 继续尝试前一天
      }
    }
    return fallback || { attr: null, date: null };
  }

  async function collectWechatMpExtras(token) {
    const extras = {};
    const portrait = await fetchWechatPortrait(token);
    const attr = portrait.attr;
    extras.profile_date = portrait.date;

    if (attr) {
      extras.user_profile = attr.user_portrait || null;
      if (attr.user_info) {
        extras.account_info = {
          nick_name: attr.user_info.nick_name || '',
          user_name: attr.user_info.user_name || '',
          user_role: attr.user_info.user_role,
          registered_country: attr.user_info.registered_country || ''
        };
      }
    } else {
      extras.user_profile = { error: '未取到用户属性数据' };
    }

    try {
      const comments = await getJson(`/misc/appmsgcomment?action=list_latest_comment&begin=0&count=20&sendtype=MASSSEND&scene=1&token=${token}&lang=zh_CN&f=json&ajax=1`);
      const raw = comments.app_msg_list;
      extras.comments = typeof raw === 'string' ? JSON.parse(raw) : raw;
    } catch (error) {
      extras.comments = { error: (error && error.message) || String(error) };
    }

    return extras;
  }

  async function runCollect(emit) {
    if (PLATFORM === 'douyin') {
      const posts = await collectDouyin(emit);
      const extras = await collectDouyinExtras();
      return Object.assign({}, posts, { extras });
    }
    if (PLATFORM === 'channels') {
      const posts = await collectChannels(emit);
      const extras = await collectChannelsExtras();
      return Object.assign({}, posts, { extras });
    }
    if (PLATFORM === 'xiaohongshu') {
      return collectXiaohongshu(emit);
    }
    const posts = await collectWechatMp(emit);
    const extras = await collectWechatMpExtras(wechatMpToken());
    return Object.assign({}, posts, { extras });
  }

  function postMessage(payload) {
    window.postMessage(payload, '*');
  }

  let running = false;

  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    const data = event.data;
    if (!data || data.platform !== PLATFORM) return;

    if (data.__cz === 'snapshot') {
      try {
        postMessage({
          __cz: 'snapshot_result',
          requestId: data.requestId,
          platform: PLATFORM,
          kind: data.kind,
          data: buildSnapshot(data.kind)
        });
      } catch (error) {
        postMessage({
          __cz: 'snapshot_result',
          requestId: data.requestId,
          platform: PLATFORM,
          kind: data.kind,
          error: (error && error.message) || String(error)
        });
      }
      return;
    }

    if (data.__cz !== 'collect') return;
    if (running) {
      postMessage({ __cz: 'error', requestId: data.requestId, platform: PLATFORM, message: '已有采集任务在执行' });
      return;
    }

    running = true;
    const emit = (payload) => postMessage({
      __cz: 'progress',
      requestId: data.requestId,
      platform: PLATFORM,
      message: payload.message || '',
      count: payload.count || 0
    });

    runCollect(emit)
      .then((result) => {
        postMessage({
          __cz: 'result',
          requestId: data.requestId,
          platform: PLATFORM,
          account: result.account,
          items: result.items,
          extras: result.extras || null,
          note: result.note,
          collected_at: new Date().toISOString()
        });
      })
      .catch((error) => {
        postMessage({
          __cz: 'error',
          requestId: data.requestId,
          platform: PLATFORM,
          message: (error && error.message) || String(error)
        });
      })
      .finally(() => {
        running = false;
      });
  });
})();
