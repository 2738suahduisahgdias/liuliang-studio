"""本机口播证据。ASR 只做定位，删点以原片时间标明，保护优先。"""
import difflib
import hashlib
import json
import math
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import threading
import unicodedata

HERE = Path(__file__).resolve().parent
CACHE = HERE / '镜寻缓存' / '口播'
GATE = threading.Lock()
VERSION = 'v1'


def _decode(model, wav):
    """On this Mac faster-whisper lives in the Apple Python environment."""
    os.environ.update(HF_HUB_OFFLINE='1', TRANSFORMERS_OFFLINE='1',
                      HF_HUB_DISABLE_TELEMETRY='1', TOKENIZERS_PARALLELISM='false',
                      OPENBLAS_NUM_THREADS='1', MKL_NUM_THREADS='1')
    from faster_whisper import WhisperModel
    decoder = WhisperModel(model, device='cpu', compute_type='int8',
                           local_files_only=True, cpu_threads=5)
    segments, _ = decoder.transcribe(
        wav, language='zh', beam_size=1, word_timestamps=True, temperature=0.0,
        condition_on_previous_text=False, vad_filter=True,
        vad_parameters=dict(min_silence_duration_ms=500, speech_pad_ms=250))
    for seg in segments:
        words = [[round(float(w.start), 3), round(float(w.end), 3), w.word,
                  round(float(w.probability), 3)] for w in (seg.words or [])]
        if words and seg.text.strip():
            print(json.dumps(dict(words=words, logprob=round(float(seg.avg_logprob), 3),
                                  noSpeech=round(float(seg.no_speech_prob), 3)),
                             ensure_ascii=False, allow_nan=False), flush=True)


if __name__ == '__main__' and sys.argv[1:2] == ['--decode']:
    _decode(*sys.argv[2:])
    sys.exit(0)


def _sha(path):
    with path.open('rb') as f:
        h = hashlib.sha256()
        for chunk in iter(lambda: f.read(1024*1024), b''):
            h.update(chunk)
    return h.hexdigest()


def _model():
    home = Path.home()/'.cache/huggingface/hub'
    for size in ('small', 'medium', 'base'):
        folder = home / ('models--Systran--faster-whisper-' + size) / 'snapshots'
        for root in sorted(folder.glob('*')):
            if all((root/name).is_file() for name in ('config.json','model.bin','tokenizer.json')):
                return root, size
    from faster_whisper.utils import download_model
    return Path(download_model('small')), 'small'


def _save(path, obj):
    with tempfile.NamedTemporaryFile('w', encoding='utf-8', dir=path.parent, delete=False) as f:
        json.dump(obj, f, ensure_ascii=False, allow_nan=False)
    os.replace(f.name, path)


def _extract(src, wav, length):
    subprocess.run(['ffmpeg','-nostdin','-v','error','-xerror','-protocol_whitelist','file',
                    '-format_whitelist','mov','-i',src,'-map','0:a:0','-vn','-ac','1',
                    '-af','aresample=16000:async=1:first_pts=0','-c:a','pcm_s16le',wav],
                   timeout=max(60,length*2), check=True, capture_output=True)


def _transcribe(src, length, folder, model, update):
    out = folder / '原话.json'
    if out.is_file():
        return json.loads(out.read_text())
    segments = []
    with tempfile.TemporaryDirectory(dir=folder) as tmp:
        audio = Path(tmp)/'asr.wav'
        update('解码本机原片音轨，准备逐词转录')
        _extract(src, audio, length)
        cmd = [os.environ.get('JX_WHISPER_PYTHON',__import__('sys').executable),'-B',__file__,
               '--decode',model,audio]
        update('本机普通话转录中')
        with subprocess.Popen(cmd, stdout=subprocess.PIPE, stdin=subprocess.DEVNULL,
                              encoding='utf8') as p:
            timer = threading.Timer(max(300,length*4),p.kill)
            timer.daemon = True
            timer.start()
            progress = -20
            try:
                with (folder/'转录中.jsonl').open('w', encoding='utf8') as part:
                    for line in p.stdout:
                        seg = json.loads(line)
                        segments.append(seg)
                        part.write(line)
                        part.flush()
                        t = seg['words'][-1][1]
                        if t > progress + 20:
                            update(f'原片转录定位到 {t:.1f} / {length:.1f} 秒')
                            progress = t
                if p.wait() != 0:
                    raise ValueError('本机普通话转录失败或超时，未修改视频。')
            finally:
                timer.cancel()
                if p.poll() is None:
                    p.kill()
    _save(out, segments)
    (folder/'转录中.jsonl').unlink(missing_ok=True)
    return segments


def _cache(src):
    model, size = _model()
    sha = _sha(src)
    folder = CACHE / sha / (VERSION + '-' + size + '-' + model.name[:12])
    folder.mkdir(parents=True,exist_ok=True)
    return model, size, sha, folder


def _events(src,length,folder):
    # Use the same trained on-device event detector and thresholds as 镜寻.
    import jx_audio
    path = folder / '声响.json'
    if path.is_file():
        return json.loads(path.read_text())
    with tempfile.TemporaryDirectory(dir=folder) as tmp:
        wav = Path(tmp)/'events.wav'
        _extract(src, wav, length)
        raw = jx_audio._run([jx_audio._binary(), wav], max(90, length*2))
        windows = json.loads(raw)
        if not windows:
            raise ValueError('没有获得有效声音窗口')
        events = jx_audio._matches(windows,0,length,[])
        _save(path,events)
        return events


def _levels(src, length):
    # Peak over channels, not a sum: one live mic must survive a muted or
    # phase-inverted second channel. Metadata printed by FFmpeg is never executed.
    output = subprocess.run([
        'ffmpeg','-nostdin','-v','error','-xerror','-protocol_whitelist','file',
        '-format_whitelist','mov','-i',src,'-map','0:a:0','-vn','-af',
        'aresample=16000:async=1:first_pts=0,asetnsamples=n=160:p=0,'
        'astats=metadata=1:reset=1:measure_perchannel=RMS_level:measure_overall=none,'
        'ametadata=mode=print:file=-','-f','null','-'],
        timeout=max(90,length*2), check=True, capture_output=True).stdout
    db = []
    for line in output.splitlines():
        if line.startswith(b'frame:'):
            db.append(-120.)
        elif b'.RMS_level=' in line:
            db[-1] = max(db[-1], float(line.split(b'=')[-1]))
    if not db or abs(len(db)/100 - length) > .16:
        raise ValueError('原声长度与视频不符，无法安全定位。')
    return db


def _quiet(db):
    ordered = sorted(db)
    floor, high = [ordered[int((len(db)-1)*p)] for p in (.1,.92)]
    # Require ~25 dB below clear speech and no more than 10 dB over the
    # measured room floor. Never adapt upwards to a noisy music bed.
    threshold = min(-40., high-25., max(-60., floor+10.))
    gaps = []
    if high > -60:
        left = None
        for i, v in enumerate(db+[1.]):
            if v < threshold:
                if left is None:
                    left = i
            elif left is not None:
                if i-left >= 15:
                    gaps.append(dict(start=left/100, end=i/100,
                                     peak=round(max(db[left:i]),1)))
                left = None
    return dict(gaps=gaps, threshold=round(threshold,2),
                noiseFloor=round(floor,2), speechLevel=round(high,2))


def _phrases(segments):
    """Split a long decoder turn at spoken punctuation, not at a frame clock."""
    for segment in segments:
        words=segment['words']
        if not words:
            continue
        lo=0
        if words[-1][1]-words[0][0] > 9:
            for i,w in enumerate(words[:-1]):
                if w[1]-words[lo][0]<1.4 or words[-1][1]-w[1]<1:
                    continue
                if re.search('[，,。.!！?？;；]$',w[2].strip()) or words[i+1][0]-w[1]>.6:
                    yield dict(segment,words=words[lo:i+1])
                    lo=i+1
        yield dict(segment,words=words[lo:])


def _sentences(segments,gaps,duration):
    """Preserve raw ASR time separately when silence crosses a word boundary."""
    sentences = []
    for seg in _phrases(segments):
        words = seg['words']
        text = ''.join(w[2] for w in words).strip()
        t0, t1 = words[0][0], words[-1][1]
        start, end = max(0,t0), min(t1,duration)
        if len(words)>1 and words[1][0]-t0>4:
            # A stretched first token often spans several intervening sounds.
            # Keep the raw span as evidence, anchor to the last quiet release.
            release=[g['end'] for g in gaps if t0<=g['start'] and
                     words[1][0]-.55 <= g['end'] <= words[1][0]-.08]
            if release:
                start=max(release)
        if not text or end <= start:
            continue
        # Whisper can assign an initial syllable to the previous phrase's
        # release across seconds of silence. The word evidence stays untouched.
        for gap in gaps:
            a,b = gap['start'],gap['end']
            if a >= end: break
            if b-a < .18 or b <= start: continue
            if start >= a-.12 and b <= end-.10:
                start=b
            elif end <= b+.08 and a >= start+.10:
                end=a
        # A short word may be followed by a genuine dramatic pause. If there
        # is room for it between silence and the previous line, don't push it
        # into the next phrase. Preserve the original tokens for inspection.
        aligned=[w.copy() for w in words]
        if len(words)>1 and start>words[0][1]:
            previous=sentences[-1]['end'] if sentences else 0
            leading=[g['end'] for g in gaps if max(previous,t0-.6)<=g['end']<=t0-.1]
            trailing=[g['start'] for g in gaps if t0<=g['start']<=t0+.12 and g['end']==start]
            if leading and trailing and .25<=trailing[0]-leading[-1]<=.65:
                aligned[0][:2]=[leading[-1],trailing[0]]
                start=leading[-1]
        # A stale first/last token must not vanish when the consumer selects
        # a clipped phrase by word midpoint. Keep original and usable clocks.
        for i,w in enumerate(aligned):
            w[0]=min(end,max(start,w[0]))
            w[1]=min(end,max(start,w[1]))
            if w[0]==w[1]==start and i+1<len(words):
                w[1]=min(end,max(start,words[i+1][0]))
            if w[0]==w[1]==end and i:
                w[0]=min(end,max(start,words[i-1][1]))
        conf = round(sum(w[3] for w in words) / len(words), 3)
        uncertain = (conf < .55 or seg['noSpeech']>.65 or seg['logprob'] < -1.2 or
                     any(g['start']<=start+.05 and g['end']>=end-.05 for g in gaps))
        sentences.append(dict(id=len(sentences)+1,start=start,end=end,text=text,
                              confidence=conf,uncertain=uncertain,asrStart=t0,asrEnd=t1,
                              rawWords=words,words=aligned))
    return sentences


def _untranscribed(levels,threshold,sentences,duration):
    """Retain gaps with audible energy outside ASR. They can be quiet asides,
    laughter or breaths and are evidence for review, not automatic removals."""
    result=[]
    floor=max(threshold+2,-47.)
    cursor=0
    for row in [*sentences,dict(start=duration,end=duration)]:
        a,b=round((cursor+.2)*100),round((row['start']-.18)*100)
        if b-a>=60:
            active=[i for i in range(a,min(b,len(levels))) if levels[i]>floor]
            if len(active)>18:
                result.append(dict(start=max(a,active[0]-20)/100,end=min(b,active[-1]+21)/100,
                                   activeSeconds=len(active)/100,peak=round(max(levels[a:b]),1)))
        cursor=max(cursor,row['end'])
    return result


def analyze(src, media, options, update=lambda _:None):
    """Cache only source evidence. User decisions are never shared across jobs."""
    src = Path(src)
    length = float(media['seconds'])
    if not math.isfinite(length) or length <= 0:
        raise ValueError('原片时长无效。')
    with GATE:
        update('核对原片内容指纹')
        before=src.stat()
        model,size,sha,folder=_cache(src)
        path=folder/'分析.json'
        if path.is_file():
            old=json.loads(path.read_text())
            if (old.get('sha256')==sha and old.get('version')==VERSION and old.get('sentenceVersion')==4
                    and old.get('duration')==length and old.get('eventsReady')):
                update('已核对同一原片的本机转录与声音证据')
                return old
        segments=_transcribe(src,length,folder,model,update)
        update('按每声道 10 毫秒窗口定位停顿')
        levels=_levels(src,length)
        rms=_quiet(levels)
        sentences=_sentences(segments,rms['gaps'],length)
        untranscribed=_untranscribed(levels,rms['threshold'],sentences,length)
        warnings=[]
        if sentences:
            # The local Mandarin model alternates traditional and simplified
            # spelling. Preserve every raw token, normalize only search text.
            try:
                proc = subprocess.run(
                    [os.environ.get('JX_WHISPER_PYTHON',__import__('sys').executable), '-B', '-c',
                     "import sys; from opencc import OpenCC; print(OpenCC('t2s').convert(sys.stdin.read()),end='')"],
                    input='\n'.join(s['text'].replace('\n',' ') for s in sentences),
                    capture_output=True, timeout=25, check=True, encoding='utf8')
                lines=proc.stdout.split('\n')
                if len(lines)==len(sentences):
                    for row,line in zip(sentences,lines):
                        row['rawText']=row['text']
                        row['text']=line
            except (OSError, subprocess.SubprocessError):
                warnings.append('未能统一简繁用字，锁定原话时请核对文本。')
        if not sentences:
            warnings.append('没有识别到可用的中文对白，请核对原片。')
        update('核对人声、笑声及现场声事件')
        try:
            events=_events(src,length,folder)
            ready=True
        except (OSError,ValueError,RuntimeError,subprocess.SubprocessError):
            events=[]
            ready=False
            warnings.append('声音事件识别未完成，笑声需要人工回听。')
        after=src.stat()
        if (after.st_size,after.st_mtime_ns)!=(before.st_size,before.st_mtime_ns):
            raise ValueError('原片在分析时发生变化，请重新导入。')
        result=dict(sha256=sha,version=VERSION,sentenceVersion=4,duration=length,model='faster-whisper '+size,
                    eventsReady=ready,events=events,sentences=sentences,warnings=warnings,untranscribed=untranscribed,
                    language='zh',clock='source seconds',**rms)
        _save(path,result)
        update(f'已定位 {len(sentences)} 条原片转录，口误和同音字需结合原声判断')
        return result


def _norm(text):
    return re.sub(r'[^a-z0-9\u3400-\u9fff%]+','',unicodedata.normalize('NFKC',text).lower())


def _matches(sentences, query):
    """Locate whole spoken phrases, even across Whisper punctuation breaks."""
    terms = [_norm(s['text']) for s in sentences]
    body = ''.join(terms)
    owners = [k for k,t in enumerate(terms) for _ in t]
    q = _norm(query)
    if not q:
        return []
    positions = set()
    for found in re.finditer(re.escape(q),body):
        positions.add((owners[found.start()],owners[found.end()-1],False))
    # One possible homophone is enough to preserve a phrase, never to cut it.
    if len(q)>=5:
        mid=len(q)//2
        for token,offset in ((q[:mid],0),(q[mid:],mid)):
            for found in re.finditer(re.escape(token),body):
                left=found.start()-offset
                right=left+len(q)
                if left<0 or right>len(body): continue
                if sum(a!=b for a,b in zip(q,body[left:right]))==1:
                    positions.add((owners[left],owners[right-1],True))
    return [(sentences[i]['start'],sentences[j]['end'],fuzzy)
            for i,j,fuzzy in sorted(positions)]


def _protections(analysis, options, length, warnings):
    keep=[]
    def reserve(a,b,kind,reason):
        a,b=round(max(0,a),6),round(min(length,b),6)
        if b>a and not any(z['start']==a and z['end']==b and z['kind']==kind for z in keep):
            keep.append(dict(start=a,end=b,kind=kind,reason=reason))
    sentences=analysis['sentences']
    for ev in analysis.get('events',[]):
        if ev['label'] in ('笑声','欢呼','掌声'):
            reserve(ev['start']-.35,ev['end']+.35,'event',ev['label']+'候选，留前后反应')
    for s in sentences:
        if re.search('(?:哈|呵|嘿|嘻){2,}', s['text']):
            reserve(s['start']-.25,s['end']+.25,'reaction','转写出现笑声字样，留原声复听')
    brief=options.get('brief','') or ''
    protect=options.get('protect','') or ''
    request=protect+'\n'+brief
    if '笑' in request and not any(x['kind']=='event' and x['reason'].startswith('笑声') for x in keep):
        warnings.append('没有可靠定位到笑声，请复听现场反应。')
    if re.search('表情|手势|眼神|眨眼|抬头|挥手|动作', request):
        warnings.append('仅按原声和时间定位，未辨认表情或动作。未标时间的画面请核对后采用。')
    if re.search(r'(?:(?:结尾|最后|片尾|收尾).{0,8}(?:停顿|留白|笑声|反应)|(?:保留|别剪|不动).{0,5}(?:结尾|片尾))',request):
        reserve(max(0, length-5),length,'tail','结尾反应和停顿')
    if re.search(r'(?:开场|开头|片头).{0,8}(?:停顿|留白|笑声|反应)',request):
        reserve(0,5,'head','开场反应和停顿')
    # Only explicit preservation requests become locks. Do not turn a
    # requested run time or "删掉 02:00-02:05" into a protected region.
    quoted=r'[「“『"]([^”」』"\n]{1,240})[”」』"]'
    terms=list(re.findall(quoted, protect))
    unresolved=False
    for i,line in enumerate((protect,brief)):
        for chunk in re.split(r'[。；\n！？]', line):
            if not chunk.strip():continue
            if i and not re.search(r'保留|留住|别剪|别删|不要剪|不要删|不能删|必须留|不可改',chunk):
                continue
            if i:
                terms.extend(re.findall(quoted,chunk))
            def sec(t):
                parts=t.split(':')
                return sum(float(n)*60**j for j,n in enumerate(reversed(parts)))
            clock=r'(?:\d{1,2}:)?\d{1,3}:\d{1,2}(?:\.\d+)?|\d+(?:\.\d+)?'
            spans=re.findall(r'('+clock+r')\s*秒?\s*(?:至|到|–|—|~|-)\s*('+clock+r')\s*秒?',chunk)
            for lo,hi in spans:
                x,y=sec(lo),sec(hi)
                if not 0<=x<y<=length+.04:
                    warnings.append('指定保留时间超出原片，请重新核对。')
                    unresolved=True
                else:reserve(x,y,'time','指定保留时段')
            if re.search(quoted,chunk) or spans:
                continue
            for part in re.split('[，,]',chunk):
                if not part.strip():continue
                if i and not re.search('保留|别剪|不要剪|不要删|别删|必须留|留住',part):
                    continue
                if re.search(r'(?:别|不要|不用|无需|不想|避免|不能|不必).{0,6}(?:紧凑|利落|太快|明快)',part):
                    continue
                candidate=re.sub(r'^(?:希望|请|帮我|一定要|必须|务必|要)*(?:保留|留下|留住|别剪掉|别删掉|不要删|不要剪|保住)?(?:这句话|原话)?[：: ]*','',part.strip())
                candidate=re.sub(r'(?:这句话|这一句)?(?:一定要|必须|务必|要)?(?:保留|别动|别删|别剪|不要删|不要剪|不能删)(?:下来|掉)?$','',candidate)
                if not _norm(candidate):continue
                if re.search(r'笑|停顿|气口|原声|画幅|人声|口型|表情|眼神|手势|呼吸|动作|结尾|片尾|片头|开头|音色|现场声|语气|原音|音量|音质|节奏',candidate):
                    # A literal occurrence still wins over a generic phrase.
                    if _matches(sentences,candidate):terms.append(candidate)
                    continue
                if i and len(_norm(candidate))<3:continue
                terms.append(candidate)
    for t in dict.fromkeys(terms):
        hits=_matches(sentences,t)
        if not hits:
            warnings.append('保留要求未定位到「'+t[:50]+'」，需人工确认。')
            unresolved=True
        for a,b,fuzzy in hits:
            reserve(a-.18,b+.18,'quote',('原话近似命中，须复听' if fuzzy else '原话命中')+'「'+t[:50]+'」')
    return sorted(keep,key=lambda x:x['start']),unresolved


def _boundary(gaps, t, side):
    # Semantic cuts require real quiet on both sides. Never return an ASR
    # timestamp itself as a cut when the speaker has not stopped speaking.
    edge='end' if side=='before' else 'start'
    near=[g for g in gaps if g['end']-g['start']>=.26 and abs(g[edge]-t)<=.24]
    return min(near,key=lambda g:abs(g[edge]-t)) if near else None


def _retakes(sentences,gaps):
    """Look for two adjacent takes. Only unambiguous false starts are dropped."""
    n=len(sentences)
    slate=re.compile(r'^(?:我|这个|这句|我们)?(?:重新来|重来|再来|再说|重说|重新说)(?:一遍|一次|一条|一下)?(?:吧|啊)?$')
    terms=[_norm(r['text']) for r in sentences]
    numbers=lambda s: re.findall(r'\d+(?:%|元|秒|万|亿)?|[零一二三四五六七八九十百千万亿]+',s)
    for turn in range(1,n):
        marker=bool(slate.fullmatch(terms[turn]))
        nxt=turn+int(marker)
        if nxt>=n:continue
        right=_boundary(gaps,sentences[nxt]['start'],'before')
        if not right or right['end']-right['start']<.40:continue
        best=None
        for i in range(turn-1,max(-1,turn-7),-1):
            first=sentences[i]
            if sentences[nxt]['start']-first['start']>25:break
            left=_boundary(gaps,first['start'],'before')
            if not left and first['start']>.16:continue
            original=''.join(terms[i:turn])
            if len(original)<(6 if marker else 10):continue
            for k in range(nxt+1,min(n+1,nxt+7)):
                replacement=''.join(terms[nxt:k])
                if abs(len(original)-len(replacement))>len(original)*.24:continue
                ratio=difflib.SequenceMatcher(None,original,replacement,autojunk=False).ratio()
                if ratio < (.83 if marker else .97):continue
                if ratio<1 and original[:4]!=replacement[:4]:continue
                quality=all(not r.get('uncertain') and r.get('confidence',0)>=.70
                            for r in sentences[i:k])
                stable=(numbers(original)==numbers(replacement) and
                        all(original.count(w)==replacement.count(w)
                            for w in ('非','不','别','未','没','无','才','只','除非','可能','如果')))
                safe=quality and stable and (marker or original==replacement)
                score=(safe,len(original)*ratio)
                if best is None or score>best[0]:
                    a=0 if left is None else left['start']+min(.18,(left['end']-left['start'])*.5)
                    b=right['end']-min(.15,(right['end']-right['start'])*.5)
                    best=(score,dict(start=a,end=b,kind='retake',
                         action='remove' if safe else 'review',
                         reason=(('明确重录口令，' if marker else '相邻完整原话重复，')+
                                 '保留后一次' if safe else '两遍存在差异或转录不够清晰，需确认取舍'),
                         rows=[s.get('id') for s in sentences[i:nxt]],
                         nextRows=[s.get('id') for s in sentences[nxt:k]], similarity=round(ratio,3)))
        if best:
            yield best[1]
        elif marker:
            s=sentences[turn]
            yield dict(start=s['start'],end=s['end'],kind='retake',action='review',
                       reason='疑似重录口令，未找到两遍完整且一致的原话')


def propose(analysis,media,options):
    """Return source second ranges. 'mistakes' never removes ordinary pauses."""
    fps=media['fps']
    if fps<=0:
        raise ValueError('无效帧率。')
    stop=min(media.get('frames',round(media['seconds']*fps)),
             media.get('audioFrames',math.floor((media.get('audioSeconds',media['seconds'])+1e-7)*fps)))
    length=stop/fps
    if length<.05:
        raise ValueError('有效声画区间过短。')
    pace=options.get('pace','natural')
    if pace not in ('natural','tight','mistakes'):
        raise ValueError('请选择有效的口播节奏。')
    requested=(options.get('brief') or '')+'\n'+(options.get('protect') or '')
    if re.search('(?:别|不要|不用|无需|不想|避免|不能|不必).{0,6}(?:紧凑|利落|太快|明快)',requested) and pace=='tight':
        pace='natural'
    pauses=(pace!='mistakes' and not re.search('只去错句|只删错句|(?:保留|不删|不剪|不动|别剪|别删|不要删)(?:所有|全部|原有)?停顿',requested))
    limit,pad=(.68,.16) if pace=='tight' else (.90,.22)
    warnings=list(analysis.get('warnings',[]))
    keep,ambiguous=_protections(analysis,options,length,warnings)
    decisions=[dict(s,action='keep') for s in keep]
    for gap in analysis.get('untranscribed',[]):
        decisions.append(dict(gap,kind='sound',action='review',
                              reason='有声音但未识别到原话，需复听以区分低声插话和现场声'))
    sentences=analysis['sentences']
    gaps=analysis['gaps']
    deletes=[]
    if not sentences or not any(not s.get('uncertain') for s in sentences):
        warnings.append('缺少可靠对白，暂不自动删除。')
        pauses=False
    elif not ambiguous and not re.search('保留(?:所有|全部)?重说|只(?:剪|去|删|缩短)(?:掉)?停顿',requested):
        for pick in _retakes(sentences,gaps):
            if pick['action']=='remove':
                deletes.append(pick)
            else:
                decisions.append(pick)
    if pauses:
        for g in gaps:
            lo,hi=g['start'],g['end']
            if hi-lo+1e-7<limit:continue
            # Retake removals extend through their adjacent room tone.
            if any(x['start']<hi and lo<x['end'] for x in deletes):continue
            a=0 if lo<=.01 else lo+pad
            b=length if hi>=length-.02 else hi-pad
            if b-a<.1:continue
            deletes.append(dict(start=a,end=b,kind='pause',action='remove',
                                reason=f'低音量区间 {hi-lo:.2f} 秒，语句侧留 {pad:.2f} 秒余量'))
    # Score speech cuts first. Preserve false starts with uncertain evidence,
    # never overlap a protected reaction and never create micro-fragments.
    intervals=[]
    for d in sorted(deletes,key=lambda s:(s['kind']!='retake',s['start']-s['end'])):
        a=max(0,math.ceil(d['start']*fps-1e-7))
        b=min(stop,math.floor(d['end']*fps+1e-7))
        if b-a<max(1,math.ceil(.05*fps)):continue
        if any(a/fps<s['end'] and s['start']<b/fps for s in keep):
            continue
        edge=max(2,math.ceil(.2*fps))
        if (0<a<edge or 0<stop-b<edge or
                any(c<b+edge and a<z+edge for c,z in intervals)):
            continue
        if len(intervals)>=59:
            warnings.append('剪点较多，已保留其余短停顿。')
            break
        intervals.append((a,b))
        decisions.append(dict(d,start=round(a/fps,6),end=round(b/fps,6)))
    cuts=[]
    cursor=0
    for a,b in sorted(intervals)+[(stop,stop)]:
        if a>cursor:
            cuts.append([round(cursor/fps,6),round(a/fps,6)])
        cursor=b
    if not cuts:
        cuts=[[0,round(length,6)]]
        decisions=[s for s in decisions if s['action']!='remove']
        warnings.append('没有可保留的连续画面，退回原片。')
    if pace=='mistakes' and not any(s['action']=='remove' for s in decisions):
        warnings.append('未找到能安全删去的完整重录，暂留原声。')
    if any(s['action']=='review' and s['kind']=='retake' for s in decisions):
        warnings.append('疑似重复或重录口令涉及用词差异，请复听后决定。')
    target=options.get('target') or 0
    duration=round(sum(hi-lo for lo,hi in cuts),3)
    if target and duration>float(target)+.5:
        warnings.append('当前剪点仍超过期望时长，需按语义进一步取舍，不会截断原话。')
    return dict(cuts=cuts, decisions=sorted(decisions,key=lambda x:x['start']),
                warnings=list(dict.fromkeys(warnings)), protected=keep, duration=duration)
