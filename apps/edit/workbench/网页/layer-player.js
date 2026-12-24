/* One transport for the per-shot monitor, the project monitor and local recording.
   All times are seconds. Layers run bottom to top, on half-open intervals. */
(() => {
  'use strict';
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  const numeric = (x, otherwise = 0) => Number.isFinite(+x) ? +x : otherwise;
  const abort = () => new DOMException('已取消导出。', 'AbortError');
  const cancelled = e => e?.name === 'AbortError';
  const noop = () => {};

  function drawVideo(g, video, layer, w, h) {
    const iw = video.videoWidth, ih = video.videoHeight;
    if (!iw || !ih) return;
    const pip = /^(tl|tr|bl|br)$/.test(layer.layout);
    const cover = layer.fit === 'cover';
    const vw = pip ? w * .32 : w, vh = pip ? h * .32 : h;
    const scale = (cover ? Math.max : Math.min)(vw / iw, vh / ih);
    const sw = Math.min(iw, vw / scale), sh = Math.min(ih, vh / scale);
    const dw = Math.round(sw * scale), dh = Math.round(sh * scale);
    let x = (w - dw) / 2, y = (h - dh) / 2;
    if (pip) {
      const margin = Math.round(Math.min(w, h) * .03);
      x = layer.layout[1] === 'r' ? w - dw - margin : margin;
      y = layer.layout[0] === 'b' ? h - dh - margin : margin;
    } else if (!cover && (dw < w || dh < h)) {
      // A full-frame layer also occludes the previous layer in its letterbox.
      g.fillRect(0, 0, w, h);
    }
    g.drawImage(video, (iw - sw) / 2, (ih - sh) / 2, sw, sh, Math.round(x), Math.round(y), dw, dh);
  }

  function recorderFor(stream) {
    const audio = stream.getAudioTracks().length > 0;
    const formats = [
      'video/mp4;codecs=avc1.42E01F' + (audio ? ',mp4a.40.2' : ''),
      'video/mp4', 'video/webm;codecs=vp8' + (audio ? ',opus' : ''), 'video/webm'
    ];
    for (const mimeType of formats) {
      if (MediaRecorder.isTypeSupported && !MediaRecorder.isTypeSupported(mimeType)) continue;
      try {
        return new MediaRecorder(stream, {mimeType, videoBitsPerSecond: 6500000, audioBitsPerSecond: 192000});
      } catch { /* Try the next encoder available on this device. */ }
    }
    throw Error('浏览器没有可用的视频编码器，请使用新版 Chrome 或 Safari。');
  }

  window.makeLayerPlayer = ({canvas, onTime = noop, onState = noop, onError = noop}) => {
    const g = canvas.getContext('2d', {alpha: false});
    const AC = window.AudioContext || window.webkitAudioContext;
    let duration = 0, t = 0, playing = false, disposed = false;
    let layers = [], session, recording, audio, master, raf = 0, last = 0, zero = 0;
    const readers = new Map();
    const report = e => onError(e?.message || '无法播放，请检查素材格式。');
    const current = signal => !disposed && signal === session?.signal && !signal.aborted;
    const at = (l, time) => time >= l.at && time < l.end;
    const sample = time => time >= duration ? Math.max(0, duration - .001) : time;
    const sourceTime = (l, time) => Math.max(0, l.in + time - l.at);
    const canHear = l => !l.mute && l.volume > 0;

    // Keep the user's original track audible under screen or B-roll overlays.
    // The gain of each layer is independent of z order and screen coverage.
    function unlock() {
      if (!layers.some(canHear) || !AC) return Promise.resolve();
      if (!audio) {
        audio = new AC();
        master = audio.createDynamicsCompressor();
        master.threshold.value = -1;
        master.knee.value = 0;
        master.ratio.value = 18;
        master.attack.value = .002;
        master.release.value = .08;
        master.connect(audio.destination);
      }
      const signal = session.signal;
      return new Promise((resolve, reject) => {
        // A blocked WebKit AudioContext can leave resume() pending forever.
        const timer = setTimeout(() => finish(Error('无法启动音频，请允许此页面播放声音后重试。')), 5000);
        const cancel = () => finish(abort());
        function finish(error) {
          clearTimeout(timer);
          signal.removeEventListener('abort', cancel);
          if (error) reject(error); else resolve();
        }
        signal.addEventListener('abort', cancel);
        audio.resume().then(() => finish(), () => finish(Error('无法启动声音，请再次点击播放。')));
      });
    }
    function connect(r) {
      if (r.gain || !canHear(r.layer)) return;
      if (!audio) { r.el.volume = r.layer.volume; return; }
      r.source = audio.createMediaElementSource(r.el);
      r.gain = audio.createGain();
      r.source.connect(r.gain);
      r.gain.connect(master);
      r.gain.gain.value = 0;
    }
    function silence(r) {
      r.running = false;
      if (r.gain) r.gain.gain.value = 0;
      r.el.pause();
    }
    function release(r) {
      silence(r);
      r.cancel?.();
      r.source?.disconnect();
      r.gain?.disconnect();
      r.el.removeAttribute('src');
      r.el.load();
      URL.revokeObjectURL(r.url);
      readers.delete(r.layer);
    }
    function create(l) {
      const el = document.createElement(l.kind === 'voice' ? 'audio' : 'video');
      el.playsInline = true;
      el.preload = 'auto';
      el.muted = !canHear(l);
      const url = URL.createObjectURL(l._file);
      const r = {layer:l, el, url, running:false, ready:false};
      readers.set(l, r);
      el.src = url;
      return r;
    }

    // One pending seek per reader. An obsolete seek must never repaint or
    // restart a clip after a drag, a change of shot or a cancelled export.
    function position(r, time) {
      r.cancel?.();
      r.ready = false;
      r.error = null;
      const v = r.el, wanted = sourceTime(r.layer, time);
      const bad = () => Error('无法解码「' + (r.layer.name || '本机素材') + '」，请重新关联兼容的素材。');
      r.pending = new Promise(resolve => {
        const events = ['loadedmetadata','loadeddata','canplay','seeked','error'];
        const timer = setTimeout(() => finish(bad()), 15000);
        let placed = false;
        function finish(error) {
          clearTimeout(timer);
          events.forEach(k => v.removeEventListener(k, check));
          r.cancel = null;
          r.error = error;
          r.ready = !error;
          resolve();
        }
        function check() {
          if (v.error) return finish(bad());
          if (!v.readyState) return;
          if (!placed) {
            placed = true;
            const target = Number.isFinite(v.duration) ? Math.min(wanted, Math.max(0, v.duration - .001)) : wanted;
            if (Math.abs(v.currentTime - target) > .001) {
              try { v.currentTime = target; } catch { return finish(bad()); }
            }
          }
          if (v.readyState >= 2 && !v.seeking) finish(null);
        }
        r.cancel = () => finish(abort());
        events.forEach(k => v.addEventListener(k, check));
        check();
      });
    }

    // Never allocate one hardware decoder per shot for an entire long movie.
    // Incoming readers seek ahead during normal playback, without starting sound.
    function prepare(time, reset = false, ahead = 1.25) {
      const active = [];
      for (const [l, r] of readers) {
        if (l.end <= time || l.at > time + ahead) release(r);
      }
      for (const l of layers) {
        if (l.end <= time || l.at > time + ahead) continue;
        let r = readers.get(l);
        if (!r) {
          r = create(l);
          position(r, Math.max(time, l.at));
        } else if (reset) position(r, Math.max(time, l.at));
        if (at(l, time)) active.push(r);
      }
      return active;
    }
    function draw(active) {
      const w = canvas.width, h = canvas.height;
      g.fillStyle = '#000';
      g.fillRect(0, 0, w, h);
      for (const r of active) {
        if (r.layer.kind !== 'voice' && r.ready && r.el.readyState >= 2)
          drawVideo(g, r.el, r.layer, w, h);
      }
    }
    function stop() {
      session?.abort();
      session = null;
      cancelAnimationFrame(raf);
      for (const r of readers.values()) silence(r);
      if (playing) { playing = false; onState(false); }
    }
    function pause() {
      if (recording) cancelExport();
      else stop();
    }
    function fail(error, signal) {
      if (!current(signal)) return;
      const x = recording;
      stop();
      if (x) finishExport(x, error);
      else if (!cancelled(error)) report(error);
    }

    function activate(r, time, signal, now) {
      const v = r.el;
      if (v.error) throw Error('读取「' + r.layer.name + '」时中断。');
      if (!r.running) {
        connect(r);
        if (r.gain) r.gain.gain.value = r.layer.volume;
        r.running = true;
        r.syncAt = now;
        v.play().catch(e => {
          if (!r.running || !current(signal)) return;
          fail(Error(e.name === 'NotAllowedError' ? '浏览器未允许播放，请在此页面点击播放。' :
            '无法播放「' + r.layer.name + '」，请重新关联素材。'), signal);
        });
      }
      // The shared clock must continue through gaps and silent cutaways.
      // Correct significant drift, never continuously seek a running decoder.
      const target = sourceTime(r.layer, time);
      if (!v.seeking && !v.ended && v.readyState >= 2 &&
          Math.abs(v.currentTime - target) > .12 && now - r.syncAt > 350) {
        v.currentTime = target;
        r.syncAt = now;
      }
    }
    function show(active, signal, now) {
      for (const r of active) activate(r, t, signal, now);
      draw(active);
      onTime(t);
      if (recording) recording.progress(t / duration);
    }

    async function tick(signal) {
      if (!current(signal)) return;
      try {
        let now = performance.now();
        // MediaRecorder follows wall time. If a hidden tab is throttled, fail
        // explicitly instead of returning a long freeze as a finished cut.
        if (recording && now - last > 800)
          throw Error('录制时预览暂停过久，请将此页面保持在前台后重新导出。');
        t = Math.min(duration, (now - zero) / 1000);
        last = now;
        if (t >= duration) {
          const x = recording;
          onTime(duration);
          stop();
          if (x && recording === x) {
            try {
              x.progress(1);
              x.rec.stop();
              x.timer = setTimeout(() => finishExport(x, Error('封装超时，请重新导出。')), 15000);
            } catch { finishExport(x, Error('视频封装中断，请重新导出。')); }
          }
          return;
        }
        const active = prepare(t);
        if (active.some(r => !r.ready)) {
          for (const r of active) if (r.running) silence(r);
          await Promise.all(active.map(r => r.pending));
          if (!current(signal)) return;
          for (const r of active) if (r.error) throw r.error;
          if (recording && performance.now() - now > 180)
            throw Error('素材读取延迟，请关闭其他占用较大的应用后重试。');
          now = last = performance.now();
          zero = now - t * 1000;
        }
        show(active, signal, now);
        if (current(signal)) raf = requestAnimationFrame(() => tick(signal));
      } catch (e) { fail(e, signal); }
    }
    async function cue(value, run) {
      if (disposed) return false;
      stop();
      session = new AbortController();
      const signal = session.signal;
      try {
        t = clamp(numeric(value), 0, duration);
        playing = run && t < duration;
        if (playing) onState(true);
        onTime(t);
        const active = prepare(sample(t), true, playing ? 1.25 : 0);
        // resume() is invoked on the click stack, before waiting for any seeks.
        await Promise.all([playing ? unlock() : null, ...active.map(r => r.pending)]);
        if (!current(signal)) return false;
        for (const r of active) if (r.error) throw r.error;
        draw(active);
        if (playing) {
          if (recording) startExport(recording);
          last = performance.now();
          zero = last - t * 1000;
          show(active, signal, last);
          if (current(signal)) raf = requestAnimationFrame(() => tick(signal));
        }
        return true;
      } catch (e) {
        if (current(signal)) { draw([]); fail(e, signal); }
        return false;
      }
    }
    function load(items, seconds) {
      if (disposed) return Promise.resolve(false);
      pause();
      for (const r of readers.values()) release(r);
      duration = Math.max(0, numeric(seconds));
      layers = [];
      for (const input of items || []) {
        if (!input._file) continue;
        const start = numeric(input.at), trim = Math.max(0, numeric(input.in));
        const available = (numeric(input.length) || Infinity) - trim;
        const end = Math.min(duration, start + Math.min(numeric(input.duration), available));
        if (end <= Math.max(0, start)) continue;
        layers.push({...input, at:start, in:trim, end, volume:clamp(numeric(input.volume, 1), 0, 1)});
      }
      draw([]);
      return cue(0, false);
    }
    function seek(value) {
      if (recording) return Promise.resolve(false);
      return cue(value, playing);
    }
    function play() {
      if (recording || playing || !duration) return Promise.resolve(false);
      return cue(t >= duration ? 0 : t, true);
    }

    function startExport(x) {
      x.stream = canvas.captureStream(30);
      if (layers.some(canHear)) {
        x.bus = audio.createMediaStreamDestination();
        master.connect(x.bus);
        x.stream.addTrack(x.bus.stream.getAudioTracks()[0]);
      }
      const rec = x.rec = recorderFor(x.stream);
      const chunks = [];
      rec.ondataavailable = e => { if (e.data?.size) chunks.push(e.data); };
      rec.onerror = () => {
        if (recording !== x) return;
        stop();
        finishExport(x, Error('浏览器录制中断，请重试。'));
      };
      rec.onstop = () => {
        if (recording !== x) return;
        if (playing || !chunks.length) {
          stop();
          finishExport(x, Error('没有录完整，请保持页面在前台后重试。'));
        } else {
          const type = rec.mimeType || chunks[0].type || 'video/webm';
          finishExport(x, null, new Blob(chunks, {type}));
        }
      };
      rec.start(1000);
    }
    function finishExport(x, error, blob) {
      if (recording !== x) return;
      recording = null;
      clearTimeout(x.timer);
      if (x.rec && x.rec.state !== 'inactive') {
        try { x.rec.stop(); } catch {}
      }
      if (x.bus) master.disconnect(x.bus);
      x.stream?.getTracks().forEach(track => track.stop());
      if (error) x.reject(error);
      else x.resolve(blob);
    }
    function cancelExport() {
      const x = recording;
      if (!x) return;
      stop();
      finishExport(x, abort());
    }
    function exportVideo({onProgress = noop} = {}) {
      if (recording || disposed || !duration || !layers.length)
        return Promise.reject(Error('没有可导出的片段，或上一次导出尚未结束。'));
      if (!window.MediaRecorder || !canvas.captureStream || (!AC && layers.some(canHear)))
        return Promise.reject(Error('浏览器不支持录制混合声画，请使用新版 Chrome 或 Safari。'));
      return new Promise((resolve, reject) => {
        recording = {resolve, reject, progress:onProgress};
        cue(0, true);
      });
    }
    function destroy() {
      if (disposed) return;
      disposed = true;
      pause();
      for (const r of readers.values()) release(r);
      layers = [];
      master?.disconnect();
      if (audio) audio.close().catch(noop);
      master = audio = null;
    }
    return {load, seek, play, pause, destroy, exportVideo, cancelExport};
  };
})();
