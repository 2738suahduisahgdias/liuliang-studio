import { paintTravel, shotTime } from "./travelPainter";
import { paintOkinawa, okiTime, okiLive } from "./okinawaPainter";

type Frame = HTMLVideoElement | HTMLImageElement;

function seek(shot: Frame, offset:number, signal:AbortSignal):Promise<void> | undefined {
  if (!(shot instanceof HTMLVideoElement)) return;
  const at = Math.min(offset % shot.duration, Math.max(0,shot.duration-.001));
  if(!shot.seeking && Math.abs(shot.currentTime - at) < .0005) return;
  return new Promise((resolve,reject)=>{
    const finish = (ok:boolean) => {
      clearTimeout(timeout);
      shot.removeEventListener("seeked", done);
      shot.removeEventListener("error", fail);
      signal.removeEventListener("abort", fail);
      if(ok)resolve(); else reject(new Error("读取画面失败"));
    };
    const done=()=>finish(true), fail=()=>finish(false);
    const timeout=window.setTimeout(fail,8000);
    shot.addEventListener("seeked",done);
    shot.addEventListener("error",fail);
    signal.addEventListener("abort",fail);
    shot.currentTime=at;
  });
}

export async function renderTravel(canvas:HTMLCanvasElement, shots:Frame[], seed:number, sample:string, signal:AbortSignal, onFrame:(time:number)=>void, okinawa = false) {
  const atTime = okinawa ? okiTime : shotTime;
  const paint = okinawa ? paintOkinawa : paintTravel;
  const media = await import("mediabunny");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("画布不可用");
  const response = await fetch(sample, {signal});
  if(!response.ok) throw new Error("无法读取音轨");
  const input = new media.Input({source: new media.BufferSource(await response.arrayBuffer()), formats:[media.MP4]});
  const target = new media.BufferTarget();
  const output = new media.Output({format:new media.Mp4OutputFormat({fastStart:"in-memory"}),target});
  let started=false;
  try{
    const track=await input.getPrimaryAudioTrack();
    if(!track)throw new Error("音轨缺失");
    const decoderConfig=await track.getDecoderConfig();
    const audio=new media.EncodedAudioPacketSource("aac");
    const video=new media.CanvasSource(canvas,{codec:"avc",bitrate:13_000_000,keyFrameInterval:1,latencyMode:"quality"});
    output.addVideoTrack(video,{frameRate:30});output.addAudioTrack(audio);
    await output.start();started=true;
    let first=true;
    for await(const packet of new media.EncodedPacketSink(track).packets()){
      signal.throwIfAborted();
      if(packet.timestamp < -.0001 || packet.timestamp >= 10)continue;
      const unit=packet.timestamp+packet.duration>10?packet.clone({duration:10-packet.timestamp}):packet;
      await audio.add(unit,first?{decoderConfig}:undefined);first=false;
    }
    audio.close();
    ctx.imageSmoothingQuality="high";
    for(let f=0;f<300;f++){
      signal.throwIfAborted();
      const t=f/30;
      const ids=okinawa ? okiLive(t) : t<1.83?[0,1]:t<3.24||t>=8.23?[0,1,2,3,4,5,6,7]:t<4.63?[2,3]:t<4.95?[2,3,4,5]:t<6.48?[4,5]:t<6.97?[4,5,6]:[6,7];
      await Promise.all(ids.map(i=>seek(shots[i],atTime(i,t),signal)));
      paint(ctx,t,shots,seed);
      await video.add(t,1/30);
      if(f%3===0)onFrame(t);
    }
    video.close();
    await output.finalize();
    onFrame(10);
    return new Blob([target.buffer],{type:"video/mp4"});
  }catch(e){
    if(started)await output.cancel().catch(()=>{});
    throw e;
  }finally{
    input.dispose();
  }
}
