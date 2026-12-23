// 本机素材库沿用映序目录格式、来源说明和收藏记录。
import { Clapperboard, Focus, Orbit, Palette, PanelsTopLeft, ChevronDown, SlidersHorizontal, Layers, ArrowUpRight, ArrowUpDown, Check, LibraryBig } from 'lucide-react'
import {DirectorDesk,DeskRail,useDesk,UseInShot} from './DirectorDesk'
import {mixDirections,mixNote,editedPrompt,pad,recommendations} from './directorPlan'
import {DirectorCover} from './DirectorCover'
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ExternalLink, Pause, Play, Plus, RotateCcw, Search, Star, X } from "lucide-react";
import { Link, Navigate, useParams, useSearchParams } from "react-router-dom";
import { Badge, Busy, Button, Empty, ErrorBox, Input, Modal, Textarea } from "@/components/ui";
import { PreviewArt } from "@/pages/MaterialLibraryPreview";
import { categories, type CardFields, type Category, type LocalCandidate, type LibraryItem, type WhiteModel } from "@/pages/materialLibraryData";
import { localCards as derivedItems, lensItems, shotcraftItems } from "@/pages/localCards";
import { engineeringItems } from "@/pages/engineeringLibraryData";
import { directorItems as originalPrinciples } from "@/pages/directorLibraryData";
import { loadAtlasDetail, loadLibrarySources } from "@/pages/librarySources";
import { ArtistEvidenceDetails, AtlasOfficialDetails, DirectorDetails, EngineeringDetails, LensDetails, MotionPromptOfficialDetails, ShotcraftDetails } from "@/pages/MaterialLibraryOfficial";
import { videoEffectItems, effectGroups, effectIndex, matchesLibrarySource } from "@/pages/videoEffects";
import { VideoEffectDetail } from "@/pages/VideoEffectDetail";
import TravelShotLab from "@/pages/TravelShotLab";
import "@/pages/MaterialLibrary.css";

type Filters = { usage: string; sourceCategory: string; mediaKind: string; sourceGroup: string; atlasKind: string; decade: string; chapter: string; pack: string; subcategory: string; artistStyle: string; artistName: string; license: string; zone: string };


const emptyFilters: Filters = { usage: "", sourceCategory: "", mediaKind: "", sourceGroup: "", atlasKind: "", decade: "", chapter: "", pack: "", subcategory: "", artistStyle: "", artistName: "", license: "", zone: "" };
const llDemoMode=document.body.dataset.space!=='personal'
const demoPrefix=llDemoMode?'demo.':''
const LIBRARY_VIEW_KEY = demoPrefix+"liuliang-visual-view-v1";
const LIBRARY_BEHAVIOR_KEY = demoPrefix+"yingxu-library-behavior-v1";
type SortMode = "recommended" | "recent" | "official";
type UsageEntry = { count: number; lastUsed: number };
type LibraryBehavior = { favorites: string[]; usage: Record<string, UsageEntry>; sortModes: Partial<Record<Section, SortMode>> };

const recommendedIds: Record<Category, string[]> = {
  director: ["director-core-highlight", "director-hero-subject", "director-control-closeup", "director-shared-element-handoff", "director-variable-rhythm", "director-depth-light", "director-join-review"],
  styles: ["derived-style-soft-everyday-cats", "steel-engraving", "gaussian-blur", "datamoshing", "heliography", "193", "194", "ART-01", "ART-02", "ART-03", "ART-04", "ART-05"],
  motion: ["001", "002", "005", "010", "008", "016", "007", "017", "018", "044", "043", "217", "222", "229", "235", "lens-09", "lens-13", "lens-17", "lens-25", "lens-33", "lens-46", "lens-64"],
  "camera-light": ["027", "029", "033", "044", "098", "103", "105", "022", "lens-01", "lens-05", "lens-07", "lens-49", "lens-53", "lens-62"],
  identity: [],
  engineering: ["eng-seecode", "eng-motiongit-dark-console", "eng-motiongit-multiscreen-charts", "eng-motiongit-deep-stage-product-focus"],
};

function readLibraryBehavior(): LibraryBehavior {
  try {
    const value = JSON.parse(localStorage.getItem(LIBRARY_BEHAVIOR_KEY) || "{}");
    return { favorites: Array.isArray(value.favorites) ? value.favorites : [], usage: value.usage || {}, sortModes: value.sortModes || {} };
  } catch {
    return { favorites: [], usage: {}, sortModes: {} };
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
  if (item.sourceType === "engineering" && !item.preview) return <div className="library-preview-empty ll-spec"><PanelsTopLeft size={28} strokeWidth={1.5}/><strong>{item.engineering?.outputs?.[0] || item.sourceCategory}</strong><span>仅有模板资料，暂无本地预览</span></div>;
  if ((item.sourceType === "motion-prompt" || item.sourceType === "lieflat-lens" || item.sourceType === "engineering" || item.sourceType === "video-shotcraft" || !item.sourceType) && item.mediaKind === "video") {
    const derived = !item.sourceType && !item.engineering;
    const previewLabel = effectIndex.has(item.id) ? "视频特效" : derived ? "本机派生" : item.sourceType === "lieflat-lens" ? "Lieflat Lens" : item.sourceType === "video-shotcraft" ? "video-shotcraft" : "官方";
    const accessibleName = `${item.name} ${previewLabel}${item.sourceType === "lieflat-lens" ? " " : ""}`;
    if (item.id.startsWith('local-') && item.preview?.previewUrl)
      return <video className="library-art library-official-video" src={item.preview.previewUrl+"#t=0.05"} controls={detail} preload="metadata" muted={!detail} playsInline/>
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
  return <PreviewArt pattern={item.pattern} imageUrl={item.imageUrl} alt={item.imageUrl ? `${item.name} ${item.sourceCategory === "自定义原创" ? "刘量原创图鉴" : "参考图"}` : ""} />;
}


const directorItems=originalPrinciples.map(item=>item.id==='director-motion-serves-information'&&item.director?{...item,director:{...item.director,check:['能用一句话解释每种运镜的必要性','去掉这个动作后，强调、空间关系或节奏有损失吗？没有就优先删掉。']}}:item)
const sections = [
  {id:'director', title:'导演台', icon:Clapperboard},
  {id:'camera-light', title:'运镜光影', icon:Focus},
  {id:'motion', title:'动效设计', icon:Orbit},
  {id:'styles', title:'视觉风格', icon:Palette},
  {id:'engineering', title:'工程模板', icon:PanelsTopLeft},
] as const
type Section = typeof sections[number]['id'] | 'favorites' | 'mix'
const sectionName = (id:Section) => sections.find(x => x.id===id)?.title ?? (id==='favorites'?'我的收藏':'动效混搭')


const searchCache = new WeakMap<LibraryItem, string>();

function searchText(item: LibraryItem) {
  let value = searchCache.get(item);
  if (value === undefined) {
    const use=item.id==='director-control-closeup'||item.id==='director-text-as-subject'||item.id==='director-sound-reading'?'口播 产品演示':''
    value = (item.director?[item.name,item.summary,item.sourceCategory,item.prompt,use,...item.director.do,...item.director.avoid,...item.director.check].join(' '):JSON.stringify(item)).toLocaleLowerCase();
    searchCache.set(item, value);
  }
  return value;
}

export default function Gallery() {
  const desk=useDesk()
  const [onlySuggested,suggest]=useState(false)
  const params = useParams<{ category?: string }>();
  const [libraryItems, setLibraryItems] = useState<LibraryItem[]>([...derivedItems, ...engineeringItems, ...directorItems, ...lensItems, ...shotcraftItems, ...videoEffectItems]);
  const [paramsFx, setParamsFx] = useSearchParams();
  const [effectQuery, setEffectQuery] = useState("");
  const [effectGroup, setEffectGroup] = useState("");
  const [initialView] = useState(readLibraryView);
  const [behavior] = useState(readLibraryBehavior);
  const [favoriteIds, setFavoriteIds] = useState<string[]>(behavior.favorites);
  const [usage, setUsage] = useState<Record<string, UsageEntry>>(behavior.usage);
  const [sortModes, setSortModes] = useState<Partial<Record<Section, SortMode>>>(behavior.sortModes);
  const [queries, setQueries] = useState<Partial<Record<Section, string>>>(initialView.queries);
  const [filters, setFilters] = useState<Partial<Record<Section, Filters>>>(initialView.filters);
  const [selectedIds, setSelectedIds] = useState<string[]>(()=>{
    try {const saved=JSON.parse(localStorage.getItem(demoPrefix+'ll-director-picks-v1')||'[]');return Array.isArray(saved)?saved.slice(0,5):[]}catch{return []}
  });
  useEffect(()=>{try{localStorage.setItem(demoPrefix+'ll-director-picks-v1',JSON.stringify(selectedIds))}catch{/* storage disabled */}},[selectedIds]);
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
      setLibraryItems(current => [...current.filter(item => (item.sourceType !== sourceType || item.sourceCategory === "自定义动效") && !result.items.some(fresh => fresh.id === item.id)), ...result.items]);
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
      localStorage.setItem(LIBRARY_BEHAVIOR_KEY, JSON.stringify({ favorites: favoriteIds, usage, sortModes }));
    } catch {
      return;
    }
  }, [favoriteIds, usage, sortModes]);

  const [expanded,setExpanded] = useState(false)
  const category = params.category as Section
  const ranked=useMemo(()=>{
    const m=new Map<string,number>()
    if(['motion','camera-light','styles','engineering'].includes(category)){
      const group=recommendations(libraryItems,desk.s,desk.p.genre).find(g=>g.category===category)
      group?.matches.forEach(x=>m.set(x.m.id,x.score))
    }
    return m
  },[libraryItems,category,desk.s,desk.p.genre])
  useEffect(()=>{suggest(false)},[category])
  const template = category === 'engineering' ? paramsFx.get('template') : null
  const favorites = category === 'favorites'
  const directing=category==='director'
  const sub=paramsFx.get('view')
  const directorView=sub==='methods'||sub==='library'?sub:'desk'
  const workshop = category === 'mix'
  const title = directing&&directorView==='library'?'实战手法':sectionName(category)
  useEffect(() => {
    setExpanded(false)
    setNotice('')
    setDetailId(null)
    window.scrollTo({top:0})
    document.title = title + ' · 刘量 · AI 导演与特效工作台'
  },[category,directorView])
  // 验收清单可按原始模板 ID 直接定位到对应播放器，不依赖用户当前的排序或筛选。
  const linked = template ? libraryItems.find(item => item.category === 'engineering' &&
    (item.id === template || item.remoteId === template || item.sourceUrl === 'https://motiongit.com/' + template)) : undefined
  useEffect(() => {
    if (linked) {
      setDetailId(linked.id)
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
  if(!favorites && !workshop && !sections.some(x=>x.id === category)) return <Navigate to="/library/director" replace />
  const effectsOpen = category === "styles" && paramsFx.get("collection") === "video-effects";
  const okinawa = effectsOpen && paramsFx.get("trip") === "okinawa";
  function changeTrip(isOkinawa: boolean) {
    const next = new URLSearchParams(paramsFx);
    if (isOkinawa) next.set("trip", "okinawa");
    else next.delete("trip");
    setParamsFx(next);
  }
  const query = effectsOpen ? effectQuery : queries[category] || "";
  const filter = effectsOpen ? { ...emptyFilters, sourceGroup: "video-effects", subcategory: effectGroup } : { ...emptyFilters, ...filters[category] };
  function changeStyleSource(value: string) {
    const next = new URLSearchParams(paramsFx);
    if (value === "video-effects") {
      next.set("collection", value);
      setEffectQuery("");
      setEffectGroup("");
      setParamsFx(next);
      return;
    }
    if (effectsOpen) {
      next.delete("collection");
      if (okinawa) next.delete("trip");
      setParamsFx(next);
      setQueries(current => ({ ...current, styles: "" }));
    }
    setFilters(current => ({ ...current, styles: { ...filter, sourceGroup: value, atlasKind: "", decade: "", chapter: "", subcategory: "", artistStyle: "", artistName: "" } }));
  }

  const collection = libraryItems.filter(item => item.category !== "identity" && favoriteIds.includes(item.id))
  const categoryItems = favorites ? collection : libraryItems.filter(item => item.category === category);
  const allLocal = category === "engineering" && categoryItems.length > 0 &&
    categoryItems.every(item => Boolean(item.preview?.previewUrl))
  // Static video references must not push asynchronously loaded designs off their original page.
  if (category === "styles" && !effectsOpen) {
    categoryItems.sort((a,b) => Number(effectIndex.has(a.id)) - Number(effectIndex.has(b.id)));
  }
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const scoped=onlySuggested&&ranked.size>0&&!effectsOpen
  const visibleItems = categoryItems.filter(item => {
    if(scoped&&!ranked.has(item.id))return false
    const matchesQuery = !normalizedQuery || normalizedQuery.split(/\s+/).every(term=>searchText(item).includes(term));
    const matchesSourceGroup = matchesLibrarySource(item, filter.sourceGroup);
    return matchesQuery && matchesSourceGroup && (!filter.artistStyle || item.artistStyle === filter.artistStyle) && (!filter.artistName || item.artistName === filter.artistName) && (!filter.usage || (item.usageGroups || [item.usageGroup || item.fields.usage]).includes(filter.usage)) && (!filter.sourceCategory || item.sourceCategory === filter.sourceCategory) && (!filter.mediaKind || item.mediaKind === filter.mediaKind) && (!filter.atlasKind || item.atlasKind === filter.atlasKind) && (!filter.decade || item.decade === filter.decade) && (!filter.chapter || item.chapter === filter.chapter) && (!filter.pack || item.sourcePack === filter.pack) && (!filter.subcategory || item.sourceSubcategory === filter.subcategory) && (!filter.license || item.engineering?.license === filter.license) && (!filter.zone || item.engineering?.zone === filter.zone);
  });
  const sortMode = sortModes[category] || "recommended";
  const sortedItems = [...visibleItems].sort((left, right) => {
    if(scoped&&sortMode==='recommended'){const diff=ranked.get(right.id)!-ranked.get(left.id)!;if(diff)return diff}
    const favoriteDelta = Number(favoriteIds.includes(right.id)) - Number(favoriteIds.includes(left.id));
    if (favoriteDelta) return favoriteDelta;
    if (sortMode === "official") return 0;
    if (sortMode === "recent") return (usage[right.id]?.lastUsed || 0) - (usage[left.id]?.lastUsed || 0);
    if (category === "engineering") {
      const previewFirst = Number(!!right.preview) - Number(!!left.preview)
      if (previewFirst) return previewFirst
    }
    const leftRank = (recommendedIds[category as Category] || []).indexOf(left.sourceType === "lieflat-lens" ? `lens-${left.remoteId}` : left.remoteId || left.id);
    const rightRank = (recommendedIds[category as Category] || []).indexOf(right.sourceType === "lieflat-lens" ? `lens-${right.remoteId}` : right.remoteId || right.id);
    const leftRecommended = leftRank < 0 ? (recommendedIds[category as Category] || []).length + 100 : leftRank;
    const rightRecommended = rightRank < 0 ? (recommendedIds[category as Category] || []).length + 100 : rightRank;
    return leftRecommended - rightRecommended || (usage[right.id]?.lastUsed || 0) - (usage[left.id]?.lastUsed || 0);
  });
  const visibleLimit = effectsOpen ? videoEffectItems.length : visibleLimits[category] || 48;
  const pagedItems = sortedItems.slice(0, visibleLimit);
  const selectedItems = selectedIds.map(id => libraryItems.find(item => item.id === id)).filter((item): item is LibraryItem => Boolean(item));
  const detail = libraryItems.find(item => item.id === detailId) || null;
  const filterOptionItems = categoryItems.filter(item => matchesLibrarySource(item, filter.sourceGroup));
  const usageOptions = [...new Set(filterOptionItems.flatMap(item => item.usageGroups || [item.usageGroup || item.fields.usage]).filter(value => value && value !== "暂未整理"))];
  const sourceOptions = [...new Set(filterOptionItems.map(item => item.sourceCategory))];
  const atlasItems = categoryItems.filter(item => item.sourceType === "atlas");
  const artistItems = categoryItems.filter(item => item.sourceType === "artist");
  const decadeOptions = [...new Set(atlasItems.map(item => item.decade).filter((value): value is string => Boolean(value)))].sort();
  const chapterOptions = [...new Set(atlasItems.map(item => item.chapter).filter((value): value is string => Boolean(value)))].sort();
  const artistDecadeOptions = [...new Set(artistItems.map(item => item.decade).filter((value): value is string => Boolean(value)))].sort();
  const artistStyleOptions = [...new Set(artistItems.map(item => item.artistStyle).filter((value): value is string => Boolean(value)))].sort();
  const artistNameOptions = [...new Set(artistItems.map(item => item.artistName).filter((value): value is string => Boolean(value)))].sort();
  const packOptions = [...new Set(filterOptionItems.map(item => item.sourcePack).filter((value): value is string => Boolean(value)))];
  const subcategoryOptions = [...new Set(filterOptionItems.map(item => item.sourceSubcategory).filter((value): value is string => Boolean(value)))];
  const licenseOrder = ["MIT 开放许可", "开放许可", "商业使用", "个人使用", "待核查"];
  const licenseOptions = [...new Set(categoryItems.map(item => item.engineering?.license).filter((value): value is string => Boolean(value)))].sort((left, right) => licenseOrder.indexOf(left) - licenseOrder.indexOf(right));
  const zoneOptions = [...new Set(categoryItems.map(item => item.engineering?.zone).filter((value): value is string => Boolean(value)))];
  const hasFilters = Boolean(query) || (effectsOpen ? Boolean(effectGroup) : Object.values(filter).some(Boolean));

  function registerUse(id: string) {
    setUsage(current => ({ ...current, [id]: { count: (current[id]?.count || 0) + 1, lastUsed: Date.now() } }));
  }

  function toggleFavorite(id: string) {
    setFavoriteIds(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id]);
    registerUse(id);
  }

  function toggleSelection(id: string) {
    setCandidates([]);
    setNotice("");
    if (selectedIds.includes(id)) {
      setSelectedIds(selectedIds.filter(item => item !== id));
      return;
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

  async function openDetail(item: LibraryItem) {
    registerUse(item.id);
    setDetailId(item.id);
    setMotionDraft(item.whiteModel || null);
    setPlaying(false);
    setNotice("");
    if (item.sourceType !== "atlas" || item.prompt) return;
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
      {selectedItems.length ? <ol className="library-selected-list">{selectedItems.map(item => <li key={item.id}><span><small>{categories[item.category].title}</small><strong>{item.name}</strong></span><button type="button" className="library-remove" aria-label={`移除${item.name}`} onClick={() => toggleSelection(item.id)}><X size={15} /></button></li>)}</ol> : <div className="library-mixer-empty"><strong>先挑三张参考卡</strong><span>在素材卡上点加号，跨分类选择参考。</span></div>}
      {selectedItems.length!==selectedIds.length&&<p role="status">部分选卡尚未载入。{sourceLoading?'请稍候。':'可移除未载入的记录。'}{!sourceLoading&&<Button onClick={()=>{setSelectedIds(selectedItems.map(x=>x.id));setCandidates([])}}>只保留已载入项</Button>}</p>}
      <Button variant="primary" disabled={selectedItems.length < 3||selectedItems.length!==selectedIds.length} onClick={generateCandidates}>生成本地候选</Button>
      <small className="library-mixer-note">每一版都使用全部参考。选卡保存在本机，应用到分镜后随导演方案保存。</small>
      {notice && <p className="library-notice" role="status">{notice}</p>}
    </>;
  }

  const clear = () => {
    setEffectQuery(''); setEffectGroup('')
    setQueries(current => ({ ...current, [category]: '' }))
    setFilters(current => ({ ...current, [category]: emptyFilters }))
  }
  const updateQuery = (value:string) => effectsOpen ? setEffectQuery(value) : setQueries(current => ({...current,[category]:value}))
  const advanced = Object.entries(filter).filter(([key,value])=>value && !["sourceCategory","sourceGroup"].includes(key)).length
  const quick = category === 'director' || category === 'engineering' || category === 'styles'
  const optionGroup = (category==='engineering' ? '形态' : '分类')
  return <div className="ll-gallery">
    <div style={{display:'flex',padding:10,gap:14,alignItems:'center',flexWrap:'wrap'}}>
     {llDemoMode&&<><strong>晴波 · 编辑真实分镜、运镜和声音设计</strong><button onClick={()=>{for(const k of [LIBRARY_VIEW_KEY,LIBRARY_BEHAVIOR_KEY,'demo.ll-director-picks-v1','demo.ll-director-desk-v1'])localStorage.removeItem(k);location.reload()}}>恢复演示数据</button></>}
     <button onClick={()=>{location.href='http://127.0.0.1:'+(Number(location.port)+(llDemoMode?-10000:10000))+'/library/director'}}>{llDemoMode?'使用我的数据':'体验演示数据'}</button>
    </div>
    {!llDemoMode&&<section style={{padding:12}}>首次创作　① 选择片型，新建项目　② 输入产品卖点、文稿与时长　③ 按分镜选择运镜和特效，导出执行单。原始素材请保留在自己的项目目录。</section>}
    <header className="ll-mast">
      <div className="ll-wrap ll-mast-in">
        <Link to="/library/director" className="ll-logo" aria-label="刘量 · AI 导演与特效工作台">
          <span><Clapperboard size={22} strokeWidth={2.1}/></span>刘量 · AI 导演与特效工作台
        </Link>
        <nav aria-label="素材分类">{sections.map(({id,title:label,icon:Icon}) =>
          <Link key={id} to={'/library/'+id} aria-current={category===id?'page':undefined}><Icon size={17}/>{label}</Link>
        )}</nav>
        <div className="ll-util">
          <Link to="/library/favorites" aria-current={favorites?'page':undefined} aria-label="我的收藏">
            <Star size={17} fill={favorites?'currentColor':'none'}/><span>收藏</span>{collection.length>0 && <small>{collection.length}</small>}
          </Link>
          <Link className="ll-mix" to="/library/mix" aria-label="动效混搭"><Layers size={17}/>混搭{selectedIds.length>0 && <small>{selectedIds.length}</small>}</Link>
        </div>
      </div>
    </header>
    <main className="ll-wrap library-page">
      {directing?<DirectorDesk d={desk} view={directorView} items={libraryItems} busy={!!detail} open={item=>void openDetail(item)}/> :<DeskRail d={desk} pick={!effectsOpen?{count:ranked.size,on:scoped,toggle:()=>{if(!scoped)clear();suggest(!scoped)}}:undefined}/>}
      {(!directing||directorView==='library')&&<>
      <div className="ll-heading">
        <h1>{title}<span className="ll-number">{workshop?selectedIds.length+'/5':visibleItems.length}</span>
          {allLocal && <span className="ll-local-ready"><Check size={15}/>全部可本地预览</span>}
        </h1>
        {!workshop && <div className="ll-tools">
          <label className="ll-search">
            <Search size={18}/><input aria-label="搜索当前分类" value={query} onChange={event=>updateQuery(event.target.value)}
              placeholder={category==='director'?'搜索手法、构图、提示词…':'搜索'+title+'…'}/>
            {query && <button aria-label="清除搜索" onClick={()=>updateQuery('')}><X size={16}/></button>}
          </label>
          {!favorites && category!=='director' && <button className="ll-filter" aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}>
            <SlidersHorizontal size={16}/> 筛选{advanced ? ' · '+advanced : ''}
          </button>}
          <label className="ll-sort"><ArrowUpDown size={15}/>
            <select aria-label="排序方式" value={sortMode} onChange={e=>setSortModes({...sortModes,[category]:e.target.value as SortMode})}>
              <option value="recommended">推荐排序</option>
              <option value="recent">最近使用</option>
              <option value="official">原始顺序</option>
            </select><ChevronDown size={14}/>
          </label>
        </div>}
      </div>
      {quick && <div className="ll-quick">
        {category==='styles' ? <FilterChips label="素材来源" value={filter.sourceGroup} options={[{value:'atlas',label:'Atlas 风格'},{value:'artist',label:'艺术家'},{value:'derived',label:'原创风格'},{value:'video-effects',label:'视频特效'}]} onChange={changeStyleSource}/>
        : <FilterChips label={optionGroup} value={filter.sourceCategory} options={sourceOptions.map(value=>({value,label:value}))} onChange={value=>setFilters(current=>({...current,[category]:{...filter,sourceCategory:value}}))}/>}
      </div>}
      {expanded && <div className="library-filters" aria-label="更多筛选">
        {category === 'styles' && <>
        {effectsOpen && <FilterChips label="特效分类" value={effectGroup} options={effectGroups} onChange={setEffectGroup} />}
        {(!filter.sourceGroup || filter.sourceGroup === "atlas") && <>
          <FilterChips label="风格分类" value={filter.atlasKind} options={[{ value: "historical", label: "历史影像" }, { value: "digital", label: "数字与机器" }]} onChange={value => setFilters(current => ({ ...current, [category]: { ...filter, atlasKind: value } }))} />
          <FilterChips label="年代" value={filter.decade} options={decadeOptions.map(value => ({ value, label: value }))} onChange={value => setFilters(current => ({ ...current, [category]: { ...filter, decade: value } }))} />
          <FilterChips label="数字章节" value={filter.chapter} options={chapterOptions.map(value => ({ value, label: value }))} onChange={value => setFilters(current => ({ ...current, [category]: { ...filter, chapter: value } }))} />
        </>}
        {filter.sourceGroup === "artist" && <>
          <FilterChips label="美术风格" value={filter.artistStyle} options={artistStyleOptions.map(value => ({ value, label: value }))} onChange={value => setFilters(current => ({ ...current, [category]: { ...filter, artistStyle: value } }))} />
          <FilterChips label="年代" value={filter.decade} options={artistDecadeOptions.map(value => ({ value, label: value }))} onChange={value => setFilters(current => ({ ...current, [category]: { ...filter, decade: value } }))} />
          <FilterChips label="艺术家名字" value={filter.artistName} options={artistNameOptions.map(value => ({ value, label: value }))} onChange={value => setFilters(current => ({ ...current, [category]: { ...filter, artistName: value } }))} />
        </>}
        {filter.sourceGroup === "derived" && <FilterChips label="原创分类" value={filter.subcategory} options={subcategoryOptions.map(value => ({ value, label: value }))} onChange={value => setFilters(current => ({ ...current, [category]: { ...filter, subcategory: value } }))} />}
      </>}

        {(category === 'motion' || category==='camera-light') && <>
        <FilterChips label="来源分类" value={filter.sourceCategory} options={sourceOptions.map(value => ({ value, label: value }))} onChange={value => setFilters(current => ({ ...current, [category]: { ...filter, sourceCategory: value } }))} />
        <FilterChips label="官方 Pack" value={filter.pack} options={packOptions.map(value => ({ value, label: value }))} onChange={value => setFilters(current => ({ ...current, [category]: { ...filter, pack: value } }))} />
        <FilterChips label="来源子分类" value={filter.subcategory} options={subcategoryOptions.map(value => ({ value, label: value }))} onChange={value => setFilters(current => ({ ...current, [category]: { ...filter, subcategory: value } }))} />
      </>}

        {category==='engineering' && <>
        <FilterChips label="许可" value={filter.license} options={licenseOptions.map(value => ({ value, label: value }))} onChange={value => setFilters(current => ({ ...current, [category]: { ...filter, license: value } }))} />
        <FilterChips label="区域" value={filter.zone} options={zoneOptions.map(value => ({ value, label: value }))} onChange={value => setFilters(current => ({ ...current, [category]: { ...filter, zone: value } }))} />
      </>}
      {!effectsOpen && <>
      <FilterChips label="适用场景" value={filter.usage} options={usageOptions.map(value => ({ value, label: value }))} onChange={value => setFilters(current => ({ ...current, [category]: { ...filter, usage: value } }))} />
      <FilterChips label="媒体形式" value={filter.mediaKind} options={category === "engineering" ? [{ value: "video", label: "有本地预览" }, ...(allLocal ? [] : [{ value: "image", label: "无本地预览" }])] : [{ value: "image", label: "静态图" }, { value: "video", label: "动态示例" }]} onChange={value => setFilters(current => ({ ...current, [category]: { ...filter, mediaKind: value } }))} />
      </>}

      </div>}
      {hasFilters && category!=='director' && <button className="ll-reset" onClick={clear}><X size={14}/> 清空搜索与筛选</button>}
      {notice && !detail && !workshop && <p className="library-notice" role="status">{notice}</p>}
      {effectsOpen && <TravelShotLab key={okinawa ? "okinawa" : "travel"} okinawa={okinawa} onTripChange={changeTrip} />}
      {workshop ? <section className="ll-mix-panel">
        {renderMixer()}
        <Link to="/library/motion" className="button">挑选动效 <ArrowUpRight size={16}/></Link>
      </section> : <section aria-label={title + "素材列表"}>
        {pagedItems.length ? <>
          <div className="ll-grid">{pagedItems.map(item=>{
            const selected = selectedIds.includes(item.id)
            const liked = favoriteIds.includes(item.id)
            const video = item.mediaKind==='video'
            const label = effectIndex.get(item.id)?.group || item.sourceCategory || item.sourcePack || categories[item.category].title
            return <article className="library-card ll-card" key={item.id}>
              <div className="ll-picture">
                <button className="ll-preview" aria-label={'查看'+item.name+'详情'} onClick={()=>void openDetail(item)}>
                  {item.director ? <DirectorCover id={item.id}/> : <SourcePreview item={item} onLoaded={onSourceLoaded}/>}
                  {video && item.preview && <span className="ll-play"><Play size={13} fill="currentColor"/></span>}
                </button>
                <button className="ll-star" title={liked?"取消收藏":"收藏"} aria-label={(liked?'取消收藏':'收藏')+item.name} aria-pressed={liked} onClick={()=>toggleFavorite(item.id)}><Star size={17} fill={liked?'currentColor':'none'}/></button>
              </div>
              <div className="ll-copy">
                <div className="ll-card-meta"><span>{label}</span>{item.engineering && <small>{item.engineering.license}</small>}
                  <button className="ll-add" title={selected?'移出混搭':'加入混搭'} aria-label={(selected?'移出混搭':'加入混搭')+item.name} aria-pressed={selected} onClick={()=>toggleSelection(item.id)}>{selected?<Check size={16}/>:<Plus size={17}/>}</button>
                </div>
                <h2><button onClick={()=>void openDetail(item)}>{item.name}</button></h2>
                <p>{item.summary}</p>
                {scoped&&<button className="dd-assign" aria-pressed={desk.s.refs.some(r=>r.id===item.id)} onClick={()=>desk.add([item])}>
                  <Clapperboard size={14}/>{desk.s.refs.some(r=>r.id===item.id)?'已用于':'用于'}第 {pad(desk.s.number)} 镜
                </button>}
              </div>
            </article>
          })}</div>
          {visibleItems.length > visibleLimit && <div className="library-more"><Button onClick={() => setVisibleLimits(current => ({ ...current, [category]: visibleLimit + 48 }))}>显示更多 · 还剩 {visibleItems.length - visibleLimit} 张</Button></div>}
        </> : favorites && !query && !collection.length ? <Empty title="还没有收藏" description="点击素材右上角的星标，把常用的导演手法、运镜和动效收在一起。" action={<Link className="button" to="/library/director">浏览导演手法</Link>}/>
          : <Empty title="没有匹配的素材" description="换个关键词再试，或重置当前分类的筛选条件。" action={<Button onClick={clear}>清空搜索与筛选</Button>}/>}
      </section>}
    {workshop && candidates.length > 0 && <section className="library-candidates" aria-label="本地候选">
      <div className="section-heading"><div><h2>{candidates.length} 组本地候选</h2><p>保留全部参考，按主动作时长、位移和结果停顿区分两版。</p></div><Badge tone="orange">未调用 AI</Badge></div>
      <div className="library-candidate-grid dd-mixes">{candidates.map(candidate => <article className="library-candidate" key={candidate.id}>
        <h3>{candidate.variant}版 · {candidate.sourceIds.length} 张参考</h3>
        <Textarea aria-label={candidate.variant+'版提示词'} readOnly value={candidate.prompt} />
        <div className="button-row">
          <Button variant="primary" onClick={()=>sendToShot(candidate)}>用于第 {pad(desk.p.active+1)} 镜</Button>
          <Button onClick={() => void copyPrompt(candidate.prompt, "候选提示词已复制")}>复制提示词</Button>
          <Link className="button" to="/library/director">查看分镜</Link>
        </div>
      </article>)}</div>
    </section>}
    </>}
    <footer className="ll-foot">
      <details><summary><LibraryBig size={16}/>素材来源{sourceLoading?' · 更新中':sourceErrors.length?' · 部分目录未加载':sourceCached?' · 含本地缓存':''}</summary>
        <p className="library-source-status">{['atlas','motion-prompt','artist','lieflat-lens','video-shotcraft'].map((src,i)=>
          ['Atlas','Motion Prompt','艺术家','Lieflat Lens','video-shotcraft'][i]+' '+libraryItems.filter(x=>x.sourceType===src).length
        ).join('　·　')}</p>
        {sourceErrors.length>0 && <ErrorBox>{sourceErrors.join(' / ')}<Button onClick={()=>void loadSources(true)}>重试</Button></ErrorBox>}
        <p>把授权的图片与视频放进应用的素材目录，然后重启本机服务。收藏与最近使用保存在本机浏览器。导演方案、选卡及用于分镜的参数保存在本机浏览器，未应用的白模调整仅本次有效。</p>
      </details>
      <a href="/library/director">回到导演台</a>
    </footer>
    </main>
    {desk.msg&&<div className="dd-toast" role="status">{desk.msg}</div>}
    <Modal open={Boolean(detail)} onOpenChange={open => { if (!open) closeDetail(); }} title={detail?.name || "素材参考"} description={detail ? `${categories[detail.category].title} · ${detail.sourceCategory}` : undefined} wide>
      {detail && <div className="library-detail-layout">
        <div className="library-detail-preview">{detail.director ? <DirectorCover id={detail.id}/> : detail.sourceType || detail.preview ? <SourcePreview item={detail} onLoaded={onSourceLoaded} detail /> : <PreviewArt key={playKey} pattern={detail.pattern} playing={playing} imageUrl={detail.imageUrl} alt={detail.imageUrl ? `${detail.name} 参考图` : ""} />}{detail.mediaKind === "video" && !detail.preview && detail.sourceType !== "motion-prompt" && <div className="button-row"><Button size="small" onClick={() => setPlaying(value => !value)}>{playing ? <Pause size={14} /> : <Play size={14} />}{playing ? "暂停动态示例" : "播放动态示例"}</Button><Button size="small" onClick={() => { setPlayKey(value => value + 1); setPlaying(true); }}><RotateCcw size={14} />重播</Button></div>}<p className="library-detail-summary">{detail.summary}</p>{detail.sourceUrl ? <a className="library-source-link" href={detail.sourceUrl} target="_blank" rel="noreferrer">打开原始来源<ExternalLink size={12} /></a> : null}</div>
        <div>{detail.status === "candidate" && <Badge tone="orange">本机派生候选 · 待确认</Badge>}{detailLoading && <Busy label="正在读取该条 Atlas 官方详情…" />}{effectIndex.has(detail.id) ? <VideoEffectDetail id={detail.id} /> : detail.director ? <DirectorDetails item={detail} /> : detail.lens ? <LensDetails item={detail} /> : detail.shotcraft ? <ShotcraftDetails item={detail} /> : detail.engineering ? <EngineeringDetails item={detail} /> : detail.official?.motionPrompt ? <MotionPromptOfficialDetails item={detail} /> : detail.official?.atlas ? <AtlasOfficialDetails item={detail} /> : detail.artistEvidence ? <ArtistEvidenceDetails item={detail} /> : !detail.sourceType ? <dl className="library-full-fields">{fieldLabels.map(field => <div key={field.key}><dt>{field.label}</dt><dd>{detail.fields[field.key]}</dd></div>)}<div><dt>原始来源</dt><dd>{detail.source}</dd></div>{detail.officialUse && <div><dt>官方使用建议</dt><dd>{detail.officialUse}</dd></div>}</dl> : null}{detail.category === "styles" && detail.sourceType && <details className="library-derived-fields"><summary>图鉴字段与整理状态</summary><dl className="library-full-fields">{fieldLabels.map(field => <div key={field.key}><dt>{field.label}</dt><dd>{detail.fields[field.key]}</dd></div>)}<div><dt>原始来源</dt><dd>{detail.source}</dd></div></dl></details>}<label className="library-prompt-label" htmlFor="library-prompt">AI 提示词</label><Textarea id="library-prompt" aria-label="AI 提示词" readOnly value={detail.prompt} /><div className="button-row"><Button variant="primary" disabled={!detail.prompt} onClick={() => void copyPrompt(detail.prompt, "提示词已复制", detail.id)}>复制提示词</Button><Button onClick={() => toggleSelection(detail.id)}>{selectedIds.includes(detail.id) ? "移出混搭" : "加入混搭"}</Button><UseInShot d={desk} item={detail}/>{detail.sourceType === "atlas" && !detail.prompt && !detailLoading && <Button onClick={() => void openDetail(detail)}>重试官方详情</Button>}</div>{notice && <p className="library-notice" role="status">{notice}</p>}</div>
      </div>}
      {detail?.whiteModel && !effectIndex.has(detail.id) && motionDraft && <section className="library-white-model"><div className="library-white-model-heading"><h2>动效白模拆解</h2><small>原片仅供参考，应用后更新提示词。</small><Badge>{detail.version ? "已应用 v"+detail.version : "可调整运动参数"}</Badge></div><div className="library-white-model-grid"><div><h3>运动骨架</h3><p>{motionDraft.skeleton}</p><h3>可替换皮肤</h3><p>{motionDraft.skin}</p></div><div className="library-motion-fields"><label>动作时长（秒）<Input type="number" min="0.1" step="0.1" value={motionDraft.duration ?? ""} onChange={event => setMotionDraft({ ...motionDraft, duration: event.target.value ? Number(event.target.value) : null })} /></label><label>延迟（秒）<Input type="number" min="0" step="0.01" value={motionDraft.delay ?? ""} onChange={event => setMotionDraft({ ...motionDraft, delay: event.target.value ? Number(event.target.value) : null })} /></label><label>幅度（px）<Input type="number" min="0" value={motionDraft.distance ?? ""} onChange={event => setMotionDraft({ ...motionDraft, distance: event.target.value ? Number(event.target.value) : null })} /></label><label>方向<Input value={motionDraft.direction} onChange={event => setMotionDraft({ ...motionDraft, direction: event.target.value })} /></label><label>缓动<Input value={motionDraft.easing} onChange={event => setMotionDraft({ ...motionDraft, easing: event.target.value })} /></label></div></div><Button onClick={saveWhiteModel}>应用为本次会话新版本</Button></section>}
    </Modal>
  </div>;
}
