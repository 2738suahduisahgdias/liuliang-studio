#include <libavformat/avformat.h>
#include <libavcodec/avcodec.h>
#include <libavutil/display.h>
#include <libavutil/time.h>
#include <libswscale/swscale.h>
#include <math.h>
#include <string.h>
static int timed(void *p){return av_gettime_relative()>*(int64_t*)p;}
int inspect(const char*path,double *data,char *codec, unsigned char*rgb){
 av_log_set_level(AV_LOG_QUIET);
 int ok=-1;AVDictionary *opt=NULL;AVFormatContext *f=avformat_alloc_context();
 AVCodecContext *ctx=NULL;AVPacket *pkt=NULL;AVFrame *fr=NULL;struct SwsContext *sws=NULL;
 if(!f)return ok;
 int64_t end=av_gettime_relative()+12000000;
 f->interrupt_callback=(AVIOInterruptCB){timed,&end};
 av_dict_set(&opt,"protocol_whitelist","file",0);
 av_dict_set(&opt,"format_whitelist","mov,mp4,m4a,3gp,3g2,mj2,avi,matroska,webm,mpeg,mpegts,flv,asf,mxf,ogg,rm,dv,hevc,h264,mpegvideo,yuv4mpegpipe",0);
 f->probesize=524288;f->max_analyze_duration=1200000;
 if(avformat_open_input(&f,path,NULL,&opt)<0)goto done;
 int i=av_find_best_stream(f,AVMEDIA_TYPE_VIDEO,-1,-1,NULL,0);
 if(i<0||!f->streams[i]->codecpar->width||f->duration<=0){
  avformat_find_stream_info(f,NULL);
  i=av_find_best_stream(f,AVMEDIA_TYPE_VIDEO,-1,-1,NULL,0);
 }
 if(i<0){ok=-2;goto done;}
 AVStream *st=f->streams[i];AVCodecParameters *cp=st->codecpar;
 if(st->disposition&AV_DISPOSITION_ATTACHED_PIC){ok=-2;goto done;}
 data[0]=st->duration>0?st->duration*av_q2d(st->time_base):f->duration>0?f->duration/1000000.:0;
 data[1]=cp->width;data[2]=cp->height;
 const AVPacketSideData*sd=av_packet_side_data_get(cp->coded_side_data,cp->nb_coded_side_data,AV_PKT_DATA_DISPLAYMATRIX);
 if(sd&&sd->size>=36){double rot=av_display_rotation_get((int32_t*)sd->data);if(isfinite(rot))data[3]=round(rot/90.)*90;}
 snprintf(codec,40,"%s",avcodec_get_name(cp->codec_id));
 ok=0;
 if(!rgb)goto done;
 const AVCodec *dec=avcodec_find_decoder(cp->codec_id);
 if(!dec||!(ctx=avcodec_alloc_context3(dec)))goto done;
 if(avcodec_parameters_to_context(ctx,cp)<0)goto done;
 ctx->thread_count=1;ctx->max_pixels=80000000;ctx->skip_frame=AVDISCARD_NONREF;
 if(avcodec_open2(ctx,dec,NULL)<0)goto done;
 pkt=av_packet_alloc();fr=av_frame_alloc();
 for(int n=0;n<300&&!timed(&end);n++){
  int err=av_read_frame(f,pkt);
  if(err>=0&&pkt->stream_index!=i){av_packet_unref(pkt);continue;}
  avcodec_send_packet(ctx,err<0?NULL:pkt);av_packet_unref(pkt);
  if(avcodec_receive_frame(ctx,fr)>=0){
   int w=fr->width,h=fr->height;
   if(w<=0||h<=0)break;
   int ww=w>=h?352:(int)fmax(2,352.0*w/h);
   int hh=w>=h?(int)fmax(2,352.0*h/w):352;
   sws=sws_getContext(w,h,fr->format,ww,hh,AV_PIX_FMT_RGB24,SWS_FAST_BILINEAR,NULL,NULL,NULL);
   if(sws){int stride[4]={ww*3};uint8_t*dst[4]={rgb};if(sws_scale(sws,(const uint8_t*const*)fr->data,fr->linesize,0,h,dst,stride)>0){data[4]=ww;data[5]=hh;ok=1;}}
   break;
  }
  if(err<0)break;
 }
done:
 av_packet_free(&pkt);av_frame_free(&fr);sws_freeContext(sws);avcodec_free_context(&ctx);
 av_dict_free(&opt);avformat_close_input(&f);return ok;
}
