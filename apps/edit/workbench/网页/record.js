/* 本页录制。设备、录制内容与提词只保留在当前对话框，采用后才交给剪辑台。 */
;(() => {
  'use strict'
  let active
  const clock = ms => {
    const s = Math.floor(ms / 1000)
    const two = n => String(n).padStart(2, '0')
    return (s >= 3600 ? two(Math.floor(s / 3600)) + ':' : '') + two(Math.floor(s / 60) % 60) + ':' + two(s % 60)
  }
  const stopTracks = stream => stream?.getTracks().forEach(t => t.stop())

  // Chromium can emit a streaming WebM with no duration, which the editor would see as
  // Infinity. Only patch an unindexed, unknown-sized live segment created by this dialog.
  // Reuse the encoded media slices and leave imported files and finite WebMs untouched.
  async function timedWebm(blob, ms) {
    if (!(ms > 0)) return blob
    try {
      const head = new Uint8Array(await blob.slice(0, 65536).arrayBuffer())
      function field(at, id = false) {
        if (!head[at]) throw Error()
        const n = Math.clz32(head[at]) - 23
        if (n > (id ? 4 : 8) || at + n > head.length) throw Error()
        const mask = 255 >> n
        let value = id ? head[at] : head[at] & mask
        let open = !id && value === mask
        for (let i = 1; i < n; i++) {
          value = value * 256 + head[at+i]
          open = open && head[at+i] === 255
        }
        return {at, n, value, open}
      }
      function element(i) {
        const id = field(i, true), size = field(i + id.n)
        const pos = size.at + size.n
        return {id:id.value, pos, size, end:pos + size.value}
      }
      const ebml = element(0)
      if (ebml.id !== 0x1a45dfa3 || ebml.size.open) return blob
      const segment = element(ebml.end)
      if (segment.id !== 0x18538067 || !segment.size.open) return blob
      const info = element(segment.pos)
      if (info.id !== 0x1549a966 || info.size.open || info.end > head.length) return blob
      let scale = 1000000
      for (let i = info.pos; i < info.end;) {
        const tag = element(i)
        if (tag.size.open || tag.end > info.end || tag.id === 0x4489 || tag.id === 0xbf) return blob
        if (tag.id === 0x2ad7b1) {
          scale = 0
          for (let j = tag.pos; j < tag.end; j++) scale = scale * 256 + head[j]
        }
        i = tag.end
      }
      if (!Number.isSafeInteger(scale) || scale <= 0) return blob
      const duration = new Uint8Array([0x44,0x89,0x88,0,0,0,0,0,0,0,0])
      new DataView(duration.buffer).setFloat64(3, ms * 1000000 / scale)
      const {at, n, value} = info.size
      let length = value + duration.length
      if (length >= 2 ** (7 * n) - 1) return blob
      for (let j = at + n - 1; j >= at; j--) {
        head[j] = length % 256
        length = Math.floor(length / 256)
      }
      head[at] |= 128 >> (n - 1)
      return new Blob([head.subarray(0, info.end), duration, blob.slice(info.end)], {type:blob.type})
    } catch { return blob }
  }

  window.llRecord = function llRecord({ kind = 'camera', text = '', onUse } = {}) {
    if (active) { active.focus(); return }
    const camera = kind === 'camera'
    const noun = camera ? '视频' : '音频'
    const device = camera ? '摄像头和麦克风' : '麦克风'
    const dialog = document.createElement('dialog')
    dialog.className = 'll-rec'
    dialog.setAttribute('aria-labelledby', 'll-rec-title')
    dialog.innerHTML = `
      <div class="lr-head">
        <h2 id="ll-rec-title"></h2>
        <button type="button" class="lr-close" aria-label="关闭录制窗口">×</button>
      </div>
      <div class="lr-body">
        <section class="lr-monitor" aria-label="录制预览">
          <div class="lr-display">
            <div class="lr-standby">
              <svg viewBox="0 0 48 48" width="42" height="42" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" stroke-width="2.6" aria-hidden="true">
                <path class="lr-camera" d="M7 11h20a3 3 0 0 1 3 3v20a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V14a3 3 0 0 1 3-3ZM30 20l13-8v24l-13-8Z"/>
                <path class="lr-audio" d="M24 5a7 7 0 0 0-7 7v10a7 7 0 0 0 14 0V12a7 7 0 0 0-7-7Zm-13 17a13 13 0 0 0 26 0M24 35v8m-8 0h16"/>
              </svg>
              <span></span>
            </div>
            <video playsinline hidden></video>
            <audio controls hidden></audio>
          </div>
          <div class="lr-readout">
            <span class="lr-state" role="status"></span>
            <meter min="0" max="100" value="0" aria-label="麦克风输入电平" hidden></meter>
            <time>00:00</time>
          </div>
        </section>
        <section class="lr-prompt">
          <div class="lr-row">
            <label for="ll-rec-script">提词稿</label>
            <button type="button" class="lr-reset">回到开头</button>
          </div>
          <textarea id="ll-rec-script" rows="6" placeholder="粘贴或直接写下想说的话。录制时自动滚动，提词不会录进画面。"></textarea>
          <div class="lr-row lr-speed">
            <label for="ll-rec-speed">滚动速度</label>
            <input type="range" id="ll-rec-speed" min="0" max="30" step="1" value="10">
            <output for="ll-rec-speed">1.0×</output>
          </div>
        </section>
      </div>
      <p class="lr-message" role="status"></p>
      <div class="lr-actions">
        <input type="file" hidden>
        <button type="button" class="lr-pick">选择本机文件</button>
        <button type="button" class="lr-back" hidden>返回上次录制</button>
        <button type="button" class="lr-redo" hidden>重录</button>
        <a class="lr-download" hidden>下载</a>
        <button type="button" class="lr-pause" hidden>暂停</button>
        <button type="button" class="lr-stop" hidden>停止</button>
        <button type="button" class="lr-main" autofocus></button>
      </div>`
    const $ = sel => dialog.querySelector(sel)
    const live = $('video'), player = camera ? live : $('audio')
    const script = $('textarea'), slider = $('input[type=range]'), picker = $('input[type=file]')
    const meter = $('meter'), timer = $('time'), status = $('.lr-state')
    const primary = $('.lr-main'), pause = $('.lr-pause'), stop = $('.lr-stop'), save = $('.lr-download')
    const standby = $('.lr-standby'), msg = $('.lr-message')
    const fallback = '也可以用手机录好，再点“选择本机' + noun + '”导入。'
    const readyText = '可先试一下麦克风。点“开始录制”后提词自动滚动，速度调到 0 可手动翻稿。'
    const title = camera ? '拍摄口播' : '录制旁白'
    $('#ll-rec-title').textContent = title
    dialog.dataset.kind = kind
    script.value = String(text || '')
    picker.accept = camera ? 'video/*,.mp4,.mov,.webm,.m4v,.mkv' : 'audio/*,.m4a,.aac,.wav,.mp3,.flac,.ogg,.weba,.webm'
    $('.lr-pick').textContent = '选择本机' + noun
    const canRecord = Boolean(window.isSecureContext && navigator.mediaDevices?.getUserMedia && window.MediaRecorder)
    const mimeTypes = camera ?
      ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9,opus', 'video/webm'] :
      ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus']
    let state = 'idle', closed = false, request = 0
    let stream, recorder, file, url, context, analyser, samples
    let elapsed = 0, from = 0, last = 0, offset = 0, raf, failsafe, reason = ''
    let takeDuration = 0
    const message = (value, error = false) => {
      msg.textContent = value
      msg.classList.toggle('lr-error', error)
    }

    function show(mode, value, error = false) {
      state = dialog.dataset.state = mode
      const reviewing = mode === 'review' || mode === 'using'
      const capturing = mode === 'recording' || mode === 'paused'
      const pending = mode === 'waiting' || mode === 'finishing' || mode === 'using'
      const monitoring = mode === 'ready' || capturing
      status.textContent = {idle:'待录制',waiting:'等待设备授权',ready:'设备已就绪',recording:'录制中',
        paused:'已暂停',finishing:'正在保存',review:camera ? '回看' : '试听',using:'正在采用'}[mode]
      standby.hidden = reviewing || (camera && monitoring)
      $('.lr-standby span').textContent = monitoring ? (analyser ? '麦克风输入' : '麦克风已开启') :
        (mode === 'waiting' ? '请在浏览器中允许访问' : mode === 'finishing' ? '正在整理录制内容' : device + '未开启')
      live.hidden = !(camera && (monitoring || reviewing))
      $('audio').hidden = camera || !reviewing
      meter.hidden = !analyser || !monitoring
      pause.hidden = stop.hidden = !capturing
      pause.textContent = mode === 'paused' ? '继续' : '暂停'
      primary.hidden = capturing || (mode === 'idle' && !canRecord)
      primary.disabled = pending
      primary.textContent = {idle:'启用' + device,waiting:'等待授权',ready:'开始录制',finishing:'保存中',
        review:'采用' + noun,using:'正在采用'}[mode] || '开始录制'
      $('.lr-back').hidden = !(file && ['ready','idle','waiting'].includes(mode))
      $('.lr-redo').hidden = mode !== 'review' || !canRecord
      $('.lr-pick').hidden = !['idle','review','waiting'].includes(mode)
      save.hidden = mode !== 'review'
      if (value !== undefined) message(value, error)
    }

    function tick(now) {
      if (closed || !stream) return
      if (state === 'recording') {
        timer.textContent = clock(elapsed + now - from)
        if (script.value && script !== document.activeElement && +slider.value > 0) {
          if (Math.abs(script.scrollTop - offset) > 2) offset = script.scrollTop
          const max = Math.max(0, script.scrollHeight - script.clientHeight)
          offset = Math.min(max, offset + Math.max(0, Math.min(now-last, 120)) * Number(slider.value) * .0024)
          script.scrollTop = offset
        }
      }
      if (analyser) {
        analyser.getByteTimeDomainData(samples)
        let sum = 0
        for (const x of samples) sum += ((x - 128) / 128) ** 2
        meter.value = Math.min(100, Math.sqrt(sum / samples.length) * 350)
      }
      last = now
      raf = requestAnimationFrame(tick)
    }

    function release() {
      ++request
      cancelAnimationFrame(raf)
      clearTimeout(failsafe)
      stopTracks(stream)
      stream = null
      live.srcObject = null
      context?.close().catch(() => {})
      context = analyser = samples = null
      meter.value = 0
    }

    function clearPlayer() {
      player.pause()
      player.removeAttribute('src')
      player.load()
    }
    function forget() {
      if (url) URL.revokeObjectURL(url)
      url = file = null
      save.removeAttribute('href')
    }
    function review(next, duration, note = '') {
      release()
      clearPlayer()
      if (next !== file) {
        forget()
        file = next
        url = URL.createObjectURL(file)
        takeDuration = duration
      }
      timer.textContent = clock(takeDuration)
      player.controls = true
      player.muted = false
      player.src = url
      save.href = url
      save.download = file.name
      show('review', note || file.name + ' · 仅在本页暂存，关闭前可下载留存。', Boolean(note))
    }

    async function enable() {
      if (!canRecord || !['idle','review'].includes(state)) return
      const current = ++request
      clearPlayer()
      timer.textContent = '00:00'
      show('waiting', '仅在本机预览，点“开始录制”后才会录入。' + fallback)
      const AC = window.AudioContext || window.webkitAudioContext
      try {
        if (AC) {
          context = new AC()
          context.resume().catch(() => {})
        }
      } catch { context = null }
      try {
        const incoming = await navigator.mediaDevices.getUserMedia({
          audio:true, video:camera ? {facingMode:{ideal:'user'},width:{ideal:1920},height:{ideal:1080},frameRate:{ideal:30}} : false
        })
        if (closed || request !== current) { stopTracks(incoming); return }
        stream = incoming
        for (const track of stream.getTracks()) track.addEventListener('ended', () => {
          if (current !== request || closed) return
          if (recorder) finish('设备已断开，请检查已录部分。')
          else { release(); show('idle', '设备已断开。' + fallback, true) }
        })
        if (camera) {
          live.controls = false
          live.muted = true
          live.srcObject = stream
          live.play().catch(() => {})
        }
        if (context) {
          try {
            analyser = context.createAnalyser()
            analyser.fftSize = 1024
            samples = new Uint8Array(analyser.fftSize)
            context.createMediaStreamSource(stream).connect(analyser)
          } catch { analyser = null }
        }
        show('ready', readyText)
        tick(performance.now())
      } catch (e) {
        if (closed || current !== request) return
        release()
        const why = {NotAllowedError:'未获授权，或当前网页不允许调用设备。请检查浏览器权限。',NotFoundError:'没有找到可用的' + device + '。',
          NotReadableError:'设备可能正被其他应用占用。',SecurityError:'浏览器限制了设备访问。'}[e.name]
        show('idle', (why || '无法打开' + device + '。') + fallback, true)
      }
    }

    function begin() {
      if (state !== 'ready' || !stream) return
      const chunks = []
      reason = ''
      for (const type of [...mimeTypes, '']) {
        try {
          if (type && MediaRecorder.isTypeSupported && !MediaRecorder.isTypeSupported(type)) continue
          const rec = type ? new MediaRecorder(stream, {mimeType:type}) : new MediaRecorder(stream)
          rec.ondataavailable = e => { if (!closed && rec === recorder && e.data.size) chunks.push(e.data) }
          rec.onerror = () => { if (rec === recorder) finish('录制中断，请检查已录部分。') }
          rec.onstop = async () => {
            if (closed || rec !== recorder) return
            if (state === 'recording') elapsed += performance.now() - from
            recorder = null
            release()
            if (!chunks.length) {
              show('idle', '没有录到内容，请重新录制。' + fallback, true)
              return
            }
            const mime = (rec.mimeType || chunks[0].type || type).split(';')[0].trim().toLowerCase()
            const ext = mime.includes('mp4') ? (camera ? 'mp4' : 'm4a') : mime.includes('ogg') ? 'ogg' : 'webm'
            const stamp = new Date().toISOString().replace(/\D/g,'').slice(0,14)
            const name = (camera ? '口播' : '旁白') + '-' + stamp + '.' + ext
            const recorded = new Blob(chunks, {type:mime})
            const data = ext === 'webm' ? await timedWebm(recorded, elapsed) : recorded
            if (!closed) review(new File([data], name, {type:mime}), elapsed, reason)
          }
          recorder = rec
          rec.start(1000)
          elapsed = 0
          from = last = performance.now()
          script.scrollTop = offset = 0
          show('recording', '点击提词稿可随时改稿，离开输入框后继续滚动。')
          return
        } catch { recorder = null }
      }
      release()
      show('idle', '这个浏览器无法录制当前格式。' + fallback, true)
    }

    function finish(why = '') {
      if (!recorder || state === 'finishing') return
      if (state === 'recording') elapsed += performance.now() - from
      reason = why
      show('finishing', '正在生成本地预览。')
      const rec = recorder
      failsafe = setTimeout(() => rec.onstop?.(), 5000)
      try { if (rec.state !== 'inactive') rec.stop() } catch { rec.onstop?.() }
      stopTracks(stream)
    }
    function dispose() {
      if (closed) return
      closed = true
      try { if (recorder && recorder.state !== 'inactive') recorder.stop() } catch {}
      recorder = null
      release()
      clearPlayer()
      forget()
      window.removeEventListener('pagehide', dispose)
      document.removeEventListener('visibilitychange', hide)
      if (dialog.open) dialog.close()
      dialog.remove()
      active = null
    }
    function close() {
      if (recorder) return finish('已停止并保留预览。可先下载或采用，再关闭。')
      if (state !== 'using') dispose()
    }
    function hide() {
      if (!document.hidden || closed) return
      if (recorder) finish('切换页面后录制已停止，已录部分保留在这里。')
      else if (state === 'ready') { release(); show('idle','切换页面后已关闭设备，可重新启用。') }
      else player.pause()
    }
    primary.onclick = async () => {
      if (state === 'idle') return enable()
      if (state === 'ready') return begin()
      if (state !== 'review' || !file) return
      player.pause()
      show('using', '正在交给剪辑台。')
      try {
        if (typeof onUse !== 'function' || await onUse(file) === false) throw Error()
        dispose()
      } catch {
        if (!closed) show('review','未能导入剪辑台。录制内容仍在，可下载后手动导入。',true)
      }
    }
    pause.onclick = () => {
      try {
        if (state === 'recording') {
          recorder.pause()
          elapsed += performance.now() - from
          timer.textContent = clock(elapsed)
          show('paused','已暂停录制和提词，可修改稿子后继续。')
        } else if (state === 'paused') {
          recorder.resume()
          from = last = performance.now()
          show('recording', '继续录制。')
        }
      } catch { finish('浏览器无法暂停或继续，已保留录制内容。') }
    }
    stop.onclick = () => finish()
    $('.lr-close').onclick = close
    $('.lr-back').onclick = () => review(file, takeDuration)
    $('.lr-redo').onclick = enable
    $('.lr-pick').onclick = () => { picker.value=''; picker.click() }
    picker.onchange = () => {
      const f = picker.files?.[0]
      if (!f || closed || !['idle','waiting','review','ready'].includes(state)) return
      const matches = camera ? /\.(mp4|mov|m4v|mkv|webm)$/i : /\.(m4a|wav|mp3|aac|ogg|flac|weba|webm)$/i
      const unknown = !f.type || f.type === 'application/octet-stream'
      const valid = unknown ? matches.test(f.name) : f.type.startsWith(camera ? 'video/' : 'audio/')
      if (!valid || !f.size) { message('请选择有效的' + noun + '文件。',true); return }
      review(f, 0)
    }
    player.onloadedmetadata = () => {
      if (state === 'review' && Number.isFinite(player.duration)) timer.textContent = clock(player.duration * 1000)
    }
    player.onerror = () => {
      if (state === 'review' && player.getAttribute('src') === url)
        message('当前浏览器无法预览该格式，可下载原文件或改选其他' + noun + '。',true)
    }
    $('.lr-reset').onclick = () => { script.scrollTop = offset = 0 }
    slider.oninput = () => {
      const speed = Number(slider.value)
      const label = speed === 0 ? '手动' : (speed / 10).toFixed(1) + '×'
      $('output').value = label
      slider.setAttribute('aria-valuetext', label)
    }
    slider.oninput()
    dialog.addEventListener('cancel', e => { e.preventDefault(); close() })
    dialog.addEventListener('close', dispose)
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('pagehide', dispose)
    show('idle', canRecord ? '仅在本机录制。点击启用后才会申请设备权限，也可以直接选择已有文件。' :
      '当前浏览器无法使用录制设备。' + fallback, !canRecord)
    document.body.append(dialog)
    active = dialog
    dialog.showModal()
  }
})()

