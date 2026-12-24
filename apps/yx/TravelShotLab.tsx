import {inspectSources, downloadVerified} from "./travelCheck";
import { useEffect, useRef, useState } from "react";
import { Download, Film, FolderOpen, Pause, Play, Shuffle, X } from "lucide-react";
import { Button } from "@/components/ui";
import { paintTravel, shotTime } from "@/pages/travelPainter";
import { paintOkinawa, okiTime } from "@/pages/okinawaPainter";
import { renderTravel } from "@/pages/travelExport";
import "@/pages/TravelShotLab.css";

const base = "/assets/yingxu-travel-fx";
const okiBase = base + "/okinawa";
const names = ["海边指天", "机场登机", "水下张臂", "鱼群游过", "筷子递食", "一口咬下", "举杯", "落槌"];
type Shot = HTMLVideoElement | HTMLImageElement;
type Source = { name: string; index: number; file?: File; path?: string };
type Cut = { shots: Shot[]; sources: Source[]; urls: string[]; seed: number };

const okiNames = ["船上挥手", "船头", "戴面镜", "潜伴", "水下张臂", "近景比耶", "水下合影", "夕阳", "迎浪", "海边合影",
  "迎向小岛", "珊瑚", "海面双人照一", "海面双人照二", "晚霞", "海滩"];
const preset = okiNames.map((name, index) => ({
  name, index, path: okiBase + "/" + index + ([5, 6, 12, 13].includes(index) ? ".jpg" : ".mp4"),
}));
const story = [
  { start: 0, title: "出海", slots: [0, 1], action: "挥手的画面缩进胶片" },
  { start: 2.9, title: "入水", slots: [2, 3, 4], action: "横向抽片，烧白后推入水下" },
  { start: 6.05, title: "留影", slots: [5, 6], action: "两张相纸弹出，依次显影" },
  { start: 7, title: "日落", slots: [7, 8, 9], action: "挂起三幅竖拍，合影居中" },
];

function arrangeOkinawa(previous?: Cut): Source[] {
  // Switch whole units. Slots 5 and 6 always belong to the same pair.
  const chosen = previous ? [...previous.sources] : preset.slice(0, 10);
  const units = [[1, 10], [3, 11], [5, 12], [7, 14], [8, 15]];
  const count = 2 + Math.floor(Math.random() * (units.length - 1));
  for (let i = 0; i < count; i++) {
    const [slot, alternate] = units.splice(Math.floor(Math.random() * units.length), 1)[0];
    const index = chosen[slot].index === slot ? alternate : slot;
    chosen[slot] = preset[index];
    if (slot === 5) chosen[6] = preset[index + 1];
  }
  return chosen;
}

function arrange(files: File[], previous?: Cut): Source[] {
  const pool: Source[] = files.length
    ? files.map((file, index) => ({ file, index, name: file.name }))
    : names.map((name, index) => ({ name, index }));
  const pairs = Array.from({ length: Math.ceil(pool.length / 2) }, (_, i) =>
    [pool[i * 2], pool[(i * 2 + 1) % pool.length]]);
  for (let i = pairs.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pairs[i], pairs[j]] = [pairs[j], pairs[i]];
  }
  if (pairs.length > 1 && pairs[0][0].index === previous?.sources[0].index) pairs.push(pairs.shift()!);
  return Array.from({ length: 4 }, (_, i) => pairs[i % pairs.length]).flat();
}

function dispose(cut?: Cut) {
  cut?.shots.forEach(el => {
    if (el instanceof HTMLVideoElement) {
      el.pause();
      el.removeAttribute("src");
      el.load();
    } else el.removeAttribute("src");
  });
  cut?.urls.forEach(url => URL.revokeObjectURL(url));
}

function loadSource(cut: Cut, src: Source) {
  const url = src.file ? URL.createObjectURL(src.file) : src.path ?? base + "/shots/" + src.index + ".mp4";
  if (src.file) cut.urls.push(url);
  const el = src.file?.type.startsWith("image/") || src.path?.endsWith(".jpg") ? new Image() : document.createElement("video");
  cut.shots.push(el);
  return new Promise<void>((resolve, reject) => {
    const fail = () => reject(new Error(src.path ? "暂时无法读取冲绳素材「" + src.name + "」，请重试。" : "无法读取「" + src.name + "」，请换用浏览器支持的图片或视频。"));
    const timeout = window.setTimeout(fail, 25000);
    const done = (ok: boolean) => {
      clearTimeout(timeout);
      el.onerror = el.onload = null;
      if (el instanceof HTMLVideoElement) el.onloadeddata = null;
      if (ok) resolve(); else fail();
    };
    el.onerror = () => done(false);
    if (el instanceof HTMLVideoElement) {
      el.muted = el.loop = el.playsInline = true;
      el.preload = "auto";
      el.onloadeddata = () => done(el.videoWidth > 0 && el.duration > 0);
    } else el.onload = () => done(el.naturalWidth > 0);
    el.src = url;
  });
}

function sync(shot: Shot, i: number, t: number, playing: boolean, atTime: typeof shotTime) {
  if (!(shot instanceof HTMLVideoElement) || !shot.duration) return;
  const offset = Math.max(0, atTime(i, t));
  const position = offset % shot.duration;
  const rate = (atTime(i, t + 0.025) - offset) * 40;
  const moving = playing && rate > 0.1;
  if (Math.abs(shot.currentTime - position) > (moving ? 0.14 : 0.04) && !shot.seeking)
    shot.currentTime = position;
  if (moving) {
    const speed = Math.max(0.25, Math.min(4, rate));
    if (Math.abs(shot.playbackRate - speed) > 0.05) shot.playbackRate = speed;
    if (shot.paused) void shot.play().catch(() => {});
  } else if (!shot.paused) shot.pause();
}

type TripProps = { okinawa: boolean; onTripChange: (okinawa: boolean) => void };

export default function TravelShotLab({ okinawa, onTripChange }: TripProps) {
  const sample = okinawa ? okiBase + "/sample.mp4" : base + "/travel.mp4";
  const [consent,setConsent]=useState(false);
  const reviewMedia=useRef<Awaited<ReturnType<typeof inspectSources>>|undefined>(undefined);
  const musicFile=useRef<File|null>(null);
  const [selectedMusic,setSelectedMusic]=useState('');
  useEffect(()=>()=>{if(selectedMusic)URL.revokeObjectURL(selectedMusic)},[selectedMusic]);
  const soundtrack=selectedMusic||sample;
  const [checking,setChecking]=useState(false);
  const filename = okinawa ? "冲绳篇-" : "旅行镜头-";
  const paint = okinawa ? paintOkinawa : paintTravel;
  const atTime = okinawa ? okiTime : shotTime;
  const [sampleTime, setSampleTime] = useState(0);
  const [view, setView] = useState<"closed" | "sample" | "mix">("closed");
  const [loading, setLoading] = useState(false);
  const [recording, setRecording] = useState(false);
  const offline = useRef<AbortController | null>(null);
  const [encoding,setEncoding] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [order, setOrder] = useState<Source[]>([]);
  const [notice, setNotice] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const canvas = useRef<HTMLCanvasElement>(null);
  const player = useRef<HTMLVideoElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const cut = useRef<Cut | undefined>(undefined);
  const pending = useRef<Cut | undefined>(undefined);
  const frame = useRef(0);
  const recorder = useRef<MediaRecorder | null>(null);
  const sound = useRef<{ context: AudioContext; audio: HTMLAudioElement; output: MediaStreamAudioDestinationNode } | null>(null);

  useEffect(() => {
    const samplePlayer = player.current;
    return () => {
      samplePlayer?.pause();
    };
  }, []);

  useEffect(() => () => {
    cancelAnimationFrame(frame.current);
    offline.current?.abort();
    const rec = recorder.current;
    if (rec) {
      rec.onstop = rec.onerror = null;
      if (rec.state !== "inactive") rec.stop();
      rec.stream.getTracks().forEach(track => track.stop());
    }
    sound.current?.audio.pause();
    void sound.current?.context.close();
    dispose(cut.current);
    dispose(pending.current);
    pending.current = undefined;
  }, []);

  function prepareAudio() {
    if (!sound.current) {
      const context = new AudioContext();
      const audio = new Audio(soundtrack);
      audio.preload = "auto";
      const output = context.createMediaStreamDestination();
      const source = context.createMediaElementSource(audio);
      source.connect(output);
      source.connect(context.destination);
      sound.current = { context, audio, output };
    }
    void sound.current.context.resume().catch(() => {});
    return sound.current;
  }

  function pause() {
    cancelAnimationFrame(frame.current);
    player.current?.pause();
    sound.current?.audio.pause();
    cut.current?.shots.forEach(el => { if (el instanceof HTMLVideoElement) el.pause(); });
    setPlaying(false);
  }

  function draw(t: number, running: boolean) {
    const current = cut.current;
    const ctx = canvas.current?.getContext("2d");
    if (!current || !ctx) return;
    current.shots.forEach((el, i) => sync(el, i, t, running, atTime));
    paint(ctx, Math.min(9.999, t), current.shots, current.seed);
    setTime(t);
  }

  function stopRecording(discard = false) {
    if(offline.current){
      offline.current.abort();
      offline.current=null;
      setEncoding(false);
      setChecking(false);
      setRecording(false);
      return;
    }
    const rec = recorder.current;
    if (!rec) return;
    if (discard) {
      rec.onstop = null;
      recorder.current = null;
      setRecording(false);
    }
    if (rec.state !== "inactive") rec.stop();
    if (discard) rec.stream.getTracks().forEach(track => track.stop());
  }

  function start(from = 0, exporting = false) {
    pause();
    setNotice("");
    const t0 = from >= 9.98 ? 0 : from;
    const { audio, output } = prepareAudio();
    audio.currentTime = t0;
    draw(t0, false);
    if (exporting) {
      try {
        const mimeType = ["video/mp4;codecs=avc3.42002a,mp4a.40.2", "video/webm;codecs=vp8,opus", "video/mp4", "video/webm"]
          .find(type => MediaRecorder.isTypeSupported(type));
        if (!mimeType) throw new Error();
        const stream = canvas.current!.captureStream(30);
        stream.addTrack(output.stream.getAudioTracks()[0].clone());
        const rec = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 9000000 });
        recorder.current = rec;
        const chunks: Blob[] = [];
        rec.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
        rec.onerror = () => {
          stopRecording(true);
          pause();
          setNotice("录制中断，请保持页面在前台并重试。");
        };
        rec.onstop = () => {
          stream.getTracks().forEach(track => track.stop());
          recorder.current = null;
          setRecording(false);
          if (!chunks.length) { setNotice("没有录到画面，请重试。"); return; }
          const blob = new Blob(chunks, { type: rec.mimeType || mimeType });
          const task=new AbortController();
          offline.current=task;
          setRecording(true);
          void reviewAndSave(blob,task).finally(()=>{
            if(offline.current===task){offline.current=null;setRecording(false)}
          });
        };
        setRecording(true);
      } catch {
        stopRecording(true);
        setNotice("当前浏览器无法导出有声画布，请使用支持 MediaRecorder 的浏览器。");
        return;
      }
    }
    setPlaying(true);
    const fail = () => {
      stopRecording(true);
      pause();
      setNotice("无法播放，请检查样片声音是否可用，或点播放重试。");
    };
    const loop = () => {
      const t = audio.ended ? 10 : Math.min(10, audio.currentTime);
      draw(t, t < 10);
      if (t >= 10) { pause(); if(recorder.current) stopRecording(); }
      else if (audio.error) fail();
      else frame.current = requestAnimationFrame(loop);
    };
    void audio.play().then(() => {
      if (audio.paused) return;
      if (exporting) recorder.current?.start();
      loop();
    }).catch(error => { if (error.name !== "AbortError") fail(); });
  }

  async function reviewAndSave(file:Blob,task:AbortController) {
    setChecking(true);
    setNotice("逐段核对组合画面、声音和剪口…");
    try {
      await downloadVerified(file,filename,okinawa,task.signal,reviewMedia.current);
      setNotice("视听核验通过，已开始下载当前版本。");
    } catch(error) {
      if(!task.signal.aborted)setNotice(error instanceof Error ? error.message : "视听核验未完成，仅保留本机预览。");
    } finally {
      reviewMedia.current=undefined;
      if(offline.current===task)setChecking(false);
    }
  }

  async function exportCut() {
    const host=canvas.current, current=cut.current;
    if(!host || !current || recording || offline.current || !consent || !selectedMusic) return;
    pause();setTime(0);setConsent(false);setRecording(true);setChecking(true);
    const task=new AbortController();
    offline.current=task;
    try {
      reviewMedia.current=await inspectSources(current.sources,current.shots,task.signal,setNotice,musicFile.current||sample);
      task.signal.throwIfAborted();
      setChecking(false);setEncoding(true);
      let file:Blob;
      try {
        // A local File is available to media elements, while connect-src deliberately excludes blob URLs.
        if(musicFile.current){
          offline.current=null;
          setEncoding(false);setRecording(false);
          start(0,true);
          return;
        }
        file=await renderTravel(host,current.shots,current.seed,soundtrack,task.signal,setTime,okinawa);
      } catch {
        if(task.signal.aborted)return;
        // Only an encoder failure can use the recorder. Rejections never trigger a fallback.
        offline.current=null;
        setEncoding(false);setRecording(false);
        start(0,true);
        return;
      }
      if(!task.signal.aborted){
        setEncoding(false);
        await reviewAndSave(file,task);
      }
    } catch(error){
      if(!task.signal.aborted)setNotice(error instanceof Error ? error.message : "镜头核验未通过，未开放下载。");
    } finally {
      if(offline.current===task){
        offline.current=null;
        setRecording(false);setEncoding(false);setChecking(false);
      }
    }
  }

  async function generate(selection = files) {
    setConsent(false);
    pause();
    setNotice("");
    setLoading(true);
    setView("mix");
    const next: Cut = { shots: [], urls: [], sources: okinawa ? arrangeOkinawa(cut.current) : arrange(selection, cut.current), seed: Math.floor(Math.random() * 0x7fffffff) };
    pending.current = next;
    try {
      prepareAudio();
      await Promise.all(next.sources.map(src => loadSource(next, src)));
      if (pending.current !== next) return;
      dispose(cut.current);
      cut.current = next;
      setFiles(selection);
      setOrder(next.sources);
      start();
    } catch (error) {
      if (pending.current !== next) return;
      if (cut.current !== next) dispose(next);
      setNotice(error instanceof Error ? error.message : "未能读取素材，请重试。");
    } finally {
      if (pending.current === next) {
        pending.current = undefined;
        setLoading(false);
      }
    }
  }
  const busy = loading || recording;
  const mixed = view === "mix" && order.length > 0;
  const currentTime = view === "sample" ? sampleTime : time;
  const sequence = mixed ? order : preset;
  return <section className="yx-shotlab" aria-label="旅行自动选镜">
    <div className="yx-shotlab-bar">
      <div className="yx-shotlab-title"><Film size={19} /><div><strong>旅行自动选镜</strong><small>10 秒 · 4∶3 · {okinawa ? "冲绳四段故事" : "四组动作配对"}</small></div></div>
      <div className="yx-shotlab-modes" role="group" aria-label="旅行选镜模式">
        <button type="button" aria-pressed={!okinawa} disabled={busy} onClick={() => { if (okinawa) onTripChange(false); }}>旅行混剪</button>
        <button type="button" aria-pressed={okinawa} disabled={busy} onClick={() => { if (!okinawa) onTripChange(true); }}>冲绳篇</button>
      </div>
      <Button disabled={busy} onClick={() => {
        pause(); setSampleTime(0); setNotice(""); setView("sample");
        if (player.current) { player.current.currentTime = 0; void player.current.play().catch(() => {}); }
      }}><Play size={15} />看样片</Button>
      <Button variant="primary" disabled={busy} onClick={() => void generate()}><Shuffle size={15} />{loading ? "读取中…" : mixed ? "换一组" : "自动生成镜头"}</Button>
      {!okinawa && <>
      <input ref={input} hidden type="file" multiple accept="image/*,video/*" aria-label="选择本机图片或视频" onChange={e => {
        const selected = Array.from(e.currentTarget.files || []);
        e.currentTarget.value = "";
        if (selected.length) void generate(selected);
      }} />
      <Button disabled={busy} onClick={() => input.current?.click()}><FolderOpen size={15} />选本地素材</Button>
      </>}
      <Button disabled={busy || !mixed || !consent || !selectedMusic} onClick={() => void exportCut()}><Download size={15}/>{checking ? "核验中…" : recording ? "导出中…" : "核验并下载组合"}</Button>
      {view !== "closed" && <Button variant="ghost" aria-label="收起播放器" disabled={busy} onClick={() => { pause(); setView("closed"); setNotice(""); }}><X size={16} /></Button>}
    </div>
    {mixed && <label className="yx-shotlab-review">正式导出需要独立配乐。可预览原样片声音，不能用它代替音乐分轨。
      <input type="file" disabled={busy} accept="audio/*,.m4a,.wav,.mp3" aria-label="选择独立配乐，至少十秒"
        onChange={e=>{
          const file=e.currentTarget.files?.[0];pause();setConsent(false);
          if(sound.current){sound.current.audio.pause();void sound.current.context.close();sound.current=null}
          musicFile.current=file||null;
          setSelectedMusic(file?URL.createObjectURL(file):'');
          setNotice(file?'将使用所选配乐的前十秒，请先试听。':'已清除自选配乐。')
        }}/>
    </label>}
    {mixed && <label className="yx-shotlab-review">
      <input type="checkbox" disabled={busy} checked={consent} onChange={e=>setConsent(e.target.checked)} />
      允许本次将入选视频开头最多 3.2 秒、组合成片、独立配乐的视听代理和制作要求提交给视频理解服务，使用当前账户额度。原件仅传至本机，未通过只能预览。
    </label>}
    <div className="yx-shotlab-body" hidden={view === "closed"}>
      <div className="yx-shotlab-stage">
        <video hidden={view !== "sample"} ref={player} controlsList="nodownload" src={sample} preload="none" playsInline controls aria-label={okinawa ? "冲绳篇有声样片" : "有声旅行样片"}
          onTimeUpdate={okinawa ? event => setSampleTime(event.currentTarget.currentTime) : undefined} />
        <canvas hidden={view !== "mix"} ref={canvas} width={1440} height={1080} aria-label={okinawa ? "冲绳篇组合动态预览" : "旅行组合动态预览"} />
        {loading && <span role="status">正在本机读取镜头…</span>}
      </div>
      <div className="yx-shotlab-info">
        <strong>{okinawa ? (view === "sample" ? "冲绳篇 · 有声样片" : "冲绳篇 · 本次选镜") : view === "sample" ? "有声样片" : files.length ? "我的素材" : "内置旅行素材"}</strong>
        {okinawa && !loading && (mixed || view === "sample") && <ol className="yx-shotlab-story">
          {story.map(({ start, title, slots, action }, i) => {
            const active = currentTime >= start && currentTime < (story[i + 1]?.start ?? 11);
            return <li key={title} aria-current={active ? "step" : undefined}>
              <b>{title}</b>
              <div><span>{slots.map(slot => sequence[slot].name).join(" → ")}</span>
                <small>{i === 3 && currentTime >= 8.8 ? "合影浮出，右上角落章" : action}</small>
              </div>
            </li>;
          })}
        </ol>}
        {mixed && <>
          {!okinawa && <ol>{[0, 2, 4, 6].map(i => <li key={i}><b>0{i / 2 + 1}</b><span>{order[i].name} → {order[i + 1].name}</span></li>)}</ol>}
          <div className="yx-shotlab-progress">
            <Button size="small" disabled={loading} onClick={() => {
              if (recording) { stopRecording(true); pause(); setNotice("已取消下载。已提交的核验可能仍会完成。"); }
              else if (playing) pause(); else start(time);
            }}>{playing ? <Pause size={14} /> : <Play size={14} />}{recording ? "取消导出" : playing ? "暂停" : time >= 9.98 ? "重播" : "播放"}</Button>
            <progress max={10} value={time} aria-label="组合播放进度" /><small>{time.toFixed(1)} / 10 秒</small>
          </div>
        </>}
        <p>{encoding ? "正在本机逐帧合成 300 帧，请保留页面直到下载。" : recording ? "正在实时录制，请保持页面在前台。" : okinawa ? "只用冲绳实拍。换一组会替换至少两个镜头，保留故事顺序。" : "按所选顺序两两配对，自动换组。每次用四组，素材较少会循环。取片头约 3 秒，可另选独立配乐。"}</p>
        {!!files.length && <Button size="small" disabled={busy} onClick={() => void generate([])}>换回内置素材</Button>}
        {notice && <p role="status">{notice}</p>}
      </div>
    </div>
  </section>;
}
