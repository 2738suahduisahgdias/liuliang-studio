from core import *
import re, collections

# 视觉内容与拍摄目录各自提供证据。目录名只为地点提供上下文。
LABELS='城市街道 汽车 建筑外景 高楼 河流 湖泊 山林 蓝天白云 日落 城市夜景 夜市摊位 商店 餐厅 餐桌上的食物 人在吃饭 做饭 厨房 饮料 茶具 人物特写 多人合影 人群 行人 室内陈设 会议室 舞台 讲台 工厂 生产设备 工作人员 展厅 博物馆 货架 文字招牌 产品包装 花草 田野 公园 寺庙 古建筑 宠物 飞机 机场 火车站 火车车厢 汽车内部 公路 交通路口 隧道 手机屏幕 电脑屏幕 运动场 雪景 海滩 动画 黑屏'.split()
CONCEPTS=[
    (r'晚上|傍晚以后|夜晚|夜间|深夜|夜里|夜景|夜市|入夜|夜色','夜晚','夜晚的城市街道','白天的城市街道'),
    (r'白天|日间','白天','白天的城市街道','夜晚的城市街道'),
    (r'街头|街上|街边|夜市|街道|路边|马路|逛街','街头','户外的街道和路边的商铺','室内的房间'),
    (r'吃东西|吃饭|美食|小吃|用餐|聚餐|食物|吃面|吃粉|吃火锅|吃烧烤|夜宵','用餐','人正在吃饭，桌上有美食','没有食物的场景'),
]
def normalize_query(query,paths):
    text=re.sub(r'^(?:请|帮我|想|找一下|找找|找|搜索|寻找|搜一下|有没有|我要|看一下)+','',query.strip())
    text=re.sub(r'(?:的)?(?:视频|画面|镜头|片段|素材)$','',text).strip() or query
    names=set()
    for p in paths:
        for part in Path(p).parts:
            for word in re.findall('[一-鿿]{2,}',part):
                for i in range(len(word)-1):
                    for j in range(i+2,min(i+12,len(word))+1):
                        if word[i:j] in text:names.add(word[i:j])
    match=max(names,key=len,default='')
    stripped=text.replace(match,'') if match else text
    phrases=[entry for entry in CONCEPTS if re.search(entry[0],text)]
    return text,match,stripped.strip('的在和 '),phrases

class Search:
    def __init__(self,model):
        self.model=model
        self.lock=threading.Lock()
        self.labels=None
        self.label_lock=threading.Lock()
        self.cache=None
    def prepare_labels(self):
        # 缓存本地标签向量，重启无需再运行整组标签。
        import hashlib
        cfg=' '.join(LABELS)+'|ChineseCLIP-f2690486-q8-v1'
        path=BASE/('.labels-'+hashlib.sha256(cfg.encode()).hexdigest()[:12])
        with self.label_lock:
            if self.labels is not None:return
            if path.is_file() and path.stat().st_size==len(LABELS)*512*4:
                self.labels=np.fromfile(path,dtype='<f4').reshape(-1,512)
                return
            self.labels=np.concatenate([self.model.text(tuple(LABELS[i:i+8])) for i in range(0,len(LABELS),8)])
            self.labels.astype('<f4').tofile(path)
    def vectors(self,c):
        key=tuple(c.execute('select count(*),max(id) from frames').fetchone())
        if not self.cache or self.cache[0]!=key:
            rows=c.execute('select id,vid,t,vec from frames order by id').fetchall()
            idx=np.array([tuple(r[:3]) for r in rows],dtype=np.int64).reshape(-1,3)
            arr=np.frombuffer(b''.join(r[3] for r in rows),dtype='<f4').reshape(-1,512)
            self.cache=key,idx,arr
        return self.cache[1:]
    def query(self,q='',root=0,scope='all',video=0,order='rank',offset=0):
        with self.lock,connect() as c:
            c.execute('BEGIN')
            videos={v['id']:dict(v) for v in c.execute('select * from videos') if (not root or v['root']==root) and (not video or v['id']==video)}
            marks={(m['vid'],m['t']):m['created'] for m in c.execute('select * from marks')}
            idx,arr=self.vectors(c)
        empty=dict(items=[],total=0,files=0,context='',concepts=[],weak=False)
        if not videos or not len(idx):return empty
        self.prepare_labels()
        mask=np.isin(idx[:,1],list(videos))
        if scope=='stars':
            mask &= np.array([(v,t) in marks for v,t in idx[:,1:]])
        if not mask.all():idx,arr=idx[mask],arr[mask]
        if not len(idx):return empty
        q=q.strip()[:180]
        context=''
        concepts=[]
        scores=np.zeros(len(arr))
        evidence=[]
        if q:
            text,context,visual,clauses=normalize_query(q,{str(Path(v['path']).parent) for v in videos.values()})
            names={i for i,v in videos.items() if text.lower() in Path(v['path']).stem.lower() or text.lower()==Path(v['path']).name.lower()}
            if names and (len(text)>2 or text.isnumeric()):
                scores=np.isin(idx[:,1],list(names)).astype(float)
                context=text
            elif not visual and context:
                scores=np.isin(idx[:,1],[i for i,v in videos.items() if context in v['path']]).astype(float)
            else:
                phrases=[text,visual or text]
                for _,name,pos,neg in clauses:
                    phrases.extend([pos,neg])
                    concepts.append(name)
                z=arr@self.model.text(tuple(phrases)).T
                scores=z[:,0]*.4+z[:,1]*.6
                if clauses:
                    positive=z[:,2::2]
                    diff=positive-z[:,3::2]
                    # 同时满足多个条件的画面优先，降低单一高分的影响
                    scores=.53*scores+.47*positive.mean(1)+.26*diff.min(1)
                    evidence=(diff>.012)
                    for j,name in enumerate(concepts):
                        if name in ('夜晚','白天'):
                            for v in np.unique(idx[:,1]):
                                tm=re.search(r'DJI_\d{8}(\d{2})(\d{2})(\d{2})_',Path(videos[v]['path']).name)
                                if not tm:continue
                                hr,minute,second=map(int,tm.groups())
                                take=idx[:,1]==v
                                local=(hr*3600+minute*60+second+idx[take,2])%86400
                                night=(local>=18*3600)|(local<6*3600)
                                ok=night if name=='夜晚' else ~night
                                scores[take]+=np.where(ok,.026,0.)
                                evidence[take,j] &= ok
                        elif name=='用餐':
                            evidence[:,j] &= positive[:,j]>.39
                    scores+=.009*evidence.sum(1)
                    if '用餐' in concepts and '街头' in concepts:
                        food=arr@self.model.text(('路边小吃摊的食物','人在街边吃着美食')).T
                        scores+=.34*(food.mean(1)-.38)
                        if re.search('吃|用餐|聚餐',text):
                            action=arr@self.model.text(('人们在路边坐着吃饭','有人在户外吃东西','人在街上走路','路人站在餐馆门口')).T
                            contrast=action[:,:2].mean(1)-action[:,2:].mean(1)
                            scores+=.64*contrast
                            evidence[:,concepts.index('用餐')] |= contrast>.052
                if context:
                    scores+=.045*np.isin(idx[:,1],[i for i,v in videos.items() if context in v['path']])
        ranked=np.argsort(-scores,kind='stable') if q else np.arange(len(idx))
        groups=collections.defaultdict(list)
        for i in ranked:
            fid,v,t=idx[i]
            if not q and scope!='stars' and not video:
                if groups[v]:continue
                target=min(6,int((videos[v]['dur'] or 0)*.2))
                if t<target and i+1<len(idx) and idx[i+1,1]==v:continue
            if q and scores[i]<max(scores[ranked[0]]-.08,.12):break
            if q and scope!='stars' and not video:
                if any(abs(idx[j,2]-t)<min(12,max(3,videos[v]['dur']/5)) for j in groups[v]):continue
                if len(groups[v])>=6:continue
            if q and scores[i]<=0: continue
            groups[v].append(i)
        best=[i for g in groups.values() for i in g]
        if video:best.sort(key=lambda i:idx[i,2])
        elif q and order=='rank':best.sort(key=lambda i:-scores[i])
        elif scope=='stars' and order=='rank':best.sort(key=lambda i:-marks[tuple(idx[i,1:])])
        else:best.sort(key=lambda i:(Path(videos[idx[i,1]]['path']).name,idx[i,2]),reverse=order!='asc')
        items=[]
        selected=best[offset:] if video else best[offset:offset+48]
        tags=np.argsort(-(arr[selected]@self.labels.T),axis=1)[:,:2]
        for i,tag in zip(selected,tags):
            fid,v,t=map(int,idx[i])
            vid=videos[v]
            hits=[concepts[j] for j,val in enumerate(evidence[i]) if val] if len(evidence) else []
            items.append(dict(id=fid,vid=v,t=t,star=(v,t) in marks,path=vid['path'],dur=vid['dur'],width=vid['w'],height=vid['h'],
                              codec=vid['codec'],proxy=bool(vid['proxy']),labels=[('城市街景' if LABELS[j]=='城市夜景' else '小吃摊位' if LABELS[j]=='夜市摊位' else LABELS[j]) for j in tag],hits=hits,step=vid['step']))
        weak=bool(q and items and ((concepts and not any(len(i['hits'])==len(concepts) for i in items[:5])) or scores[ranked[0]]<.37))
        return dict(items=items,total=len(best),files=len(groups),context=context,concepts=concepts,weak=weak)
