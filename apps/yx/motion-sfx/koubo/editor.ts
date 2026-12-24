// 在打包时引入本机现有的 Mediabunny。离线模板不会连接服务或请求其它文件。
import {
  BufferSource, BufferTarget, CanvasSource, EncodedAudioPacketSource, EncodedPacketSink,
  Input, MP4, Mp4OutputFormat, Output, canEncodeVideo,
} from 'mediabunny'
import { draw } from './draw'

export function mountEditor(root: ParentNode, name: string, standalone?: string) {
  const get = <T extends HTMLElement>(id: string) => root.querySelector('#'+id) as T
  const canvas = get<HTMLCanvasElement>('frame')
  const context = canvas.getContext('2d')!
  const clip = canvas.dataset.clip!
  const total = Number(canvas.dataset.frames)
  const poster = Number(canvas.dataset.poster)
  const video = get<HTMLVideoElement>('track')
  const title = get<HTMLInputElement>('label')
  const alpha = get<HTMLInputElement>('alpha')
  const seek = get<HTMLInputElement>('seek')
  const play = get<HTMLButtonElement>('play')
  const save = get<HTMLButtonElement>('save')
  const render = get<HTMLButtonElement>('export')
  const message = get('status')
  const rates = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-speed]'))
  const fps = 30
  const duration = total / fps
  let frame = poster
  let resume = false
  let request = 0
  const content = () => title.value.trim() || title.placeholder

  function paint(index: number) {
    frame = Math.min(total - 1, Math.max(0, index))
    draw(context, clip, frame, content(), alpha.checked)
    seek.value = String(frame)
    get('time').textContent = `${frame + 1} / ${total} 帧`
  }

  // 以媒体时钟驱动画布。第一次播放必须从第 0 帧起，避免跳过入场音。
  function tick() {
    const next = Math.min(total - 1, Math.floor(video.currentTime * fps))
    if (frame !== next) paint(next)
    if (!video.paused && !video.ended) request = requestAnimationFrame(tick)
  }
  function pause() {
    video.pause()
    cancelAnimationFrame(request)
    play.textContent = resume ? '继续播放' : '带声播放'
  }
  async function start(restart: boolean) {
    cancelAnimationFrame(request)
    if (restart || video.ended) {
      video.currentTime = 0
      paint(0)
    }
    message.textContent = ''
    try {
      await video.play()
    } catch (error) {
      if ((error as Error).name !== 'AbortError') message.textContent = '未能播放，请用支持 H.264 和 AAC 的浏览器打开模板。'
    }
  }
  video.onplaying = () => {
    resume = true
    play.textContent = '暂停'
    cancelAnimationFrame(request)
    tick()
  }
  video.onended = () => {
    resume = false
    pause()
    paint(total - 1)
  }
  video.onpause = () => {
    if (video.paused) pause()
  }
  play.onclick = () => video.paused ? void start(!resume) : pause()
  get('replay').onclick = () => {
    pause()
    void start(true)
  }
  seek.max = String(total - 1)
  seek.oninput = () => {
    resume = Number(seek.value) < total - 1
    pause()
    paint(Number(seek.value))
    video.currentTime = frame / fps
  }
  title.oninput = () => {
    resume = false
    pause()
    paint(poster)
  }
  alpha.onchange = () => paint(frame)
  for (const rate of rates) {
    rate.onclick = () => {
      for (const other of rates) other.setAttribute('aria-pressed', String(other === rate))
      video.playbackRate = Number(rate.dataset.speed)
    }
  }
  video.defaultPlaybackRate = video.playbackRate = Number(rates.find(el => el.getAttribute('aria-pressed') === 'true')?.dataset.speed || 1)
  paint(frame)

  function download(blob: Blob, suffix: string) {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = name + suffix
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 30000)
  }
  function surface() {
    const work = document.createElement('canvas')
    work.width = canvas.width
    work.height = canvas.height
    return work
  }
  get('png').onclick = () => {
    const png = surface()
    const index = frame
    draw(png.getContext('2d')!, clip, index, content(), true)
    png.toBlob(blob => {
      if (blob) download(blob, `-第${index + 1}帧.png`)
      else message.textContent = '保存失败，请重新选择一帧。'
    }, 'image/png')
  }
  save.onclick = () => {
    // 让浏览器将输入值转义成属性。不要将用户输入拼接到脚本或标记里。
    const original = standalone ? new DOMParser().parseFromString(standalone, 'text/html') : document
  const copy = original.documentElement.cloneNode(true) as HTMLElement
  for (const button of copy.querySelectorAll<HTMLElement>('[data-speed]')) {
    button.setAttribute('aria-pressed',String(Number(button.dataset.speed) === video.playbackRate))
  }
    copy.querySelector('#label')!.setAttribute('value', title.value)
    copy.querySelector('#alpha')!.toggleAttribute('checked', alpha.checked)
    copy.querySelector('#status')!.textContent = ''
    copy.querySelector('#play')!.textContent = '带声播放'
    download(new Blob(['<!doctype html>', copy.outerHTML], { type: 'text/html;charset=utf-8' }), '-自定义.html')
  }

  async function encode(text: string) {
    // 逐帧编码独立画布，避免实时录制丢帧。预览速度与透明 PNG 设置不改变成片。
    const work = surface()
    const ctx = work.getContext('2d')!
    const bitrate = 12_000_000
    if (typeof VideoEncoder === 'undefined' || !await canEncodeVideo('avc', {
      width: work.width, height: work.height, frameRate: fps, bitrate,
    })) throw Error('请在支持 H.264 编码的桌面浏览器中导出 MP4。')
    const bytes = standalone
      ? new Uint8Array(await (await fetch(video.src)).arrayBuffer())
      : Uint8Array.from(atob(video.src.split(',')[1]), ch => ch.charCodeAt(0))
    const input = new Input({ source: new BufferSource(bytes), formats: [MP4] })
    const target = new BufferTarget()
    const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target })
    try {
      const track = await input.getPrimaryAudioTrack()
      const decoderConfig = await track?.getDecoderConfig()
      if (!track || !decoderConfig || await track.getCodec() !== 'aac') throw Error('模板音轨不完整，请重新下载模板。')
      const sound = new EncodedAudioPacketSource('aac')
      const picture = new CanvasSource(work, { codec: 'avc', bitrate, keyFrameInterval: 1, latencyMode: 'quality' })
      output.addVideoTrack(picture, { frameRate: fps })
      output.addAudioTrack(sound)
      await output.start()
      // 复用该条 MP4 的 AAC 数据，不采集系统声音或麦克风。略去负时间戳的预滚包。
      let audioEnd = 0
      for await (const packet of new EncodedPacketSink(track).packets()) {
        if (packet.timestamp < 0 || packet.timestamp >= duration) continue
        const span = Math.min(packet.duration, duration - packet.timestamp)
        if (packet.timestamp > audioEnd + .001) throw Error('音轨有缺口，请重新下载模板。')
        await sound.add(span < packet.duration ? packet.clone({ duration: span }) : packet,
          audioEnd === 0 ? { decoderConfig } : undefined)
        audioEnd = packet.timestamp + span
      }
      if (duration - audioEnd > .001) throw Error('音轨时长不足，请重新下载模板。')
      sound.close()
      for (let i = 0; i < total; i++) {
        draw(ctx, clip, i, text, false)
        await picture.add(i / fps, 1 / fps)
        if (i % 4 === 0) message.textContent = `正在导出第 ${i + 1} / ${total} 帧…`
      }
      picture.close()
      await output.finalize()
      if (!target.buffer?.byteLength) throw Error('未生成 MP4，请重试。')
      return new Blob([target.buffer], { type: 'video/mp4' })
    } catch (err) {
      if (output.state === 'started') await output.cancel().catch(() => {})
      throw err
    } finally {
      input.dispose()
    }
  }

  render.onclick = async () => {
    pause()
    render.disabled = save.disabled = title.disabled = true
    message.textContent = '正在读取配套音效…'
    try {
      download(await encode(content()), '-带声.mp4')
      message.textContent = '已生成带声 MP4，请查看浏览器下载。'
    } catch (error) {
      message.textContent = '导出未完成。' + (error instanceof Error ? error.message : '请在桌面浏览器中重试。')
    } finally {
      render.disabled = save.disabled = title.disabled = false
    }
  }
  return pause
}
