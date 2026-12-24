"""Source-bound writing for user-selected workshop drafts, independent of daily topic selection."""
import hashlib,json,re
import ops

RULES=ops.ROOT.parents[2]/'skills/liuliang-graphic/references/workshop.md'
SHOP=re.compile(r'门店|店主|店长|开店|实体店|店员|美发店|养生馆|美容院|收银员|到店核销|办次卡|到店预约|餐饮店|店铺|前台接待|理发店|线下店|小店|商铺|饭店|餐馆|餐厅|便利店')
NUMBER=re.compile(r'(?m)^\s*(\d{1,2})[.．、)）](?!\d)')

def original(topic):
    from tools import claw_material as material,claw_text
    uid=topic.get('id','')
    if not re.fullmatch(r'claw-(?:[0-9a-f]{40}|wechat_[0-9a-f]{20})',uid):return ''
    folder=ops.R/'claw'/'records'/uid[5:]
    if folder.is_symlink() or folder.resolve().parent!=(ops.R/'claw/records').resolve():
        raise ValueError('原文目录异常，请重新下载原件')
    names=topic.get('files',[])
    archive=topic.get('material',{}).get('files',{})
    def checked(name):
        path=folder/name
        if path.name!=name or path.is_symlink() or not path.is_file():
            raise ValueError('原文文件不可用，请重新下载原件')
        expected=archive.get(name,{}).get('sha')
        if expected and material.digest(path)!=expected:
            raise ValueError('原文版本已变化，请重新核对素材')
        return path
    def read(name):
        if name not in names:return ''
        path=checked(name)
        if path.stat().st_size>360000:raise ValueError('原文过长，请分篇创作')
        return path.read_text(encoding='utf-8-sig').strip()
    if not names and topic.get('kind')=='随手记' and not topic.get('url') and topic.get('basis','').endswith('本人备注'):
        return topic.get('raw','').strip()
    if topic.get('kind')=='视频':
        script=read('Kimi-字幕.txt')
        if not script and '语音转写' in topic.get('basis',''):script=read('识别文本.txt')
        if not script:
            movie=material.video(topic)
            if not movie:return ''
            path=checked(movie)
            digest=material.digest(path)
            if archive.get('video',{}).get('sha',digest)!=digest:raise ValueError('视频版本已变化')
            def transcribe():
                import tempfile
                from pathlib import Path
                with tempfile.TemporaryDirectory() as tmp:
                    text,reason=claw_text._speech(path,Path(tmp))
                    if not text:raise ValueError(reason)
                    return text
            script=extracted(uid,'speech',digest,transcribe)
        caption=read('Kimi-发布文案.txt')
        return script+('\n\n发布文案\n'+caption if caption else '')
    text=read('Kimi-正文.txt') or read('正文.txt')
    attachments=[n for n in names if n.startswith('原件-')]
    if attachments:
        if any(not n.lower().endswith(tuple(claw_text._IMAGES)+('.txt',)) for n in attachments):
            raise ValueError('待补齐原文，附件中有无法通读的文件，请补充文字原件')
        text='\n\n'.join(filter(None,[text]+[read(n) for n in attachments if n.endswith('.txt')]))
    if topic.get('platform')!='微信公众号' or not text:
        paths=[checked(n) for n in names if n.lower().endswith(tuple(claw_text._IMAGES))]
        if paths:
            digest=hashlib.sha256(''.join(material.digest(p) for p in paths).encode()).hexdigest()
            pages=extracted(uid,'images',digest,lambda:claw_text._vision(paths,full_pages=True))
            text='\n\n'.join([text]+[f'配图 {i} 识别文字\n{v}' for i,v in enumerate(pages,1) if v]).strip()
    return text

def extracted(uid,mode,digest,run):
    import subprocess
    path=ops.R/'astra'/'sources'/uid/(mode+'-'+digest+'.json')
    value=ops.read(path,{}).get('text')
    if value:return value
    try:value=run()
    except (subprocess.SubprocessError,OSError,ValueError):
        raise ValueError('待补齐原文，未能完整提取'+('口播，请补齐字幕' if mode=='speech' else '图中文字，请检查原图'))
    if value:ops.save(path,{'text':value})
    return value

def source(topic,fields):
    text=topic.get('body') or ''
    manual='\n'.join(v.get('body','') for v in fields.values()).strip()
    ref={k:topic[k] for k in ('title','author','cards','kind') if topic.get(k)}
    if topic.get('source')=='微信 Claw':
        if topic.get('error') and not topic.get('files'):
            raise ValueError('待补齐原文，'+topic['error'][:100])
        if topic.get('error') and any(n.startswith('原件-') for n in topic.get('files',[])):
            raise ValueError('待补齐原文，消息附件未收齐')
        text=original(topic)
        if not text or re.fullmatch(r'https?://\S+',text) or re.search(r'完成验证后即可|^访问受限|^<!doctype html',text,re.I):
            raise ValueError('待补齐原文，不能凭摘要、链接、视频标题或底稿生成。原件齐全后请重试')
        ref={k:topic[k] for k in ('title','author','kind') if topic.get(k)}
        ref['素材范围']='字幕或口播转写及可用发布文案，未核实画面' if topic.get('kind')=='视频' else '原文及可用图中文字，机器识字可能有误'
        if len(text)>90000:raise ValueError('正文超过单次读取范围，请分篇创作')
        return dict(ref,正文=text)
    if topic.get('directionWhy'):
        ref['选定角度']=topic['title']
        ref['选题依据（仅供参考）']=topic['directionWhy']
    if topic.get('hotId') or topic.get('news'):
        uid=topic.get('hotId') or topic['id']
        a=ops.read(ops.R/'news_analysis.json',{}).get(uid,{}).get('analysis',{})
        if a.get('body') and (not topic.get('hotId') or a.get('sourceUrl')==topic.get('sourceUrl')):
            ref['报道原文']=a['body']
        elif not (manual or topic.get('sourceSummary') or topic.get('directionWhy')):
            raise ValueError('这条热点还没有核实正文，不能仅凭标题生成报道')
        else:ref['材料限制']='仅依据已有底稿或摘要写作，未取得报道全文'
    ref['正文']=text
    if len(text)+len(ref.get('报道原文',''))>90000:
        raise ValueError('正文超过单次读取范围，请分篇创作')
    return ref

def numbered(text):
    numbers=[int(i) for i in NUMBER.findall(text)]
    if 3<=len(numbers)<=99 and numbers==list(range(1,len(numbers)+1)):return numbers
    return []

def prepare(topic,fields):
    ref=source(topic,fields)
    content='\n'.join([ref['正文'],ref.get('报道原文',''),*map(str,ref.get('cards',[])),
                       *(x.get('body','') for x in fields.values())])
    titles='\n'.join([ref.get('title',''),*(x.get('title','') for x in fields.values())])
    if topic.get('source')=='微信 Claw':
        content=ref['正文']
        titles=''
    sequence=numbered(re.split(r'\n\n配图 \d+ 识别文字\n',ref['正文'],maxsplit=1)[0])
    requirements=''
    if sequence:
        requirements+=f'原文有{len(sequence)}项，每份正文按原顺序完整保留。每条从独立一行开始，用阿拉伯数字加顿号编号，不能漏项。图卡可合并相邻项。'
    payload={'选题资料':ref,'用户分平台底稿':fields}
    prompt=RULES.read_text()+'\n'+requirements+'\n'+json.dumps(payload,ensure_ascii=False)
    return prompt,content or titles,sequence,bool(SHOP.search(content+'\n'+titles))

def validate(out,content,sequence,shop_supported):
    read=out['reading']
    quote=re.sub(r'\s+','',read['evidence'])
    if not quote or quote not in re.sub(r'\s+','',content):
        raise ValueError('请用正文中连续的原句核实选题依据')
    store=read['store'] and shop_supported
    if read['store'] and not shop_supported:
        raise ValueError('原稿没有门店经营依据，按原主题和读者重写')
    for k,name in [('xhs','小红书'),('wxpic','公众号贴图'),('wx','公众号长文')]:
        item=out[k]
        if not shop_supported and SHOP.search(json.dumps(item,ensure_ascii=False)):
            raise ValueError(name+'引入了原稿没有的门店场景，删除跨行业套用')
        if sequence and numbered(item['body'])!=sequence:
            raise ValueError(name+'没有按顺序保留原文全部编号，请逐项核对')
    return 'shop' if store else 'notebook'


def reading_parts(text,sequence):
    image=re.search(r'\n\n配图 \d+ 识别文字\n',text)
    if sequence and image:
        at=image.start()
        return reading_parts(text[:at],sequence)+reading_parts(text[at:],[])
    if sequence:
        cuts=[m.start() for m in NUMBER.finditer(text)][1:len(sequence)]
    else:
        count=max(1,min(3,len(text)//60))
        count=max(count,(len(text)+3999)//4000)
        cuts=[len(text)*i//count for i in range(1,count)]
    return [text[i:j] for i,j in zip([0]+cuts,cuts+[len(text)]) if text[i:j].strip()]

def understand(text,sequence,model,spec):
    parts=reading_parts(text,sequence)
    prompt=RULES.with_name('reading.md').read_text()+'\n'+json.dumps({'阅读分段':parts},ensure_ascii=False)
    compact=lambda s:re.sub(r'\s+','',s)
    correction=''
    for attempt in range(2):
        read=model(prompt+correction,spec)
        if not read['complete']:raise ValueError('待补齐原文，'+read['limits'][:100])
        sections=read['sections']
        if (all(read[k].strip() for k in ('subject','audience','claim','limits'))
            and len(parts)==len(sections)
            and all(row['point'].strip() and len(compact(row['quote']))>=min(8,len(compact(part)))
                    and compact(row['quote']) in compact(part) for row,part in zip(sections,parts))
            and (not read['store'] or SHOP.search(text))):
            return read
        correction='\n请按原文逐段复核，每段一条，摘录必须逐字出自对应段落，不能引入无关行业。'
    raise ValueError('原文理解未通过逐段核对，已停止写作')

def signature(text):
    return hashlib.sha256(text.encode()).hexdigest()
