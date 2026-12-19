export type Category = "director" | "styles" | "motion" | "camera-light" | "identity" | "engineering";
export type PreviewPattern = "editorial" | "hud" | "paper" | "overshoot" | "mask" | "parallax" | "dolly" | "rim" | "rack" | "palette" | "typography" | "ip";

export type CardFields = {
  styleCategory: string;
  visualFeatures: string;
  palette: string;
  typography: string;
  texture: string;
  lighting: string;
  composition: string;
  usage: string;
};

export type WhiteModel = {
  skeleton: string;
  duration: number | null;
  delay: number | null;
  distance: number | null;
  easing: string;
  direction: string;
  skin: string;
};

export type LocalizedText = Record<string, string>;
export type LocalizedList = Record<string, string[]>;

export type MotionPromptOfficial = {
  id: string;
  slug: string;
  names: LocalizedText;
  meaning: LocalizedText;
  ask: LocalizedText;
  summary: LocalizedText;
  spec: LocalizedList;
  use: LocalizedText;
  tags: string[];
  width: number;
  height: number;
  cycle: number;
};

export type AtlasSection = { label?: string; text?: string };
export type AtlasSource = { label: string; url: string };
export type AtlasGalleryItem = { src: string; page?: string; title?: string; artist?: string; license?: string; note?: string };
export type AtlasOfficial = {
  body: AtlasSection[];
  context: string[];
  distinction?: string;
  aftermath?: string;
  dating?: string;
  caption?: string;
  sourceUrl?: string;
  question?: string;
  answer?: string;
  funFact?: string;
  credit?: string;
  font?: string;
  fontCategory?: string;
  fontWeight?: string;
  highlights: string[];
  margin: { term: string; note: string }[];
  sources: AtlasSource[];
  gallery: AtlasGalleryItem[];
  prompt: string;
};

export type MotionPreviewAsset = { posterUrl: string; previewUrl?: string; hash?: string };

export type ArtistEvidenceRecord = {
  id: string;
  imageUrl: string;
  title?: string;
  work_date?: string;
  source_page?: string;
  source_level?: string;
  note?: string;
  status?: string;
  series?: string;
  duplicate_of?: string;
};

export type ArtistObservation = {
  dimension: string;
  claim: string;
  boundary?: string;
  animation?: string;
  evidence: string[];
};

export type ArtistEvidence = {
  version: string;
  scope: string;
  archiveName: string;
  gaps: string;
  records: ArtistEvidenceRecord[];
  observations: ArtistObservation[];
  crops: ArtistEvidenceRecord[];
  profile?: {
    scope?: string;
    prompt?: string;
    rules?: { area: string; title: string; instruction: string; evidence: string[] }[];
  };
};

export type EngineeringFields = {
  templateType: string;
  purpose: string;
  notFor?: string;
  inputs: string[];
  params: string[];
  outputs: string[];
  runtime: string;
  version: string;
  sourceHash?: string;
  license: string;
  licenseNote?: string;
  commercial: "commercial-ok" | "personal-only" | "check-required";
  packageNote?: string;
  boundary: string;
  zone?: string;
};

export type DirectorFields = {
  principleType: "principle" | "anti-example" | "checklist";
  objective: string;
  do: string[];
  avoid: string[];
  check: string[];
};

export type ShotcraftFields = {
  cardName: string;
  cardNameZh: string;
  styleKey: string;
  styleName: string;
  styleLabel: string;
  styleCount: number;
  category: string;
  categoryZh: string;
  duration: string;
  energy: string;
  intention: string;
  use: string;
  license: string;
  licenseUrl: string;
  sourcePath: string;
};

export type LensFields = {
  englishName: string;
  chapter: string;
  implementation: "production" | "custom" | "principle" | "anti-example";
  license: string;
  licenseUrl: string;
  sourceNote: string;
};

export type LibraryItem = {
  id: string;
  category: Category;
  name: string;
  summary: string;
  fields: CardFields;
  prompt: string;
  source: string;
  sourceUrl?: string;
  sourceCategory: string;
  sourcePack?: string;
  sourceSubcategory?: string;
  sourceType?: "atlas" | "motion-prompt" | "artist" | "lieflat-lens" | "engineering" | "video-shotcraft";
  remoteId?: string;
  officialUse?: string;
  usageGroup?: string;
  usageGroups?: string[];
  artistName?: string;
  artistStyle?: string;
  artistEvidence?: ArtistEvidence;
  official?: { motionPrompt?: MotionPromptOfficial; atlas?: AtlasOfficial };
  preview?: MotionPreviewAsset;
  specUrl?: string;
  atlasKind?: "historical" | "digital";
  decade?: string;
  chapter?: string;
  imageUrl?: string;
  mediaKind: "image" | "video";
  pattern: PreviewPattern;
  whiteModel?: WhiteModel;
  engineering?: EngineeringFields;
  director?: DirectorFields;
  lens?: LensFields;
  shotcraft?: ShotcraftFields;
  version?: number;
  status?: "candidate" | "confirmed";
};

export type LocalCandidate = {
  id: string;
  name: string;
  prompt: string;
  sourceIds: string[];
  variant: string;
  status: "candidate" | "confirmed";
};

export const categories: Record<Category, { title: string; description: string; source?: string; sourceUrl?: string }> = {
  director: {
    title: "导演",
    description: "先决定表达什么，再决定怎么拍：核心亮点、主体构图、界面特写、纵深光影、节奏转场与成片验收。",
    source: "查看制作指南",
    sourceUrl: "https://github.com/larashero3-dotcom/lieflat-code-video",
  },
  styles: {
    title: "视觉风格",
    description: "把配色、字体、排版、材质、光影和构图整理成可直接看图选择的视觉图鉴。",
    source: "Atlas 找风格",
    sourceUrl: "https://atlas.letz.ai/",
  },
  motion: {
    title: "动效白模",
    description: "把运动骨架、运动参数和可替换皮肤分开保存，让同一个动作复用不同风格。",
    source: "Motion Prompt 找动作",
    sourceUrl: "https://showheyohtaki.github.io/motion-prompt/",
  },
  "camera-light": {
    title: "运镜光影",
    description: "把运镜、焦点、光位和氛围整理成可播放、可检索的专业参考。",
    source: "Motion Prompt 查术语",
    sourceUrl: "https://showheyohtaki.github.io/motion-prompt/",
  },
  identity: {
    title: "个人指纹",
    description: "保存配色、IP、字体、版式和禁用项；已建立刘老师猫角色卡，也可从自己的素材和自制视频手动补充规则。",
  },
  engineering: {
    title: "工程模板",
    description: "可执行的视频工程与生成器：.motion 模板包和 Agent Skill，带真实预览、许可与运行依赖；许可分层决定是否可用。",
    source: "MotionGit 模板中心",
    sourceUrl: "https://motiongit.com/templates",
  },
};

export function buildLocalCandidates(selected: LibraryItem[]): LocalCandidate[] {
  const candidates: LocalCandidate[] = [];
  for (let left = 0; left < selected.length; left += 1) {
    for (let right = left + 1; right < selected.length; right += 1) {
      for (const variant of ["克制", "强化"]) {
        const a = selected[left];
        const b = selected[right];
        candidates.push({
          id: `${a.id}-${b.id}-${variant}`,
          name: `${a.name} × ${b.name} · ${variant}`,
          prompt: `本地候选（未调用 AI）：将「${a.name}」与「${b.name}」组合为${variant}版本。\n视觉：${a.fields.visualFeatures}；${b.fields.visualFeatures}。\n配色与字体：${a.fields.palette}；${a.fields.typography}。\n动作：${a.whiteModel?.skeleton || "保持原画面"}；${b.whiteModel?.skeleton || "保持原画面"}。\n个人指纹：当前未提供，正式生成时再叠加。`,
          sourceIds: [a.id, b.id],
          variant,
          status: "candidate",
        });
      }
    }
  }
  return candidates;
}
