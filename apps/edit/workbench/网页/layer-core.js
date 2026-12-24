/* Each shot has a local clock. Layers run bottom to top; source in-points
   are relative to the imported file (or to the preview of a 镜寻 selection). */
(() => {
  'use strict';
  const MIN = 50; // integer milliseconds
  const kinds = ['talk', 'screen', 'broll', 'voice'];
  const id = () => crypto.randomUUID();
  const valid = n => Number.isFinite(Number(n));
  const ms = (n, fallback = 0) => valid(n) && Number.isSafeInteger(Math.round(n * 1000))
    ? Math.round(n * 1000) : fallback;
  const limit = (x, low, high) => Math.max(low, Math.min(high, x));
  const span = shot => Math.max(MIN, ms(shot.seconds, 3000));

  function normalize(shot, layer) {
    const total = span(shot);
    if (typeof layer.id !== 'string' || !layer.id) layer.id = id();
    if (!kinds.includes(layer.kind)) layer.kind = 'broll';
    const input = Math.max(0, ms(layer.in));
    const length = Math.max(MIN, ms(layer.length, input + total));
    const start = limit(ms(layer.at), 0, total - MIN);
    const from = limit(input, 0, length - MIN);
    const available = Math.min(total - start, length - from);
    layer.at = start / 1000;
    layer.in = from / 1000;
    layer.length = length / 1000;
    layer.duration = limit(ms(layer.duration, available), MIN, available) / 1000;
    if (!['full', 'tl', 'tr', 'bl', 'br'].includes(layer.layout)) layer.layout = 'full';
    if (layer.fit !== 'cover') layer.fit = 'contain';
    if (typeof layer.mute !== 'boolean') layer.mute = ['screen', 'broll'].includes(layer.kind);
    layer.volume = valid(layer.volume) ? limit(+layer.volume, 0, 1) : 1;
    layer.name = String(layer.name || layer._file?.name || layer.ref?.name || '');
    return layer;
  }

  function ensure(shot) {
    shot.seconds = span(shot) / 1000;
    shot.hold = shot.hold === true;
    // Only migrate once. An empty array is an intentional removal of all layers.
    if (!Array.isArray(shot.layers)) {
      shot.layers = [];
      if (shot._file || shot.filename || shot.ref) {
        const kind = shot.source === '本人出镜' ? 'talk' : shot.source === '录屏' ? 'screen' : 'broll';
        shot.layers.push({
          kind, _file: shot._file, name: shot.filename, at: 0, in: shot.in,
          length: shot.length ?? shot.ref?.seconds, duration: shot.seconds, mute: false,
          ref: shot.ref ? {...shot.ref} : undefined, rights: shot.rights
        });
      }
      if (shot._voice || shot.audio) {
        shot.layers.push({
          kind: 'voice', _file: shot._voice, name: shot.audio,
          length: shot.audioLength ?? shot.seconds, duration: shot.seconds, mute: false
        });
      }
    }
    const seen = new Set();
    for (const layer of shot.layers) {
      normalize(shot, layer);
      if (seen.has(layer.id)) layer.id = id();
      seen.add(layer.id);
    }
    return shot;
  }

  // Keep a portable media signature separate from browser-only cache keys.
  // Hash small files in full, and sample 5 windows in large camera originals.
  const signatures = new WeakMap();
  async function fingerprint(file) {
    if (!(file instanceof Blob) || !file.size || !crypto.subtle) return '';
    if (!signatures.has(file)) signatures.set(file, (async () => {
      const windowBytes = 256 * 1024, sampled = file.size > 16 * 1024 * 1024;
      const source = sampled ? new Blob(Array.from({length:5}, (_, n) => {
        const from = Math.floor((file.size - windowBytes) * n / 4);
        return file.slice(from, from + windowBytes);
      })) : file;
      const hash = await crypto.subtle.digest('SHA-256', await source.arrayBuffer());
      return (sampled ? 'sample' : 'full') + '-' + file.size + '-' +
        [...new Uint8Array(hash)].map(n => n.toString(16).padStart(2, '0')).join('');
    })().catch(() => {signatures.delete(file);return ''}));
    return signatures.get(file);
  }
  async function identify(layer) {
    const file = layer._file;
    if (!file || layer.fingerprint) return;
    const key = await fingerprint(file);
    if (key && file === layer._file) layer.fingerprint = key;
  }
  function attach(layer, file, length) {
    if (!file || ms(length) < MIN) throw Error('请选择能播放且不少于 0.05 秒的素材。');
    if (file !== layer._file) {
      delete layer.assetId;
      if (layer._file) delete layer.fingerprint;
    }
    layer._file = file;
    layer.name = file.name || layer.name || '';
    layer.length = ms(length) / 1000;
    const from = limit(ms(layer.in), 0, ms(length) - MIN);
    layer.in = from / 1000;
    layer.duration = limit(ms(layer.duration, ms(length)), MIN, ms(length) - from) / 1000;
    return layer;
  }

  function replace(shot, layer, file, length) {
    if (!file || ms(length) < MIN) throw Error('请选择能播放且不少于 0.05 秒的素材。');
    // A replacement occupies the selected interval. Keep all neighbouring
    // cuts and the layer's mix/layout, but never reuse another file's in-point.
    for (const key of ['ref','rights','fingerprint','assetId','checkedSpeech']) delete layer[key];
    layer.in = 0;
    return normalize(shot, attach(layer, file, length));
  }
  const speechRange = l => [l.kind,ms(l.in),ms(l.duration),ms(l.length)].join('/');
  const clippedSpeech = l => ['talk','voice'].includes(l.kind) && !l.mute && l.volume > 0 &&
    !l.foley && ms(l.length)-ms(l.duration) > 50 && l.checkedSpeech !== speechRange(l);

  function create(shot, kind, file, length, at = 0) {
    ensure(shot);
    const layer = normalize(shot, attach({kind, at}, file, length));
    if (kind === 'talk') shot.layers.unshift(layer);
    else shot.layers.push(layer);
    return layer;
  }

  function coverage(shot) {
    ensure(shot);
    const total = span(shot), intervals = [], gaps = [];
    let missing = 0;
    for (const l of shot.layers) {
      if (!l._file) { missing++; continue; }
      if (l.kind === 'voice' || l.layout !== 'full') continue;
      intervals.push([ms(l.at), ms(l.at) + ms(l.duration)]);
    }
    let cursor = 0, covered = 0;
    intervals.sort((a, b) => a[0] - b[0]);
    for (const [start, end] of intervals) {
      if (start > cursor) gaps.push([cursor / 1000, start / 1000]);
      covered += Math.max(0, end - Math.max(cursor, start));
      cursor = Math.max(cursor, end);
    }
    if (cursor < total) gaps.push([cursor / 1000, total / 1000]);
    // Only full-frame image coverage. Missing linked files are reported separately.
    return {covered: covered / 1000, gaps, complete: !gaps.length, missing};
  }

  function cloneShot(shot) {
    // Preserve identity of immutable media. Editable metadata must not alias the source.
    function copy(value) {
      if (!value || typeof value !== 'object' || value instanceof Blob) return value;
      if (Array.isArray(value)) return value.map(copy);
      return Object.fromEntries(Object.entries(value).map(([k, v]) =>
        [k, k === '_file' || k === '_voice' ? v : copy(v)]));
    }
    const clone = ensure(copy(shot));
    for (const layer of clone.layers) layer.id = id();
    return clone;
  }

  // Store blobs outside the JSON drafts. Only successful transactions publish
  // asset IDs to callers. Quota, denied storage or a stale file is recoverable.
  const MiB = 1024 ** 2;
  const MAX_FILE = 512 * MiB, MAX_STORE = 2048 * MiB, MAX_COUNT = 2048;
  const GRACE = 7 * 86400000;
  const pending = new WeakMap(), active = new Set();
  let opening;
  function openDB() {
    if (!opening) opening = new Promise((resolve, reject) => {
      const req = indexedDB.open('ll.tracks.media', 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore('files');
        req.result.createObjectStore('sizes', {keyPath: 'id'});
      };
      req.onerror = req.onblocked = () => reject(Error('浏览器无法打开本机缓存。'));
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = db.onclose = () => { db.close(); opening = null; };
        resolve(db);
      };
    }).catch(e => { opening = null; throw e; });
    return opening;
  }

  async function transact(mode, body) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(['files', 'sizes'], mode);
      let result;
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(tx.error || Error('本机缓存不可用。'));
      // Schedule dependent writes in the request callback, including on Safari.
      const watch = (req, cb) => {
        req.onsuccess = () => {
          try { cb(req.result); }
          catch (error) { tx.abort(); reject(error); }
        };
      };
      try { body(tx.objectStore('files'), tx.objectStore('sizes'), watch, v => { result = v; }); }
      catch (error) { tx.abort(); reject(error); }
    });
  }

  function storeFile(file) {
    if (!pending.has(file)) {
      const job = transact('readwrite', (files, sizes, watch, finish) => {
        watch(sizes.getAll(), rows => {
          const bytes = rows.reduce((sum, r) => sum + r.bytes, 0);
          if (rows.length >= MAX_COUNT || bytes + file.size > MAX_STORE) return finish(null);
          const key = id();
          files.put({blob: file.slice(0, file.size, file.type), name: file.name,
            modified: file.lastModified}, key);
          sizes.put({id: key, bytes: file.size, created: Date.now()});
          finish(key);
        });
      }).catch(() => null);
      pending.set(file, job);
      job.then(key => { if (!key) pending.delete(file); });
    }
    return pending.get(file);
  }

  async function cache(layer) {
    const file = layer._file;
    await identify(layer);
    if (!(file instanceof Blob) || file !== layer._file || !file.size || file.size > MAX_FILE) return false;
    const key = await storeFile(file);
    // The user may have replaced the source during a large write.
    if (!key || file !== layer._file) return false;
    layer.assetId = key;
    active.add(key);
    return true;
  }

  async function restore(shot) {
    const targets = ensure(shot).layers.filter(l => !l._file && typeof l.assetId === 'string' && l.assetId);
    if (!targets.length) return 0;
    const keys = new Set(targets.map(l => l.assetId));
    const restored = new Map();
    try {
      await transact('readonly', (files, sizes, watch) => {
        for (const key of keys) watch(files.get(key), record => {
          if (!record?.blob?.size) return;
          const file = new File([record.blob], record.name || 'media', {
            type: record.blob.type, lastModified: record.modified
          });
          restored.set(key, file);
        });
      });
    } catch { return 0; }
    let count = 0;
    for (const layer of targets) {
      const key = layer.assetId, file = restored.get(key);
      if (!file || layer._file || !shot.layers.includes(layer)) continue;
      layer._file = file;
      pending.set(file, Promise.resolve(key));
      active.add(key);
      count++;
    }
    return count;
  }

  async function gc(projects) {
    // Never evict a draft by size or age. Re-read the bank at deletion time
    // in case another tab has saved references since this page was loaded.
    if (!Array.isArray(projects)) return 0;
    try {
      return await transact('readwrite', (files, sizes, watch, finish) => {
        watch(sizes.getAll(), rows => {
          const saved = JSON.parse(localStorage.getItem('ll.storyboards.v3') || '[]');
          if (!Array.isArray(saved)) return finish(0);
          const keep = new Set(active);
          const quick = JSON.parse(localStorage.getItem('ll.quick.drafts.v1') || '[]');
          if (!Array.isArray(quick)) return finish(0);
          for (const project of quick) {
            if (!Array.isArray(project?._media)) return finish(0);
            for (const media of project._media) {
              if (!media || typeof media !== 'object' || (media.assetId != null && typeof media.assetId !== 'string')) return finish(0);
              if (media.assetId) keep.add(media.assetId);
            }
          }
          for (const p of [...projects, ...saved]) {
            if (!Array.isArray(p?.shots)) return finish(0);
            for (const s of p.shots) {
              if (!Array.isArray(s?.layers)) return finish(0);
              for (const layer of s.layers) {
                if (!layer || typeof layer !== 'object' || (layer.assetId != null && typeof layer.assetId !== 'string')) return finish(0);
                if (layer.assetId) keep.add(layer.assetId);
              }
            }
          }
          const cutoff = Date.now() - GRACE;
          let n = 0;
          for (const row of rows) {
            if (keep.has(row.id) || !(row.created < cutoff)) continue;
            files.delete(row.id);
            sizes.delete(row.id);
            n++;
          }
          finish(n);
        });
      });
    } catch { return 0; }
  }

  window.LLTracks = {ensure, create, attach, replace, fingerprint, identify, clippedSpeech, speechRange, normalize, coverage, cloneShot, cache, restore, gc};
})();
