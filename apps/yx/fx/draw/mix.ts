// Four sound-design studies. Geometry is in 960 × 540 units. Every pose is
// evaluated from clip time so seeking and offline rendering use the same cues.
type Context = CanvasRenderingContext2D
const ink = '#10111a', white = '#fff9e8', muted = '#a4a5b2'
const tracks = [
  { title: '推进', file: 'move-zoom-in.wav', color: '#ae9aff' },
  { title: '飞入', file: 'whoosh-fast-medium.wav', color: '#ffd350' },
  { title: '落地', file: 'impact-heavy-firm.wav', color: '#ff914f' },
]
const [, {color: gold}, {color: orange}] = tracks
const range = (v: number, a: number, b: number) => Math.min(1, Math.max(0, (v-a)/(b-a)))
function ease(v: number, a: number, b: number) {
  const p = range(v, a, b)
  return p*p*(3 - 2*p)
}

function panel(c: Context, x: number, y: number, w: number, h: number,
               radius: number, fill: string, edge: string, weight = 1.5) {
  c.beginPath()
  c.roundRect(x, y, w, h, radius)
  if (fill) { c.fillStyle = fill; c.fill() }
  c.lineWidth = weight
  c.strokeStyle = edge
  c.stroke()
}

function text(c: Context, value: string, x: number, y: number, size: number,
              color: string, maxWidth: number, left = false, mono = false) {
  const font = mono ? 'Menlo, monospace' : '"Arial Black", "PingFang SC", sans-serif'
  c.font = '700 ' + size + 'px ' + font
  const fit = Math.min(1, maxWidth / Math.max(1, c.measureText(value).width))
  if (fit < 1) c.font = '700 ' + size*fit + 'px ' + font
  c.textBaseline = 'middle'
  c.textAlign = left ? 'left' : 'center'
  c.fillStyle = color
  c.fillText(value, x, y)
}

// Stylised envelopes: zoom rises into a short cut, whoosh peaks near 40%,
// impact starts sharply and decays. No random state or frame-based noise.
function wave(c: Context, type: number, x: number, y: number, w: number, h: number, color: string) {
  const n = Math.round(w/3.6)
  c.lineWidth = 2.25
  c.lineCap = 'round'
  c.strokeStyle = color
  c.beginPath()
  for (let i = 0; i < n; i++) {
    const u = i / n
    const envelope = type === 0 ? Math.pow(u, 1.22) * (1-ease(u, .91, 1))
      : type === 1 ? Math.exp(-5.6*Math.abs(u-.395))
      : Math.exp(-4.5*u)
    const detail = .93 + .09*Math.sin(i*4.9) + .07*Math.cos(i*3.7)
    const amp = 1.15 + detail * envelope * (h/2 - 1)
    const px = x + (i+.5)*w/n
    c.moveTo(px, y-amp)
    c.lineTo(px, y+amp)
  }
  c.stroke()
}

// A chamfered key with a warm bevel and punched-out sound mark.
function keycap(c: Context, x: number, y: number, size: number, angle: number) {
  if (size < .5) return
  c.save()
  c.translate(x, y)
  c.rotate(angle)
  c.scale(size/160, size/160)
  const face = new Path2D()
  face.moveTo(-68,-71)
  for (const [px,py] of [[68,-71],[80,-59],[80,59],[68,71],[-68,71],[-80,59],[-80,-59]]) face.lineTo(px,py)
  face.closePath()
  const bevel = c.createLinearGradient(-80,0,80,0)
  bevel.addColorStop(0,'#d79924')
  bevel.addColorStop(.12,'#9b5e1e')
  bevel.addColorStop(1,'#af7218')
  c.fillStyle = bevel
  for (let i = 13; i > 0; i -= 2) {
    c.save()
    c.translate(-i*.27, i)
    c.fill(face)
    c.restore()
  }
  const enamel = c.createLinearGradient(-10,-72,15,72)
  enamel.addColorStop(0,'#ffdc70')
  enamel.addColorStop(.64,gold)
  enamel.addColorStop(1,'#ffc445')
  c.fillStyle = enamel
  c.fill(face)
  c.strokeStyle = '#fff0b077'
  c.lineWidth = 1.3
  c.stroke(face)
  c.fillStyle = ink
  const bars = [26,55,84,43,69,37,18]
  bars.forEach((h,i) => c.fillRect(-54+i*16.5,-h/2,9,h))
  c.restore()
}

// Original cues 919–971. The scan passes each column before the stack collapses.
function grid(c: Context, f: number, label: string) {
  const scan = -8 + 976 * ease(f, 6, 35)
  for (let i = 0; i < 15; i++) {
    const col = i%5, row = Math.floor(i/5), type = i%3
    const home = 480 + (col-2)*174
    const shift = row*1.6 + .5*col
    const fold = ease(f, 30+shift, 38+shift)
    if (fold >= 1) continue
    c.save()
    c.translate(home+(480-home)*fold, 237 + (row-1)*122*(1-fold))
    c.scale(1-.14*fold,1-.14*fold)
    panel(c,-74,-49,148,98,13,'#11121b','#494a5a')
    wave(c,type,-56,0,112,66,scan >= home ? tracks[type].color : muted)
    c.restore()
  }
  if (scan > 0 && scan < 960) {
    c.save()
    c.shadowBlur = 12
    c.shadowColor = '#ffd35088'
    c.fillStyle = gold
    c.fillRect(scan-1.5,45,3,380)
    c.restore()
  }
  const rise = ease(f, 35, 43)
  keycap(c, 480, 232, 184*rise, .33*(1-rise))
  text(c, label || (f < 39 ? '320 个音效' : '按动作匹配音效'), 480, 478, 36, white, 850)
}

// 972–1046. The next action starts where the preceding one left the key.
function pick(c: Context, f: number, label: string) {
  text(c, label || '按动作挑选音效', 480, 77, 42, white, 848)
  const zoom = ease(f,0,16), fly = ease(f,16,36), drop = ease(f,37,57)
  panel(c,50,136,370,326,19,'#11121bea','#555663')
  for (let i = 0; i < 3; i++) {
    const k = .34 + i*.22 + .125*zoom - .08*fly + .04*drop
    panel(c,235-184*k,299-160*k,368*k,320*k,13,'','#45475b')
  }
  keycap(c,171+64*fly,280-50*fly+104*drop,76+76*zoom,-.38*(1-fly))
  const cues = [15,36,60]
  tracks.forEach(({title,file,color}, i) => {
    const y = 136 + 114*i
    const active = f >= cues[i]
    const accent = active ? color : muted
    panel(c,458,y,452,98,13,active ? color+'0c' : '#11121bea',active ? color : '#626373',active ? 2.4 : 1.5)
    text(c,title,487,y+30,25,accent,160,true)
    text(c,file,487,y+69,16,white,238,true,true)
    wave(c,i,750,y+49,130,55,accent)
    if (active && f-cues[i] < 10) {
      const pulse = (f-cues[i])/10
      c.beginPath()
      c.arc(439,y+49,5+2*Math.sin(Math.PI*pulse),0,Math.PI*2)
      c.fillStyle = color
      c.fill()
    }
  })
}

// Flight and landing share the same choreography. Time is measured from
// the first contact with the floor, 24 or 35 frames into the two clips.
function movement(c: Context, beat: number, layered: boolean) {
  const fly = ease(beat,-9,0)
  const zoom = layered ? ease(beat,-14,0) : 1
  const x = 154+326*fly
  const lift = beat < 0 ? 42*(1-fly) + 27*Math.sin(Math.PI*fly)
    : 23*Math.exp(-.18*beat)*Math.max(0,Math.sin(.76*beat))
  const y = 212-lift
  c.beginPath()
  c.ellipse(x,281,85-.25*lift,8,0,0,Math.PI*2)
  c.fillStyle = '#06070cbf'
  c.fill()
  if (beat >= -9 && beat < 0) {
    c.fillStyle = gold
    for (let i=0; i<5; i++) {
      const length = (40+25*i) * Math.sin(Math.PI*range(beat,-10,1))
      c.fillRect(x-36-length,y-36+18*i,length,2)
    }
  }
  if (beat >= 0 && beat < 13) {
    const p = range(beat,0,13)
    c.save()
    c.globalAlpha *= 1-ease(p,.58,1)
    c.strokeStyle = orange
    c.lineWidth = 3
    c.beginPath()
    for (let i=0; i<24; i++) {
      const a = Math.PI*i/12
      if (Math.sin(a) > .55) continue
      const rx = 87 + p*137, ry = 60 + p*40
      c.moveTo(x+rx*Math.cos(a),201+ry*Math.sin(a))
      c.lineTo(x+(rx+32)*Math.cos(a),201+(ry+16)*Math.sin(a))
    }
    c.stroke()
    c.restore()
  }
  keycap(c,x,y,76+64*zoom,-.35*(1-fly))
  const phase = beat >= 0 ? '落地' : beat >= -9 ? '飞入' : '准备'
  text(c,phase,781,188,30,beat >= 0 ? orange : gold,124)
}

function timeline(c: Context, beat: number, layered: boolean, label: string) {
  text(c,label || (layered ? '三轨叠加' : '飞入与落地，分开卡点'),480,50,36,white,860)
  movement(c,beat,layered)
  const at = (frame: number) => 184 + 708*range(frame,-19,14)
  // SFX Kit lengths and sync offsets in seconds, converted to 30 fps.
  const clips = [[0,.489,.566],[-4,.096,.252],[0,.011,.3]]
  tracks.forEach(({color,title},i) => {
    const y = 312 + 72*i
    const mutedTrack = i === 0 && !layered
    text(c,title,101,y+29,26,mutedTrack ? '#81808e' : color,108)
    panel(c,184,y,708,58,10,'#11121bea','#363744')
    if (mutedTrack) {
      text(c,'静音',538,y+29,18,muted,100)
      return
    }
    const [cue,sync,duration] = clips[i]
    const start = cue-30*sync, end = start+30*duration
    const x = at(start), w = at(end)-x
    const playing = beat >= start && beat <= end
    panel(c,x,y+5,w,48,8,color+(playing ? '30' : '15'),color,playing ? 2 : 1.3)
    wave(c,i,x+5,y+29,w-10,39,color+(playing ? 'ff' : 'bb'))
  })
  c.fillStyle = '#ffffff4d'
  for (const cue of [-4,0]) c.fillRect(at(cue)-.75,307,1.5,212)
  const head = at(beat)
  c.fillStyle = white
  c.fillRect(head-1.5,307,3,215)
  c.beginPath()
  c.moveTo(head-8,304)
  c.lineTo(head+8,304)
  c.lineTo(head,316)
  c.fill()
}

export function mix(c: Context, id: string, t: number, label: string) {
  const p = range(t,0,1)
  switch (id) {
    case 'grid': return grid(c,p*53,label)
    case 'pick': return pick(c,p*75,label)
    case 'fly': return timeline(c,p*47-24,false,label)
    case 'layer': return timeline(c,p*64-35,true,label)
  }
}
