"""Transcribe on this Mac only, reading the original audio, not a summary."""
import sys
from pathlib import Path
from faster_whisper import WhisperModel
root=Path.home()/'.cache/huggingface/hub'
model_dir=next((d for size in ('small','base','tiny') for d in (root/('models--Systran--faster-whisper-'+size)/'snapshots').glob('*') if (d/'model.bin').is_file()),None)
if not model_dir:
    from faster_whisper.utils import download_model
    model_dir=Path(download_model('small'))
model=WhisperModel(str(model_dir),device='cpu',compute_type='int8',cpu_threads=3,local_files_only=True)
src,dst,progress=map(Path,sys.argv[1:4])
hint=sys.argv[4].strip()[:90] if len(sys.argv)>4 else ''
parts,info=model.transcribe(str(src),language='zh',initial_prompt=hint+'。' if hint else None,beam_size=2,vad_filter=True,condition_on_previous_text=False)
with dst.open('w',encoding='utf-8') as out:
    for part in parts:
        if part.no_speech_prob<.6 and part.avg_logprob>-1.2 and part.text.strip() and part.text.strip().rstrip('。')!=hint:
            out.write(part.text.strip()+'\n')
        progress.write_text(str(min(99,int(part.end*100/max(info.duration,1)))))
progress.write_text('100')
