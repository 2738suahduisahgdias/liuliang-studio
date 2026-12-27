import {DeskPanel} from './DeskControls'
// 本机素材库沿用映序目录格式、来源说明和收藏记录。
import { PanelsTopLeft, ChevronDown, SlidersHorizontal, ArrowUpRight, ArrowUpDown, Check, LibraryBig, RotateCw, MapPin } from 'lucide-react'
import {DirectorDesk,DeskRail,useDesk,UseInShot} from './DirectorDesk'
import {mixDirections,mixNote,editedPrompt,pad} from './directorPlan'
import {CardActions,CardPlacement,LibraryHeader,LibrarySidebar,MethodPanel} from './LibraryNavigation'
import {methodCards,methodMap,routeSection,titleOf,personal,placements,inShot,urlOf,tokens,useCases,itemLabel,turnRank,rankTerms,searchIndex,usageTerms,previewInfo,type UseCase,type Section} from './LibraryCatalog'
import {MethodDemo} from './MethodDemo'
import {MethodCover} from './MethodIndex'
import {studies,caseOrder} from './directorCases'
import {Product3D} from './Product3D'
import {Workflow} from './Workflow'
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ExternalLink, Pause, Play, RotateCcw, Search, Star, X } from "lucide-react";
import { Link, Navigate, useParams, useSearchParams, useNavigate } from "react-router-dom";
import { Badge, Busy, Button, Empty, ErrorBox, Input, Modal, Textarea } from "@/components/ui";
import { PreviewArt } from "@/pages/MaterialLibraryPreview";
import { categories, type CardFields, type Category, type LocalCandidate, type LibraryItem, type WhiteModel } from "@/pages/materialLibraryData";
import {clipMap, motionItems} from './motion-sfx/catalog'
import {kouboItems,kouboMap,kouboURL} from './motion-sfx/koubo/catalog'
import {KouboDetail,KouboPreview,stopKoubo} from './motion-sfx/koubo/Detail'
import {SfxDetails, SfxPlayer} from './motion-sfx/Detail'
import {soundItems,soundDuration,soundSources,type CatalogItem} from './motion-sfx/SoundCatalog'
import {SoundCard,SoundDetail,SoundFilters,stopSound} from './motion-sfx/SoundCards'
import { derivedItems } from "@/pages/derivedLibraryData";
import { engineeringItems } from "@/pages/engineeringLibraryData";
import { directorItems as originalPrinciples } from "@/pages/directorLibraryData";
import { lensItems } from "@/pages/lensLibraryData";
import { shotcraftItems } from "@/pages/shotcraftLibraryData";
import { loadAtlasDetail, loadLibrarySources } from "@/pages/librarySources";
import { ArtistEvidenceDetails, AtlasOfficialDetails, DirectorDetails, EngineeringDetails, LensDetails, MotionPromptOfficialDetails, ShotcraftDetails } from "@/pages/MaterialLibraryOfficial";
import {codeOf} from "./video-fx/options"
import {FxStudio,FxThumb} from "./video-fx/Studio"
import { fxProjects,videoEffectItems, effectGroups, effectIndex, referenceIndex, matchesLibrarySource as matchesBaseSource } from "./video-fx/catalog";
import { VideoEffectDetail } from "./video-fx/Detail";
import TravelShotLab from "./TravelShotLab";
import "@/pages/MaterialLibrary.css";
import "./newNav.css";

const matchesLibrarySource=(item:CatalogItem,source:string)=>item.category==='sounds'
  ? !source||source===item.sound.sourceGroup
  : source==='sfx-kit'?clipMap.has(item.id):source==='local-sounds'?kouboMap.has(item.id):matchesBaseSource(item,source)

type Filters = { usage: string; sourceCategory: string; mediaKind: string; sourceGroup: string; atlasKind: string; decade: string; chapter: string; pack: string; subcategory: string; artistStyle: string; artistName: string; zone: string; aspect:string; seconds:string };


const emptyFilters: Filters = { usage: "", sourceCategory: "", mediaKind: "", sourceGroup: "", atlasKind: "", decade: "", chapter: "", pack: "", subcategory: "", artistStyle: "", artistName: "", zone: "", aspect:"", seconds:"" };
const LIBRARY_VIEW_KEY = "liuliang-visual-view-v1";
const LIBRARY_BEHAVIOR_KEY = "yingxu-library-behavior-v1";
type SortMode = "recommended" | "recent" | "official" | "favorite";
type UsageEntry = { count: number; lastUsed: number };
type LibraryBehavior = { favorites: string[]; viewed: Record<string, number>; usage: Record<string, UsageEntry>; sortModes: Partial<Record<Section, SortMode>> };

const recommendedIds: Record<Category, string[]> = {
  director: ["director-core-highlight", "director-hero-subject", "director-control-closeup", "director-shared-element-handoff", "director-variable-rhythm", "director-depth-light", "director-join-review"],
  styles: ["derived-style-soft-everyday-cats", "steel-engraving", "gaussian-blur", "datamoshing", "heliography", "193", "194", "ART-01", "ART-02", "ART-03", "ART-04", "ART-05"],
  motion: ["001", "002", "005", "010", "008", "016", "007", "017", "018", "044", "043", "217", "222", "229", "235", "lens-09", "lens-13", "lens-17", "lens-25", "lens-33", "lens-46", "lens-64"],
  "camera-light": ["027", "029", "033", "044", "098", "103", "105", "022", "lens-01", "lens-05", "lens-07", "lens-49", "lens-53", "lens-62"],
  identity: [],
  engineering: ["eng-teardown", "eng-teardown-v8", "eng-teardown-cessna", "eng-teardown-strandbeest", "eng-seecode", "eng-motiongit-dark-console", "eng-motiongit-multiscreen-charts", "eng-motiongit-deep-stage-product-focus"],
};
const templateCategoryOrder = ["Teardown 拆解仿真"];

function readLibraryBehavior(): LibraryBehavior {
  try {
    const value = JSON.parse(localStorage.getItem(LIBRARY_BEHAVIOR_KEY) || "{}");
    return { favorites: Array.isArray(value.favorites) ? value.favorites : [], usage: value.usage || {}, viewed:value.viewed||{}, sortModes: value.sortModes || {} };
  } catch {
    return { favorites: [], usage: {}, viewed:{}, sortModes: {} };
  }
}

function readLibraryView(): { queries: Partial<Record<Section, string>>; filters: Partial<Record<Section, Filters>> } {
  try {
    const value = JSON.parse(localStorage.getItem(LIBRARY_VIEW_KEY) || "{}");
    // 旧目录中的“无本地预览”筛选会让已补齐预览的用户看到空列表。
    if (value.filters?.engineering?.mediaKind === "image") value.filters.engineering.mediaKind = "";
    return { queries: value.queries || {}, filters: value.filters || {} };
  } catch {
    return { queries: {}, filters: {} };
  }
}
const fieldLabels: { key: keyof CardFields; label: string }[] = [
  { key: "styleCategory", label: "风格分类" },
  { key: "visualFeatures", label: "核心视觉特征" },
  { key: "palette", label: "配色" },
  { key: "typography", label: "字体与排版" },
  { key: "texture", label: "材质与纹理" },
  { key: "lighting", label: "光影" },
  { key: "composition", label: "构图" },
  { key: "usage", label: "适用场景" },
];

function FilterChips({ label, options, value, onChange }: { label: string; options: { value: string; label: string }[]; value: string; onChange: (value: string) => void }) {
  options = options.filter(o => o.value?.trim());
  if (!options.length) return null;
  return <fieldset className="library-filter-group"><legend>{label}</legend><div><button type="button" className="library-filter-chip" aria-pressed={!value} onClick={() => onChange("")}>全部</button>{options.map(option => <button type="button" className="library-filter-chip" key={option.value} aria-pressed={value === option.value} onClick={() => onChange(value === option.value ? "" : option.value)}>{option.label}</button>)}</div></fieldset>;
}

function SourcePreview({ item, onLoaded, detail = false }: { item: LibraryItem; onLoaded: (item: LibraryItem) => void; detail?: boolean }) {
  const [failed, setFailed] = useState(false);
  const [videoFailed,setVideoFailed] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [nearViewport, setNearViewport] = useState(detail || typeof IntersectionObserver !== "function");
  const previewRef = useRef<HTMLDivElement>(null);
  const reducedMotion = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  useEffect(() => {
    if (detail || item.sourceType !== "atlas" || item.imageUrl) return;
    if (typeof IntersectionObserver !== "function") return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        setNearViewport(true);
        observer.disconnect();
      }
    }, { rootMargin: "400px" });
    if (previewRef.current) observer.observe(previewRef.current);
    return () => observer.disconnect();
  }, [detail, item.id, item.imageUrl, item.sourceType]);
  useEffect(() => {
    let active = true;
    if (nearViewport && item.sourceType === "atlas" && !item.imageUrl) {
      void loadAtlasDetail(item).then(completed => { if (active) onLoaded(completed); }).catch(() => { if (active) setFailed(true); });
    }
    return () => { active = false; };
  }, [item, nearViewport, onLoaded]);
  if(codeOf(item.id))return <FxThumb id={item.id} reduced={reducedMotion}/>
  if (item.sourceType === "engineering" && !item.preview) return <div className="library-preview-empty ll-spec"><PanelsTopLeft size={28} strokeWidth={1.5}/><strong>{item.engineering?.outputs?.[0] || item.sourceCategory}</strong><span>仅有模板资料，暂无本地预览</span></div>;
  if ((item.sourceType === "motion-prompt" || item.sourceType === "lieflat-lens" || item.sourceType === "engineering" || item.sourceType === "video-shotcraft" || item.sourceType === "frame-atlas" || item.sourceType === "bb-video" || !item.sourceType) && item.mediaKind === "video") {
    const derived = !item.sourceType && !item.engineering;

    if (detail && clipMap.has(item.id)) return <SfxPlayer key={item.id} item={item} reduced={reducedMotion}/>
    const previewLabel = clipMap.has(item.id) ? "SFX Kit" : effectIndex.has(item.id) ? "视频特效" : derived ? "映序派生" : item.sourceType === "lieflat-lens" ? "Lieflat Lens" : item.sourceType === "video-shotcraft" ? "video-shotcraft" : item.sourceType === "frame-atlas" ? "画风志" : item.sourceType === "bb-video" ? "BB Video" : "官方";
    const accessibleName = `${item.name} ${previewLabel}${item.sourceType === "lieflat-lens" ? " " : ""}`;
    if (failed || !item.preview?.posterUrl) return <div className="library-preview-empty">{failed ? `${derived ? "派生" : "官方"}预览加载失败` : `${derived ? "派生" : "官方"}预览尚未生成`}</div>;
    if (detail && videoFailed) return <div className="ll-playback-fallback">
      <img className="library-art library-photo" src={item.preview.posterUrl} alt={item.name+' 缩略图'}/>
      <p>当前浏览器无法播放此视频。可在 Chrome 或 Safari 中打开。 <a href={item.preview.previewUrl} target="_blank" rel="noopener noreferrer">打开视频文件</a></p>
    </div>
    if (detail) return <video className="library-art library-official-video" src={item.preview.previewUrl} poster={item.preview.posterUrl} aria-label={`${accessibleName}动态预览`} controls autoPlay={!reducedMotion} loop muted playsInline onError={() => setVideoFailed(true)} />;
    return <div className="library-motion-preview" onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}>
      <img className="library-art library-photo" src={item.preview.posterUrl} alt={`${accessibleName}效果缩略图`} loading="lazy" onError={() => setFailed(true)} />
      {hovered && !videoFailed && !reducedMotion && item.preview.previewUrl && <video className="library-art library-motion-hover" src={item.preview.previewUrl} aria-hidden="true" autoPlay loop muted playsInline onError={() => setVideoFailed(true)} />}
    </div>;
  }
  if (item.sourceType && !item.imageUrl) {
    return <div ref={previewRef} className="library-preview-empty">{!nearViewport ? "滚动到附近后加载封面" : failed ? "官方预览加载失败" : "正在加载官方封面…"}</div>;
  }
  if (item.sourceType && item.imageUrl) {
    if (failed) return <div className="library-preview-empty">官方预览加载失败</div>;
    return <img className="library-art library-photo" src={item.imageUrl} alt={item.sourceType === "artist" ? `${item.name} 艺术家参考图` : `${item.name} 官方参考图`} loading="lazy" onError={() => setFailed(true)} />;
  }
  return <PreviewArt pattern={item.pattern} imageUrl={item.imageUrl} alt={item.imageUrl ? `${item.name} ${item.sourceCategory === "自定义原创" ? "映序原创图鉴" : "参考图"}` : ""} />;
}


const directorItems=originalPrinciples.map(item=>item.id==='director-motion-serves-information'&&item.director?{...item,director:{...item.director,check:['能用一句话解释每种运镜的必要性','去掉这个动作后，强调、空间关系或节奏有损失吗？没有就优先删掉。']}}:item)
const baseItems=[...derivedItems,...engineeringItems,...fxProjects,...directorItems,...lensItems,...shotcraftItems,...videoEffectItems,...motionItems,...kouboItems].filter(m=>m.category!=='identity')

function DirectorReference({open,title,onOpenChange,children,backLabel='返回导演台'}:React.ComponentProps<typeof Modal>&{backLabel?:string}){
  useEffect(()=>{if(open)window.scrollTo(0,0)},[open])
  if(!open)return null
  return <section className="ll-wrap ds-editor"><header className="ds-strip"><h2>{title}</h2><button type="button" onClick={()=>onOpenChange(false)}>{backLabel}</button></header>{children}</section>
}
export default function Gallery(){
  const [libraryItems, setLibraryItems] = useState<LibraryItem[]>(baseItems)
  const desk=useDesk(libraryItems)
  const navigate=useNavigate()
  const [recommendedFilter,setRecommendedFilter]=useState(emptyFilters)
  const params = useParams<{ category?: string }>()
  const [paramsFx,setParamsFx]=useSearchParams()
  const onlySuggested=paramsFx.get('recommended')==='1'
  const searchField=useRef<HTMLInputElement>(null)
  const [wideFilter,setWideFilter]=useState(emptyFilters)
  const [widePurpose,setWidePurpose]=useState<UseCase>('全部用途')
  const [initialView] = useState(readLibraryView);
  const [behavior] = useState(readLibraryBehavior);
  const [favoriteIds, setFavoriteIds] = useState<string[]>(behavior.favorites);
  const [viewed,setViewed]=useState(behavior.viewed)
  const [usage, setUsage] = useState<Record<string, UsageEntry>>(behavior.usage);
  const [sortModes, setSortModes] = useState<Partial<Record<Section, SortMode>>>(behavior.sortModes);
  const [queries, setQueries] = useState<Partial<Record<Section, string>>>(initialView.queries);
  // 带检索词打开音效链接时，避免沿用上次的分类、时长或来源而漏掉匹配条目。
  const [filters, setFilters] = useState<Partial<Record<Section, Filters>>>(()=>
    paramsFx.get('collection')==='video-effects'&&paramsFx.has('q')?{...initialView.filters,effects:emptyFilters}:
    paramsFx.get('type')==='sounds'&&paramsFx.has('q')?{...initialView.filters,sounds:emptyFilters}:
    params.category==='motion'&&/^(口播字效|口播文字动画|koubo-9f5ad-)/.test(paramsFx.get('q')||'')?{...initialView.filters,motion:emptyFilters}:initialView.filters);
  const [selectedIds, setSelectedIds] = useState<string[]>(()=>{
    try {const saved=JSON.parse(localStorage.getItem('ll-director-picks-v1')||'[]');return Array.isArray(saved)?saved.slice(0,5):[]}catch{return []}
  });
  useEffect(()=>{try{localStorage.setItem('ll-director-picks-v1',JSON.stringify(selectedIds))}catch{/* storage disabled */}},[selectedIds]);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [candidates, setCandidates] = useState<LocalCandidate[]>([]);
  useEffect(()=>{setCandidates([]);setNotice('')},[desk.p.id,desk.p.active])
  const [playing, setPlaying] = useState(false);
  const [playKey, setPlayKey] = useState(0);
  const [motionDraft, setMotionDraft] = useState<WhiteModel | null>(null);
  const [sourceErrors, setSourceErrors] = useState<string[]>([]);
  const [sourceLoading, setSourceLoading] = useState(true);
  const [sourceCached, setSourceCached] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [visibleLimits, setVisibleLimits] = useState<Partial<Record<Section, number>>>({});

  const applySourceResult = useCallback((result: { items: LibraryItem[]; errors: string[]; cached: boolean; sourceKey?: string }) => {
    if (!result.sourceKey) return;
    const sourceKey = result.sourceKey;
    const sourceType = sourceKey === "artists" ? "artist" : sourceKey;
    if (result.items.length) {
      const fresh=[...new Map(result.items.filter(item=>item.category!=='identity').map(m=>[m.id,m])).values()]
      const incoming=new Set(fresh.map(m=>m.id))
      setLibraryItems(current=>[...current.filter(item=>(item.sourceType!==sourceType||item.sourceCategory==="自定义动效")&&!incoming.has(item.id)),...fresh])
    }
    const label = sourceKey === "atlas" ? "Atlas：" : sourceKey === "motion-prompt" ? "Motion Prompt：" : sourceKey === "engineering" ? "工程模板目录：" : "艺术家证据：";
    setSourceErrors(current => [...current.filter(error => !error.startsWith(label)), ...result.errors]);
    setSourceCached(result.cached);
  }, []);

  const loadSources = useCallback(async (force = false) => {
    setSourceLoading(true);
    setSourceErrors([]);
    await loadLibrarySources(applySourceResult, force);
    setSourceLoading(false);
  }, [applySourceResult]);

  const onSourceLoaded = useCallback((completed: LibraryItem) => {
    setLibraryItems(current => current.map(item => item.id === completed.id ? completed : item));
  }, []);

  useEffect(() => {
    let active = true;
    void loadLibrarySources(result => { if (active) applySourceResult(result); }).then(() => {
      if (active) setSourceLoading(false);
    });
    return () => { active = false; };
  }, [applySourceResult]);

  useEffect(() => {
    try {
      localStorage.setItem(LIBRARY_VIEW_KEY, JSON.stringify({ queries, filters }));
    } catch {
      return;
    }
  }, [queries, filters]);

  useEffect(() => {
    try {
      localStorage.setItem(LIBRARY_BEHAVIOR_KEY, JSON.stringify({ favorites: favoriteIds, usage, viewed, sortModes }));
    } catch {
      return;
    }
  }, [favoriteIds, usage, viewed, sortModes]);

  const [expanded,setExpanded] = useState(false)
  const category = routeSection(params.category,paramsFx)
  // 声音与导演方法只进入浏览索引，不进入视觉候选、混搭和分镜引用。
  const indexed=useMemo(()=>[...libraryItems,...methodCards,...soundItems].map(searchIndex),[libraryItems])
  const used=useMemo(()=>placements(desk.p,desk.shots),[desk.p,desk.shots])
  const ranked=useMemo(()=>{
    const m=new Map<string,{score:number;why:string}>()
    for(const group of desk.candidates)for(const {m:item,score,why} of group.matches)m.set(item.id,{score,why})
    return m
  },[desk.candidates])
  const template = category === 'engineering' ? paramsFx.get('template') : null
  const directing=category==='director'
  const sub=paramsFx.get('view')
  const workflow=directing&&sub==='workflow'
  const workshop=category==='mix'
  const catalog=!workshop&&!directing
  const title=workflow?'广告技能流程':category?titleOf[category]:'素材库'
  useEffect(()=>{
    if(!catalog)return
    const focus=(e:KeyboardEvent)=>{
      if(e.key==='/'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!detailId&&
         !(e.target instanceof HTMLElement&&e.target.closest('input,textarea,select,[contenteditable]'))){
        e.preventDefault();searchField.current?.focus()
      }
    }
    window.addEventListener('keydown',focus)
    return ()=>window.removeEventListener('keydown',focus)
  },[catalog,detailId])
  const scrolls=useRef(new Map<string,number>())
  useEffect(()=>{
    setExpanded(false)
    setNotice('')
    setDetailId(null)
    const key=title
    const off=()=>scrolls.current.set(key,window.scrollY)
    const saved=scrolls.current.get(key)||0
    const frame=requestAnimationFrame(()=>window.scrollTo({top:saved}))
    window.addEventListener('scroll',off,{passive:true})
    return ()=>{cancelAnimationFrame(frame);window.removeEventListener('scroll',off)}
  },[title])
  // 验收清单可按原始模板 ID 直接定位到对应播放器，不依赖用户当前的排序或筛选。
  const linked = template ? libraryItems.find(item => item.category === 'engineering' &&
    (item.id === template || item.remoteId === template || item.sourceUrl === 'https://motiongit.com/' + template)) : undefined
  useEffect(() => {
    if (linked) {
      setDetailId(linked.id)
      setViewed(prev=>({...prev,[linked.id]:Date.now()}))
      setMotionDraft(linked.whiteModel || null)
    }
  }, [linked])
  function closeDetail() {
    setDetailId(null)
    if (template) {
      const next = new URLSearchParams(paramsFx)
      next.delete('template')
      setParamsFx(next, {replace:true})
    }
  }
  if(!category)return <Navigate to="/library/director" replace />
  if(directing&&(sub==='methods'||sub==='library')){
    const params=new URLSearchParams(paramsFx)
    params.delete('view')
    params.set('type','methods')
    params.set('group',sub==='methods'?'classic':'practice')
    return <Navigate to={'/library/all?'+params} replace/>
  }
  // 保留旧收藏、专题和验收单深链。
  const effectsOpen=category==='effects'
  const okinawa=effectsOpen&&paramsFx.get('trip')==='okinawa'
  const travel=effectsOpen&&(okinawa||paramsFx.get('tool')==='travel')
  const isMine=personal(category)
  function changeTrip(okinawaTrip:boolean){
    const next=new URLSearchParams(paramsFx)
    next.set('tool','travel')
    if (okinawaTrip)next.set('trip','okinawa')
    else next.delete('trip')
    setParamsFx(next)
  }
  const query=paramsFx.get('q')??((category==='methods'||category==='sounds'||onlySuggested||paramsFx.has('task'))&&!paramsFx.has('wide')?'':queries[category]??'')
  const terms=tokens(query)
  const across=terms.length>0&&paramsFx.has('wide')
  const current=across?'all':category
  const methods=current==='methods'
  const sounds=current==='sounds'
  const family=methods?paramsFx.get('group'):null
  const maker=methods?paramsFx.get('maker'):null
  const byDirector=maker&&Object.values(studies).some(c=>c.key===maker)?maker:''
  function methodFilter(group:string,who=''){
    const next=new URLSearchParams(paramsFx)
    if(group)next.set('group',group)
    else next.delete('group')
    if(who)next.set('maker',who)
    else next.delete('maker')
    setParamsFx(next)
  }
  const purpose=sounds?'全部用途':across?widePurpose:useCases.find(k=>k===paramsFx.get('task'))||'全部用途'
  const scoped=onlySuggested&&!across&&!sounds
  const filter=across?wideFilter:scoped?recommendedFilter:{...emptyFilters,...filters[category]}
  const sortMode=sortModes[current]||(current==='recent'?'recent':'recommended')
  const hasFilters=!!(query||byDirector||scoped||purpose!=='全部用途'||Object.values(filter).some(Boolean))
  const selectedItems=selectedIds.map(id=>libraryItems.find(item=>item.id===id)).filter((item):item is LibraryItem=>Boolean(item))
  const modalItem=indexed.find(x=>x.item.id===detailId)?.item||null
  const soundDetail=modalItem?.category==='sounds'?modalItem:null
  const detail=modalItem?.category==='sounds'?null:modalItem
  const craftDetail=detail?methodMap.get(detail.id):undefined
  const liked=new Set(favoriteIds)
  const includes=(section:Section,m:CatalogItem,kind:Section)=>{
    switch(section){
      case 'all':return true
      case 'director':return m.category==='director'&&!methodMap.has(m.id)
      case 'mine':return used.has(m.id)
      case 'shot':return inShot(used.get(m.id),desk.p.active)
      case 'recent':return !!viewed[m.id]
      case 'favorites':return liked.has(m.id)
      default:return section===kind
    }
  }
  const stats:Partial<Record<Section,number>>={all:0,shot:0,mine:0,favorites:0,recent:0}
  const categoryItems:CatalogItem[]=[]
  const visibleItems:CatalogItem[]=[]
  const scores=new Map<string,number>()
  const effectCounts=new Map<string,number>()
  const templateCounts=new Map<string,number>()
  const templateSubCounts=new Map<string,number>()
  const registered=new Set<string>()
  let classics=0,practices=0
  function count(key:Section){stats[key]=(stats[key]||0)+1}
  for(const x of indexed){
    const m=x.item,id=m.id
    registered.add(id)
    if(used.has(id))count('mine')
    if(inShot(used.get(id),desk.p.active))count('shot')
    if(viewed[id])count('recent')
    if(liked.has(id))count('favorites')
    const inType=includes(current,m,x.kind)
    if(inType)categoryItems.push(m)
    const score=rankTerms(x,terms)
    if(score<0||!x.use.includes(purpose)||(scoped&&!ranked.has(id)))continue
    count('all');count(x.kind)
    if(!inType)continue
    if(filter.aspect&&(x.aspect||'未标注')!==filter.aspect)continue
    const seconds=sounds?soundDuration(x.seconds):!x.seconds?'未标注':x.seconds<=5?'5 秒以内':x.seconds<=15?'5–15 秒':'15 秒以上'
    if(filter.seconds&&seconds!==filter.seconds)continue
    if(!matchesLibrarySource(m,filter.sourceGroup)||filter.usage&&!usageTerms(m).includes(filter.usage))continue
    if(current==='engineering'&&m.sourceCategory)templateCounts.set(m.sourceCategory,(templateCounts.get(m.sourceCategory)||0)+1)
    if(filter.sourceCategory&&filter.sourceCategory!==m.sourceCategory)continue
    if(filter.pack&&filter.pack!==m.sourcePack||filter.zone&&filter.zone!==m.engineering?.zone)continue
    if(filter.artistStyle&&filter.artistStyle!==m.artistStyle||filter.artistName&&filter.artistName!==m.artistName)continue
    if(filter.atlasKind&&filter.atlasKind!==m.atlasKind||filter.decade&&filter.decade!==m.decade||filter.chapter&&filter.chapter!==m.chapter)continue
    if(filter.mediaKind&&filter.mediaKind!==m.mediaKind)continue
    if(current==='effects'&&m.sourceSubcategory)effectCounts.set(m.sourceSubcategory,(effectCounts.get(m.sourceSubcategory)||0)+1)
    if(current==='engineering'&&filter.sourceCategory&&m.sourceCategory===filter.sourceCategory&&m.sourceSubcategory)templateSubCounts.set(m.sourceSubcategory,(templateSubCounts.get(m.sourceSubcategory)||0)+1)
    if(filter.subcategory&&filter.subcategory!==m.sourceSubcategory)continue
    if(methods){
      const craft=methodMap.get(id)
      if(craft)classics++
      else practices++
      if((family==='classic'&&!craft)||(family==='practice'&&craft))continue
      if(byDirector&&(!craft||studies[craft.id]?.key!==byDirector))continue
    }
    scores.set(id,score)
    visibleItems.push(m)
  }
  const unloaded=[...used].filter(([id,place])=>!registered.has(id)&&place.ref&&(current==='mine'||current==='shot'&&inShot(place,desk.p.active)))
  const allLocal=current==='engineering'&&categoryItems.length>engineeringItems.length&&categoryItems.every(m=>!!codeOf(m.id)||m.preview?.previewUrl?.startsWith('/library/engineering/'))
  const rank=(item:CatalogItem)=>{
    if(item.category==='sounds')return 100
    const pos=recommendedIds[item.category].indexOf(item.sourceType==='lieflat-lens'?'lens-'+item.remoteId:item.remoteId||item.id)
    return pos<0?100:pos
  }
  const sortedItems=[...visibleItems].sort((left,right)=>{
    const relevance=(scores.get(right.id)||0)-(scores.get(left.id)||0)
    if(relevance)return relevance
    if(scoped&&sortMode==='recommended'){
      const diff=(ranked.get(right.id)?.score||0)-(ranked.get(left.id)?.score||0)
      if(diff)return diff
    }
    if(sortMode==='official')return 0
    if(sortMode==='recent')return (viewed[right.id]||0)-(viewed[left.id]||0)
    if(sortMode==='favorite'){
      const favoriteDelta=Number(liked.has(right.id))-Number(liked.has(left.id))
      if(favoriteDelta)return favoriteDelta
    }
    if(current==='mine'||current==='shot'){
      const first=(m:CatalogItem)=>used.get(m.id)?.all?-1:used.get(m.id)?.shots[0]??0
      return first(left)-first(right)
    }
    if(purpose==='做转场')return turnRank(left)-turnRank(right)
    if(current==='engineering'){
      const previewFirst=Number(!!right.preview)-Number(!!left.preview)
      if(previewFirst)return previewFirst
    }
    if(methods&&sortMode==='recommended'){
      const order=(m:CatalogItem)=>{const c=methodMap.get(m.id);return c?caseOrder.indexOf(c.id):caseOrder.length}
      const delta=order(left)-order(right)
      if(delta)return delta
    }
    if(current==='all'&&!terms.length){
      const relative=(ranked.get(right.id)?.score||0)-(ranked.get(left.id)?.score||0)
      if(relative)return relative
    }
    // 逐条试听时保持相邻音效的位置，只有明确选择「最近看过」才按试听时间重排。
    const seen=(m:CatalogItem)=>m.category==='sounds'?0:viewed[m.id]||0
    return rank(left)-rank(right)||seen(right)-seen(left)
  })
  const visibleLimit=visibleLimits[current]||(current==='effects'?videoEffectItems.length:36)
  const pagedItems=sortedItems.slice(0,visibleLimit)
  const filterOptionItems = categoryItems.filter(item => matchesLibrarySource(item, filter.sourceGroup));
  const usageOptions = [...new Set(filterOptionItems.flatMap(item => usageTerms(item)).filter(value => value && value !== "暂未整理"))];
  const sourceOptions = [...new Set(filterOptionItems.map(item => item.sourceCategory))];
  const atlasItems = categoryItems.filter(item => item.sourceType === "atlas");
  const artistItems = categoryItems.filter(item => item.sourceType === "artist");
  const decadeOptions = [...new Set(atlasItems.map(item => item.decade).filter((value): value is string => Boolean(value)))].sort();
  const chapterOptions = [...new Set(atlasItems.map(item => item.chapter).filter((value): value is string => Boolean(value)))].sort();
  const artistDecadeOptions = [...new Set(artistItems.map(item => item.decade).filter((value): value is string => Boolean(value)))].sort();
  const artistStyleOptions = [...new Set(artistItems.map(item => item.artistStyle).filter((value): value is string => Boolean(value)))].sort();
  const artistNameOptions = [...new Set(artistItems.map(item => item.artistName).filter((value): value is string => Boolean(value)))].sort();
  const packOptions = [...new Set(filterOptionItems.map(item => item.sourcePack).filter((value): value is string => Boolean(value)))];
  const subcategoryOptions = [...new Set(filterOptionItems.filter(m=>m.sourceSubcategory!==m.sourceCategory).map(item => item.sourceSubcategory).filter((value): value is string => Boolean(value)))];
  const zoneOptions = [...new Set(categoryItems.map(item => item.engineering?.zone).filter((value): value is string => Boolean(value)))];


  function registerUse(id: string) {
    setUsage(current => ({ ...current, [id]: { count: (current[id]?.count || 0) + 1, lastUsed: Date.now() } }));
  }

  function toggleFavorite(id: string) {
    setFavoriteIds(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id]);
  }

  function toggleSelection(id: string) {
    setCandidates([]);
    setNotice("");
    if (selectedIds.includes(id)) {
      setSelectedIds(selectedIds.filter(item => item !== id));
      return;
    }
    if(codeOf(id)&&selectedIds.some(x=>codeOf(x))){
      setNotice('同一镜可选一套独立特效工程。请先移出已经选择的工程。')
      return
    }
    if (selectedIds.length >= 5) {
      setNotice("混搭台最多保留 5 张参考卡，请先移除一张。");
      return;
    }
    registerUse(id);
    setSelectedIds([...selectedIds, id]);
  }

  function generateCandidates() {
    if (selectedItems.length < 3) return;
    const generated = mixDirections(selectedItems,desk.s);
    setCandidates(generated);
    setNotice(`已生成 ${generated.length} 组混搭提示词。`);
  }

  function sendToShot(candidate:LocalCandidate) {
    desk.add(selectedItems,mixNote(selectedItems,candidate.variant))
    setNotice('全部参考与'+candidate.variant+'版调度已用于第 '+pad(desk.p.active+1)+' 镜，已加入导演执行单。')
  }

  async function copyPrompt(text: string, success: string, itemId?: string) {
    try {
      await navigator.clipboard.writeText(text);
      if (itemId) registerUse(itemId);
      setNotice(success);
    } catch {
      setNotice("浏览器未允许自动复制，请在提示词文本框中手动选择复制。");
    }
  }

  async function openDetail(item: CatalogItem) {
    stopSound();stopKoubo()
    setViewed(prev=>({...prev,[item.id]:Date.now()}))
    setDetailId(item.id);
    setMotionDraft(item.whiteModel || null);
    setPlaying(false);
    setNotice("");
    if (item.category==='sounds'||item.sourceType !== "atlas" || item.prompt) return;
    setDetailLoading(true);
    try {
      const completed = await loadAtlasDetail(item);
      setLibraryItems(current => current.map(candidate => candidate.id === item.id ? completed : candidate));
      setMotionDraft(completed.whiteModel || null);
    } catch (error) {
      setNotice(error instanceof Error ? `${error.message}；可点击“重试官方详情”。` : "Atlas 详情读取失败，请重试");
    } finally {
      setDetailLoading(false);
    }
  }

  function saveWhiteModel() {
    if (!detail || !motionDraft) return;
    if ((motionDraft.duration!=null&&motionDraft.duration<0.1)||(motionDraft.delay!=null&&motionDraft.delay<0)||(motionDraft.distance!=null&&motionDraft.distance<0)){setNotice("请检查时长、延迟与幅度。");return}
    const updated:LibraryItem={...detail,whiteModel:motionDraft,prompt:editedPrompt(motionDraft),version:(detail.version||0)+1,status:'confirmed'}
    setLibraryItems(current=>current.map(item=>item.id===detail.id?updated:item))
    setCandidates([])
    if(desk.s.refs.some(r=>r.id===detail.id))desk.add([updated])
    setNotice(`白模已应用为本次会话的新版本 v${(detail.version || 0) + 1}；提示词已更新，用于分镜后可在方案中保留。`);
  }
  function renderMixer() {
    return <>
      <p>选 3 至 5 张参考卡，分别生成克制、强化两版，再选一版用于当前分镜。</p>
      {selectedItems.length ? <ol className="library-selected-list">{selectedItems.map(item => <li key={item.id}><span><small>{categories[item.category].title}</small><strong>{item.name}</strong></span><button type="button" className="library-remove" aria-label={`移除${item.name}`} onClick={() => toggleSelection(item.id)}><X size={15} /></button></li>)}</ol> : <div className="library-mixer-empty"><strong>先挑三张参考卡</strong><span>在素材卡上点「加入混搭」，可跨分类选择参考。</span></div>}
      {selectedItems.length!==selectedIds.length&&<p role="status">部分选卡尚未载入。{sourceLoading?'请稍候。':'可移除未载入的记录。'}{!sourceLoading&&<Button onClick={()=>{setSelectedIds(selectedItems.map(x=>x.id));setCandidates([])}}>只保留已载入项</Button>}</p>}
      <Button variant="primary" disabled={selectedItems.length < 3||selectedItems.length!==selectedIds.length} onClick={generateCandidates}>生成本地候选</Button>
      <small className="library-mixer-note">每一版都使用全部参考。选卡保存在本机，应用到分镜后随导演方案保存。</small>
      {notice && <p className="library-notice" role="status">{notice}</p>}
    </>;
  }

  function suggest(on:boolean){
    const next=new URLSearchParams(paramsFx)
    if(on){
      next.set('recommended','1')
      for(const k of ['q','wide','task'])next.delete(k)
      setRecommendedFilter(emptyFilters)
    } else next.delete('recommended')
    setParamsFx(next)
  }
  function changeFilter(patch:Partial<Filters>){
    if(across)setWideFilter({...filter,...patch})
    else if(scoped)setRecommendedFilter({...filter,...patch})
    else setFilters(prev=>({...prev,[category!]:{...filter,...patch}}))
  }
  function updateQuery(value:string){
    const next=new URLSearchParams(paramsFx)
    if(category==='methods'||category==='sounds'){
      next.delete('wide')
      if(value)next.set('q',value)
      else next.delete('q')
      setParamsFx(next,{replace:true})
      return
    }
    // 首次输入扩大到全库，删除搜索词时回到先前类型、用途与筛选条件。
    if(!terms.length&&value.trim()&&!isMine){
      next.set('wide','1');setWideFilter(emptyFilters);setWidePurpose('全部用途')
    }
    if(!value.trim())next.delete('wide')
    next.delete('q')
    if(value.trim()&&(onlySuggested||next.has('task'))&&!next.has('wide'))next.set('q',value)
    if(next.toString()!==paramsFx.toString())setParamsFx(next,{replace:true})
    setQueries(prev=>({...prev,[category!]:value}))
  }
  function changePurpose(use:UseCase){
    if(across){setWidePurpose(use);return}
    const next=new URLSearchParams(paramsFx)
    if(use!=='全部用途'&&category!=='all'&&!isMine){
      const wide=new URLSearchParams({task:use})
      if(query.trim())wide.set('q',query)
      navigate('/library/all?'+wide.toString())
      return
    }
    if(query.trim())next.set('q',query)
    if(use==='全部用途')next.delete('task')
    else next.set('task',use)
    setParamsFx(next)
  }
  function clear(){
    setWideFilter(emptyFilters);setWidePurpose('全部用途');setRecommendedFilter(emptyFilters)
    setQueries(prev=>({...prev,[category!]:''}))
    setFilters(prev=>({...prev,[category!]:emptyFilters}))
    const next=new URLSearchParams(paramsFx)
    for(const k of ['wide','q','task','recommended','maker'])next.delete(k)
    setParamsFx(next,{replace:true})
  }
  function linkedSection(target:Section){
    const base=urlOf(target)
    if(personal(target)||isMine&&!across||target==='methods'&&!across||methods&&!query)return base
    const next=new URLSearchParams()
    if(query.trim())next.set('q',query)
    if(target!=='sounds'&&purpose!=='全部用途')next.set('task',purpose)
    if(target!=='sounds'&&scoped)next.set('recommended','1')
    if(!next.size)return base
    return base+(base.includes('?')?'&':'?')+next.toString()
  }
  const advanced=Object.entries(filter).filter(([key,value])=>value&&!['aspect','seconds'].includes(key)).length
  const scopedCount=categoryItems.filter(m=>ranked.has(m.id)).length
  const facets=(label:string,value:string,list:string[],onChange:(s:string)=>void)=>
    <FilterChips label={label} value={value} options={list.map(v=>({label:v,value:v}))} onChange={onChange}/>
  const activeFilterLabels=Object.values(filter).filter(Boolean)
  const filterLabel:Record<string,string>={image:'静态参考',video:'动态示例',audio:'音效',derived:'原创风格','sfx-kit':'SFX Kit','local-sounds':'本地采集',atlas:'Atlas 风格',artist:'艺术家',historical:'历史影像',digital:'数字与机器','video-effects':'视频特效','motion-prompt':'Motion Prompt','lieflat-lens':'Lieflat Lens',tinycharts:'Tinycharts'}
  const previewing=desk.preview&&desk.shots.some(s=>s.refs.some(r=>r.auto))
  const activeAuto=desk.s.refs.filter(r=>r.auto).length
  const toolsVisible=current==='effects'&&(travel||purpose==='剪旅行片')
  const localSound=soundDetail?.sound.sourceGroup==='local-sounds'
  const paired=!!detail&&kouboMap.has(detail.id)
  const fx=detail&&codeOf(detail.id)
  const inline=localSound||paired||!!fx
  const DetailView=directing||inline?DirectorReference:Modal
  return <div className="ll-gallery">
    <LibraryHeader category={current} mixCount={selectedIds.length} projectCount={stats.mine||0}/>
    <main hidden={inline||directing&&!!modalItem} className="ll-wrap library-page">
      {directing&&desk.msg&&<p role="status">{desk.msg}</p>}
      {directing&&sub==='hy3d'?<Product3D/>:workflow?<Workflow/>:directing&&<DirectorDesk view={sub==='desk'||paramsFx.has('film')?'desk':'templates'} d={desk} items={libraryItems} busy={!!detail} open={item=>void openDetail(item)}/>}
      {catalog&&<div className="lb-layout">
        <LibrarySidebar category={current} counts={stats} link={linkedSection}/>
        <div className="lb-body">
          <div className="lb-title">
            <h1>{across?'全库搜索':current==='all'&&purpose!=='全部用途'?purpose:title}</h1>
            <span className="ll-number" aria-live="polite">{visibleItems.length} 项</span>
            {allLocal&&<span className="ll-local-ready"><Check size={15}/>全部可本地预览</span>}
            {sounds?<span className="sound-note">48 kHz / 24 bit WAV</span>:
              <DeskRail d={desk} pick={!across?{count:scopedCount,on:scoped,toggle:()=>suggest(!onlySuggested)}:undefined}/>}
            {!isMine&&!sounds&&<Link className="lb-tray" to={urlOf('shot')}>镜 {pad(desk.s.number)} {previewing&&activeAuto?'含预选':'已选'} {stats.shot||0} 项 <ArrowUpRight size={15}/></Link>}
          </div>
          {previewing&&(current==='shot'||current==='mine'||scoped)&&
            <div className="lb-save">
              <span>此方案含自动预选，尚未写入旧方案。手动调整选材也会保存当前搭配。</span>
              <button className="button" onClick={()=>desk.cast('save')}>保存全片选材</button>
            </div>}
          {desk.failed&&<p role="alert" className="lb-error">浏览器存储失败，当前修改未保存。请先返回导演台导出方案。</p>}
          <div className="ll-search lb-search">
            <Search size={20}/><input ref={searchField} aria-label={sounds?'搜索音效':methods?'搜索导演、影片或手法':isMine&&!across?'搜索我的选材':'全库搜索'} value={query} onChange={e=>updateQuery(e.target.value)}
              placeholder={sounds?'搜索动作、声音或文件名，如 甩镜、翻书、move-zoom-in':methods?'搜索导演、影片或手法，如 王家卫、罗生门、蒙太奇':isMine&&!across?'搜索'+title+'…':'搜索素材、音效、用途、导演或作品'}/>
            {query?<button type="button" aria-label="清除搜索" onClick={()=>updateQuery('')}><X size={16}/></button>:<kbd>/</kbd>}
          </div>
          {methods?<div className="lb-uses method-filters" aria-label="方法分类">
            {([['','全部',classics+practices],['classic','经典方法',classics],['practice','实战手法',practices]] as const).map(([key,label,num])=>
              <button type="button" key={key} onClick={()=>methodFilter(key)} aria-pressed={(family||'')===key}>{label} {num}</button>)}
            {family!=='practice'&&<select aria-label="按导演筛选" value={byDirector} onChange={e=>methodFilter(family||'',e.target.value)}>
              <option value="">全部导演</option>
              {[...new Map(Object.values(studies).map(c=>[c.key,c.name])).entries()].map(([key,name])=><option key={key} value={key}>{name}</option>)}
            </select>}
            {hasFilters&&<button type="button" onClick={clear}>重置筛选</button>}
          </div>:<>
          {sounds?<div className="lb-uses" role="group" aria-label="音效来源">
            <button type="button" aria-pressed={!filter.sourceGroup} onClick={()=>changeFilter({sourceGroup:''})}>全部来源</button>
            {soundSources.map(({value,label})=><button key={value} type="button" aria-pressed={filter.sourceGroup===value}
              onClick={()=>changeFilter({sourceGroup:value,subcategory:''})}>{label}</button>)}
          </div>:<div className="lb-uses" aria-label="按创作用途筛选">{useCases.map(use=>
            <button key={use} type="button" aria-pressed={use===purpose} onClick={()=>changePurpose(use)}>{use}</button>)}
          </div>}
          <div className="lb-tools">
            {(sounds||current==='motion')&&<a className="kb-related" href={kouboURL}>{sounds?'查看配套文字动画':'口播字效 · 带声预览'}</a>}
            {sounds?<SoundFilters group={filter.subcategory} duration={filter.seconds}
              onGroup={subcategory=>changeFilter({subcategory})} onDuration={seconds=>changeFilter({seconds})}/>:<>
            <label className="lb-option">
              <select aria-label="预览方向" value={filter.aspect} onChange={e=>changeFilter({aspect:e.target.value})}>
                <option value="">预览方向</option>{['横屏','竖屏','方形','未标注'].map(v=><option key={v}>{v}</option>)}
              </select><ChevronDown size={14}/>
            </label>
            <label className="lb-option">
              <select aria-label="预览时长" value={filter.seconds} onChange={e=>changeFilter({seconds:e.target.value})}>
                <option value="">预览时长</option>{['5 秒以内','5–15 秒','15 秒以上','未标注'].map(v=><option key={v}>{v}</option>)}
              </select><ChevronDown size={14}/>
            </label>
            {current!=='effects'&&<button type="button" className="ll-filter" aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}>
              <SlidersHorizontal size={15}/>更多筛选{advanced>0?' · '+advanced:''}
            </button>}
            </>}
            <label className="ll-sort"><ArrowUpDown size={14}/>
              <select aria-label="排序方式" value={sortMode} onChange={e=>setSortModes({...sortModes,[current]:e.target.value as SortMode})}>
                <option value="recommended">{terms.length?'相关度优先':'推荐排序'}</option>
                <option value="recent">最近看过</option>
                <option value="favorite">收藏优先</option>
                <option value="official">原始顺序</option>
              </select><ChevronDown size={14}/>
            </label>
            {hasFilters&&<button type="button" className="lb-link" onClick={clear}>清空条件</button>}
          </div>
          {sounds&&<p className="lb-hint">点击波形试听，橙线标出动作卡点。导演台只自动匹配 SFX Kit 音效。本地采集的音效可下载后手动使用。</p>}
          {!sounds&&(filter.aspect||filter.seconds||current==='engineering')&&
            <p className="lb-hint">方向和时长来自已核验的本地预览。</p>}
          {current==='effects'&&<div className="lb-uses fx-groups" role="group" aria-label="特效分类">
            <button type="button" aria-pressed={!filter.subcategory} onClick={()=>changeFilter({subcategory:''})}>全部分类</button>
            {effectGroups.filter(value=>effectCounts.has(value)||value===filter.subcategory).map(value=><button key={value} type="button" aria-pressed={filter.subcategory===value}
              onClick={()=>changeFilter({subcategory:filter.subcategory===value?'':value})}>{value} · {effectCounts.get(value)||0}</button>)}
          </div>}
          {current==='engineering'&&<div className="lb-uses fx-groups" role="group" aria-label="模板分类">
            <button type="button" aria-pressed={!filter.sourceCategory} onClick={()=>changeFilter({sourceCategory:'',subcategory:''})}>全部分类</button>
            {[...templateCounts.entries()].sort((a,b)=>{const ai=templateCategoryOrder.indexOf(a[0]),bi=templateCategoryOrder.indexOf(b[0]);return (ai<0?99:ai)-(bi<0?99:bi)||b[1]-a[1]}).map(([value,num])=><button key={value} type="button" aria-pressed={filter.sourceCategory===value}
              onClick={()=>changeFilter({sourceCategory:filter.sourceCategory===value?'':value,subcategory:''})}>{value} · {num}</button>)}
          </div>}
          {current==='engineering'&&filter.sourceCategory&&templateSubCounts.size>0&&<div className="lb-uses fx-groups" role="group" aria-label="模板子分类">
            <button type="button" aria-pressed={!filter.subcategory} onClick={()=>changeFilter({subcategory:''})}>全部子分类</button>
            {[...templateSubCounts.entries()].sort((a,b)=>b[1]-a[1]).map(([value,num])=><button key={value} type="button" aria-pressed={filter.subcategory===value}
              onClick={()=>changeFilter({subcategory:filter.subcategory===value?'':value})}>{value} · {num}</button>)}
          </div>}
          {expanded&&!sounds&&<div className="library-filters" aria-label="更多筛选">
            {(current==='styles'||current==='all')&&<>
              <FilterChips label="素材来源" value={filter.sourceGroup} options={[
                {value:'atlas',label:'Atlas 风格'},{value:'artist',label:'艺术家'},{value:'derived',label:'原创风格'},{value:'frame-atlas',label:'画风志'},{value:'bb-video',label:'BB Video'},{value:'teardown',label:'Teardown'},{value:'tinycharts',label:'Tinycharts'},
                ...(current==='all'?[{value:'motion-prompt',label:'Motion Prompt'},{value:'lieflat-lens',label:'Lieflat Lens'},{value:'video-shotcraft',label:'video-shotcraft'},{value:'video-effects',label:'视频特效'},...soundSources]:[])
              ]} onChange={value=>changeFilter({sourceGroup:value,artistStyle:'',artistName:'',atlasKind:'',decade:'',chapter:'',sourceCategory:'',subcategory:'',usage:'',pack:''})}/>
              {(!filter.sourceGroup||filter.sourceGroup==='atlas')&&<>
                <FilterChips label="风格分类" value={filter.atlasKind} options={[{value:'historical',label:'历史影像'},{value:'digital',label:'数字与机器'}]} onChange={value=>changeFilter({atlasKind:value})}/>
                {facets('年代',filter.decade,decadeOptions,decade=>changeFilter({decade}))}
                {facets('数字章节',filter.chapter,chapterOptions,chapter=>changeFilter({chapter}))}
              </>}
              {filter.sourceGroup==='artist'&&<>
                {facets('美术风格',filter.artistStyle,artistStyleOptions,artistStyle=>changeFilter({artistStyle}))}
                {facets('年代',filter.decade,artistDecadeOptions,decade=>changeFilter({decade}))}
                {facets('艺术家名字',filter.artistName,artistNameOptions,artistName=>changeFilter({artistName}))}
              </>}
            </>}
            {current!=='effects'&&<>
              {facets(current==='engineering'?'模板分类':'来源分类',filter.sourceCategory,sourceOptions,sourceCategory=>changeFilter({sourceCategory}))}
              {facets('来源子分类',filter.subcategory,subcategoryOptions,subcategory=>changeFilter({subcategory}))}
              {facets('素材包',filter.pack,packOptions,pack=>changeFilter({pack}))}
              {facets('适用场景',filter.usage,usageOptions,usage=>changeFilter({usage}))}
              {facets('模板区域',filter.zone,zoneOptions,zone=>changeFilter({zone}))}
              <FilterChips label="媒体形式" value={filter.mediaKind} options={current==='engineering'?[{value:'video',label:'有本地预览'},...(allLocal?[]:[{value:'image',label:'无本地预览'}])]:[{value:'image',label:'静态参考'},{value:'video',label:'动态示例'},...(filterOptionItems.some(m=>m.category==='sounds')?[{value:'audio',label:'音效'}]:[])]} onChange={v=>changeFilter({mediaKind:v})}/>
            </>}
          </div>}
          </>}
          {(across||scoped||activeFilterLabels.length>0||query&&current!=='all')&&<div className="lb-applied">
            {across&&category!=='all'&&<Link to={linkedSection(category)}>仅搜{title}</Link>}
            {!across&&query&&current!=='all'&&<Link to={'/library/all?q='+encodeURIComponent(query)}>在全库中搜索</Link>}
            {scoped&&<button onClick={()=>suggest(false)}>本镜推荐<X size={13}/></button>}
            {Object.entries(filter).filter(([,v])=>v).map(([k,v])=><button key={k} onClick={()=>changeFilter({[k]:''})}>{filterLabel[v]||v}<X size={13}/></button>)}
          </div>}
          {notice&&!detail&&<p className="library-notice" role="status">{notice}</p>}
          {current==='effects'&&!toolsVisible&&<Link className="lb-travel" to={urlOf('effects')+'&tool=travel'}><MapPin size={16}/>旅行自动选镜 · 打开混剪工具与冲绳篇<ArrowUpRight size={14}/></Link>}
          {toolsVisible&&<TravelShotLab key={okinawa?'okinawa':'travel'} okinawa={okinawa} onTripChange={changeTrip}/>}
          {!methods&&!sounds&&sourceErrors.length>0&&<details className="lb-error"><summary>部分目录未载入，当前显示可用素材</summary>
            <ErrorBox>{sourceErrors.join(' / ')}<Button onClick={()=>void loadSources(true)}>重试</Button></ErrorBox>
          </details>}
          {unloaded.length>0&&<details className="lb-error"><summary>{unloaded.length} 项已有参考暂时无法预览，仍在执行单中</summary>
            {unloaded.map(([id,p])=><div key={id}>{p.ref?.title}<CardPlacement d={desk} position={p}/></div>)}
          </details>}
          <section aria-label={(across?'全库搜索':title)+'素材列表'}>
          {pagedItems.length?<><div className="ll-grid">{pagedItems.map(item=>{
            const selected=selectedIds.includes(item.id)
            const favorite=liked.has(item.id)
            if(item.category==='sounds')return <SoundCard key={item.id} sound={item.sound} favorite={favorite}
              onOpen={()=>void openDetail(item)} onFavorite={()=>toggleFavorite(item.id)}
              onListen={()=>setViewed(prev=>({...prev,[item.id]:Date.now()}))}/>
            const video=item.mediaKind==='video'&&(item.preview||codeOf(item.id))
            const method=methodMap.get(item.id)
            const example=method&&studies[method.id]
            const info=previewInfo(item)
            const group=clipMap.has(item.id)?'SFX Kit · '+item.sourceCategory:effectIndex.get(item.id)?.group||item.sourceCategory||item.sourcePack
            const label=example?method!.group+' · 《'+example.film+'》':[...new Set([itemLabel(item),method?.group||group])].filter(Boolean).join(' · ')
            const pos=used.get(item.id)
            const own=desk.s.refs.find(ref=>ref.id===item.id)
            const auto=(own||(current==='mine'?pos?.ref:null))?.auto
            const why=auto?.reason||(scoped?ranked.get(item.id)?.why:null)
            return <article className="library-card ll-card" data-fx-id={codeOf(item.id)?item.id:undefined} data-reference-id={referenceIndex.has(item.id)?item.id:undefined} key={item.id}>
              <div className="ll-picture">
                {kouboMap.has(item.id)?<KouboPreview id={item.id} open={()=>void openDetail(item)}/>:<button className="ll-preview" aria-label={'查看'+(example?example.name+'《'+example.film+'》':'')+item.name+'详情'} onClick={()=>void openDetail(item)}>
                  {method?<MethodCover craft={method}/>
                    :item.director?<MethodDemo id={item.id}/>:<SourcePreview item={item} onLoaded={onSourceLoaded}/>}
                  {video&&<span className="ll-play"><Play size={12} fill="currentColor"/>{info.seconds>0&&<span>{info.aspect} · {info.seconds.toFixed(1)}s</span>}</span>}
                </button>}
                <button className="ll-star" title={favorite?'取消收藏':'收藏'} aria-label={(favorite?'取消收藏':'收藏')+item.name} aria-pressed={favorite} onClick={()=>toggleFavorite(item.id)}><Star size={17} fill={favorite?'currentColor':'none'}/></button>
              </div>
              <div className="ll-copy">
                <div className="ll-card-meta"><span title={label}>{label}</span>{codeOf(item.id)&&<small>可编辑</small>}</div>
                <h2><button onClick={()=>void openDetail(item)}>{item.name}</button></h2>
                <p title={example?.observe||item.summary}>{example?.observe||item.summary}</p>
                {why&&<small className="lb-reason">{auto?auto.locked?'已锁定':desk.preview?'自动预选':'自动选材':'本镜推荐'} · {why}</small>}
                {personal(current)&&pos&&<CardPlacement position={pos} d={desk}/>}
                <CardActions d={desk} item={item} method={method} selected={selected} onMix={()=>toggleSelection(item.id)}/>
              </div>
            </article>
          })}</div>
          {visibleItems.length>visibleLimit&&<div className="library-more"><Button onClick={()=>setVisibleLimits(prev=>({...prev,[current]:visibleLimit+36}))}>显示更多 · 还剩 {visibleItems.length-visibleLimit} 项</Button></div>}
          </>:!hasFilters&&current==='favorites'?<Empty title="还没有收藏" description="点击素材右上角的星标，将常用素材保存在本机浏览器。" action={<Link className="button" to="/library/all">去选素材</Link>}/>
          :!hasFilters&&current==='recent'?<Empty title="还没有浏览记录" description="看过的素材详情会按打开时间出现在这里。" action={<Link className="button" to="/library/all">去选素材</Link>}/>
          :<Empty title={sourceLoading&&!sounds?'正在加载其他目录…':'当前没有匹配项'} description={sourceErrors.length&&!sounds?'有目录未载入，可以重试。':'换个关键词或放宽筛选条件。'} action={<div className="button-row">
            <Button onClick={clear}>清空条件</Button><Link className="button" to={'/library/all?q='+encodeURIComponent(query)}>查看全库</Link>
            {!sounds&&sourceErrors.length>0&&<Button onClick={()=>void loadSources(true)}><RotateCw size={15}/>重试加载</Button>}</div>}/>}
          </section>
        </div>
      </div>}
      {workshop&&<>
        <div className="ll-heading"><h1>动效混搭<span className="ll-number">{selectedIds.length}/5</span></h1></div>
        <section className="ll-mix-panel">
          {renderMixer()}
          <DeskRail d={desk}/>
          <Link to="/library/all" className="button">继续选材 <ArrowUpRight size={16}/></Link>
        </section>
    {workshop && candidates.length > 0 && <section className="library-candidates" aria-label="本地候选">
      <div className="section-heading"><div><h2>{candidates.length} 组本地候选</h2><p>保留全部参考，按主动作时长、位移和结果停顿区分两版。</p></div><Badge tone="orange">未调用 AI</Badge></div>
      <div className="library-candidate-grid dd-mixes">{candidates.map(candidate => <article className="library-candidate" key={candidate.id}>
        <h3>{candidate.variant}版 · {candidate.sourceIds.length} 张参考</h3>
        <Textarea aria-label={candidate.variant+'版提示词'} readOnly value={candidate.prompt} />
        <div className="button-row">
          <Button variant="primary" onClick={()=>sendToShot(candidate)}>用于第 {pad(desk.p.active+1)} 镜</Button>
          <Button onClick={() => void copyPrompt(candidate.prompt, "候选提示词已复制")}>复制提示词</Button>
          <Link className="button" to="/library/director?view=desk">查看分镜</Link>
        </div>
      </article>)}</div>
    </section>}
    </>}
    <footer className="ll-foot">
      <DeskPanel label="素材来源" title={<><LibraryBig size={16}/>素材来源{sourceLoading?' · 更新中':sourceErrors.length?' · 部分目录未加载':sourceCached?' · 含本地缓存':''}</>}>
        <p className="library-source-status">{['atlas','motion-prompt','artist','lieflat-lens','video-shotcraft','frame-atlas','bb-video','teardown','tinycharts'].map((src,i)=>
          ['Atlas','Motion Prompt','艺术家','Lieflat Lens','video-shotcraft','画风志','BB Video','Teardown','Tinycharts'][i]+' '+libraryItems.filter(x=>x.sourceType===src).length
        ).join('　·　')}　·　{soundSources.map(s=>(s.value==='sfx-kit'?'Wyzowl ':'')+s.label+' 音效 '+s.count).join('　·　')}</p>
        {sourceErrors.length>0 && <ErrorBox>{sourceErrors.join(' / ')}<Button onClick={()=>void loadSources(true)}>重试</Button></ErrorBox>}
        <p>收藏和最近看过的素材保存在本机浏览器。导演方案、选卡及用于分镜的参数保存在本机浏览器，未应用的白模调整仅本次有效。</p>
      </DeskPanel>
      <a href="http://127.0.0.1:17865/">刘量内容营销中心</a>
    </footer>
    </main>
    {!directing&&desk.msg&&<div className="dd-toast" role="status">{desk.msg}</div>}
    <DetailView {...(inline?{backLabel:'返回列表'}:{})} open={Boolean(modalItem)} onOpenChange={open => { if (!open) closeDetail(); }} title={modalItem?.name || "素材参考"} description={soundDetail?'音效 · '+soundDetail.sound.group:detail ? [...new Set([itemLabel(detail),detail.sourceCategory])].join(' · ') : undefined} wide={!soundDetail}>
      {soundDetail&&<SoundDetail key={soundDetail.id} sound={soundDetail.sound} favorite={liked.has(soundDetail.id)} onFavorite={()=>toggleFavorite(soundDetail.id)}/>}
      {craftDetail&&<MethodPanel method={craftDetail} d={desk} close={closeDetail}/>} 
      {detail&&paired&&<KouboDetail key={detail.id} id={detail.id}/>}
      {detail&&fx&&<FxStudio key={detail.id} item={detail} shot={desk.s.number}
        initial={desk.s.refs.find(r=>r.id==='fx-riemann-'+fx)?.fx} apply={params=>desk.add([detail],undefined,params)}/>}
      {detail && !fx && !paired && !craftDetail && <div className="library-detail-layout">
        <div className="library-detail-preview">{detail.director ? <MethodDemo id={detail.id} detail/> : detail.sourceType || detail.preview ? <SourcePreview item={detail} onLoaded={onSourceLoaded} detail /> : <PreviewArt key={playKey} pattern={detail.pattern} playing={playing} imageUrl={detail.imageUrl} alt={detail.imageUrl ? `${detail.name} 参考图` : ""} />}{!detail.director && detail.mediaKind === "video" && !detail.preview && detail.sourceType !== "motion-prompt" && <div className="button-row"><Button size="small" onClick={() => setPlaying(value => !value)}>{playing ? <Pause size={14} /> : <Play size={14} />}{playing ? "暂停动态示例" : "播放动态示例"}</Button><Button size="small" onClick={() => { setPlayKey(value => value + 1); setPlaying(true); }}><RotateCcw size={14} />重播</Button></div>}<p className="library-detail-summary">{detail.summary}</p>{detail.sourceUrl ? <a className="library-source-link" href={detail.sourceUrl} target="_blank" rel="noreferrer">打开原始来源<ExternalLink size={12} /></a> : null}</div>
        <div>{detail.status === "candidate" && <Badge tone="orange">映序派生候选 · 待确认</Badge>}{detailLoading && <Busy label="正在读取该条 Atlas 官方详情…" />}{clipMap.has(detail.id) ? <SfxDetails item={detail}/> : effectIndex.has(detail.id) ? <VideoEffectDetail id={detail.id} /> : detail.director ? <DirectorDetails item={detail} /> : detail.lens ? <LensDetails item={detail} /> : detail.shotcraft ? <ShotcraftDetails item={detail} /> : detail.engineering ? <EngineeringDetails item={detail} /> : detail.official?.motionPrompt ? <MotionPromptOfficialDetails item={detail} /> : detail.official?.atlas ? <AtlasOfficialDetails item={detail} /> : detail.artistEvidence ? <ArtistEvidenceDetails item={detail} /> : !detail.sourceType ? <dl className="library-full-fields">{fieldLabels.map(field => <div key={field.key}><dt>{field.label}</dt><dd>{detail.fields[field.key]}</dd></div>)}<div><dt>原始来源</dt><dd>{detail.source}</dd></div>{detail.officialUse && <div><dt>官方使用建议</dt><dd>{detail.officialUse}</dd></div>}</dl> : null}{detail.category === "styles" && detail.sourceType && <details className="library-derived-fields"><summary>映序图鉴字段与整理状态</summary><dl className="library-full-fields">{fieldLabels.map(field => <div key={field.key}><dt>{field.label}</dt><dd>{detail.fields[field.key]}</dd></div>)}<div><dt>原始来源</dt><dd>{detail.source}</dd></div></dl></details>}<label className="library-prompt-label" htmlFor="library-prompt">AI 提示词</label><Textarea id="library-prompt" aria-label="AI 提示词" readOnly value={detail.prompt} /><div className="button-row"><Button variant="primary" disabled={!detail.prompt} onClick={() => void copyPrompt(detail.prompt, "提示词已复制", detail.id)}>复制提示词</Button><Button onClick={() => toggleSelection(detail.id)}>{selectedIds.includes(detail.id) ? "移出混搭" : "加入混搭"}</Button><UseInShot d={desk} item={detail}/>{detail.sourceType === "atlas" && !detail.prompt && !detailLoading && <Button onClick={() => void openDetail(detail)}>重试官方详情</Button>}</div>{notice && <p className="library-notice" role="status">{notice}</p>}</div>
      </div>}
      {detail?.whiteModel && !fx && !paired && !effectIndex.has(detail.id) && motionDraft && <section className="library-white-model"><div className="library-white-model-heading"><h2>动效白模拆解</h2><small>原片仅供参考，应用后更新提示词。</small><Badge>{detail.version ? "已应用 v"+detail.version : "可调整运动参数"}</Badge></div><div className="library-white-model-grid"><div><h3>运动骨架</h3><p>{motionDraft.skeleton}</p><h3>可替换皮肤</h3><p>{motionDraft.skin}</p></div><div className="library-motion-fields"><label>动作时长（秒）<Input type="number" min="0.1" step="0.1" value={motionDraft.duration ?? ""} onChange={event => setMotionDraft({ ...motionDraft, duration: event.target.value ? Number(event.target.value) : null })} /></label><label>延迟（秒）<Input type="number" min="0" step="0.01" value={motionDraft.delay ?? ""} onChange={event => setMotionDraft({ ...motionDraft, delay: event.target.value ? Number(event.target.value) : null })} /></label><label>幅度（px）<Input type="number" min="0" value={motionDraft.distance ?? ""} onChange={event => setMotionDraft({ ...motionDraft, distance: event.target.value ? Number(event.target.value) : null })} /></label><label>方向<Input value={motionDraft.direction} onChange={event => setMotionDraft({ ...motionDraft, direction: event.target.value })} /></label><label>缓动<Input value={motionDraft.easing} onChange={event => setMotionDraft({ ...motionDraft, easing: event.target.value })} /></label></div></div><Button onClick={saveWhiteModel}>应用为本次会话新版本</Button></section>}
    </DetailView>
  </div>;
}
