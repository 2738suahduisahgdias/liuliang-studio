"""Offline speech decoder for the user's installed Python 3.9 and faster-whisper."""
import os, sys, json, math
os.environ.update(HF_HUB_OFFLINE='1', TRANSFORMERS_OFFLINE='1',
                  HF_HUB_DISABLE_TELEMETRY='1', TOKENIZERS_PARALLELISM='false',
                  OPENBLAS_NUM_THREADS='1', MKL_NUM_THREADS='1')
from faster_whisper import WhisperModel

def recognise(model,wav):
    # Silence filtering and word-boundary timing, no content prompt.
    segments,_=model.transcribe(wav, language='zh', temperature=0.0,
       beam_size=1, word_timestamps=True, condition_on_previous_text=False,
       vad_filter=True,vad_parameters=dict(min_silence_duration_ms=550))
    rows=[]
    for s in segments:
        if s.no_speech_prob>0.65 or s.avg_logprob < -1.2 or not s.text.strip(): continue
        ws=s.words or []
        groups=[]
        for w in ws:
            if not groups or w.start-groups[-1][-1].end>0.48 or w.start-groups[-1][0].start>6: groups.append([])
            groups[-1].append(w)
        for g in groups:
            txt=''.join(w.word for w in g).strip()
            p=sum(w.probability for w in g)/len(g)
            if txt and p>=0.24 and g[-1].end>g[0].start:
                rows.append(dict(start=round(g[0].start,3),end=round(g[-1].end,3),
                         text=txt, confidence=round(p,3)))
    return rows

if __name__=='__main__':
    model=WhisperModel(sys.argv[1],device='cpu',compute_type='int8',local_files_only=True,cpu_threads=3)
    for wav in sys.argv[2:]:
        print(json.dumps(recognise(model,wav),ensure_ascii=False),flush=True)
