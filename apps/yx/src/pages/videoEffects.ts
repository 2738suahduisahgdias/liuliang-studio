import type { LibraryItem } from "./materialLibraryData";
import {videoEffects as catalog} from "./localCards";

const effectsRoot = "/assets/yingxu-travel-fx";
export const effectGroups = ["胶片目录", "转场衔接", "原理讲解", "多图排版", "手写标注", "三维场景", "旅行实验"].map(value => ({
  value, label: `${value} · ${catalog.filter(row => row.group === value).length}`
}));

const uid = (code: string) => "travel-film-" + code;
export const clock = (n: number) => [Math.floor(n / 1800), Math.floor(n / 30) % 60, n % 30].map(v => String(v).padStart(2, "0")).join(":");
export const duration = (row: typeof catalog[number]) => ((row.endFrame - row.startFrame) / 30).toFixed(2);
export const label = (row: typeof catalog[number]) => row.group === "旅行实验" ? "旅行胶片实拍" : "本机导入";
export const effectIndex = new Map(catalog.map(row => [uid(row.code), row]));

export function matchesLibrarySource(item: LibraryItem, group: string) {
  if (!group) return true;
  if (group === "video-effects") return effectIndex.has(item.id);
  if (group === "derived") return !item.sourceType && item.sourceCategory === "自定义原创";
  return item.sourceType === group;
}

export const videoEffectItems: LibraryItem[] = catalog.map(row => {
  const { code, name, group, observation, steps, usage } = row;
  const source = label(row);
  const original = group === "旅行实验";
  return {
    id: uid(code), name, category: "styles", mediaKind: "video", pattern: "paper",
    source: `${original ? "旅行实拍" : "原片参考"} · ${clock(row.startFrame)}`,
    sourceCategory: "视频特效", sourcePack: source, sourceSubcategory: group, usageGroup: group,
    summary: observation,
    preview: { posterUrl: `${effectsRoot}/${code}.jpg`, previewUrl: `${effectsRoot}/${code}.mp4` },
    fields: {
      styleCategory: group, visualFeatures: observation, usage, composition: steps[0],
      palette: "沿用实拍主色", typography: "保留原有文字与字幕位置",
      texture: group === "胶片目录" ? "深色胶片和暖白纸面" : "按原素材匹配",
      lighting: "延续原场景明暗关系",
    },
    prompt: [`用我的素材制作「${name}」，参考时长 ${duration(row)} 秒。`, ...steps.map((step, j) => `${j+1}. ${step}`), "只借用动作和节奏，保留我的画面内容和原稿。"].join("\n"),
    whiteModel: {skeleton: steps.join(" → "), duration: Number(duration(row)), delay: 0, distance: null, direction: "随构图调整", easing: "跟随动作节奏", skin: usage}
  };
});

