import type { LibraryItem } from "./materialLibraryData";

// TinyCharts（https://april-zhu.com/tinycharts）官方 28 种手绘图解。
// 2026-12-24 登记：官网公开 28 类与每类首张示例的官方预览 clips/stills；
// 免费技能包（tinycharts.tar.gz，sha256 9a5bbf7b…）含 9 类参考与 9 个示例，仅个人非商用；
// 其余 19 类与中文/可编辑模板需 Tinycharts Pro，本机未购买，因此只登记公开预览与用法。
const TARBALL_HASH = "9a5bbf7ba74f2f59a72de58da772f49f8993ca81b8b059b383e6bd64494c5ff7";
const SITE = "https://april-zhu.com/tinycharts";
const LICENSE_NOTE =
  "官方原文：Free for personal and fun use; no resale. Commercial use needs the upgrade, Tinycharts Pro. 不得再分发技能或其生成的工作表。";
const THIRD_PARTY = "技能由 April Zhu 开发；绘图笔、铅笔纸纹与人物来自 statechart-art 和 statechart skill（MIT）。";
const NOT_FOR = "技术系统、加密或金融题材（官方明确不建议）；需要真实数据仿真的场景。";
const FIELDS_COMMON = {
  palette: "纸白 #FBF7EC · 墨色 #2F261E · 砖红 #B23A38 · 暖金 #E5B45A · 桌面 #E3DAC8",
  typography: "手写体 Gaegu 标注与箭头文字；标题用 Young Serif；短标签用 DM Sans 大写",
  texture: "马克笔色块、铅笔描线与纸纹（marker-and-pencil look）",
  lighting: "平面手绘，无真实光源与渐变；等距小景只做轻微明暗区分",
};

type Tier = "free" | "pro";
type ChartRow = {
  slug: string;
  en: string;
  name: string;
  family: string;
  usageGroup: string;
  tier: Tier;
  exampleEn: string;
  exampleZh: string;
  answers: string;
  usage: string;
  visual: string;
  composition: string;
};

const FAMILIES: Record<string, string> = {
  time: "时间",
  space: "空间",
  order: "顺序与分支",
  flow: "流量与数量",
  who: "关系与传递",
  comparison: "比较",
};

const rows: ChartRow[] = [
  {
    slug: "timeline", en: "Timeline", name: "时间轴", family: "time", usageGroup: "时间图表", tier: "free",
    exampleEn: "A coffee, timed", exampleZh: "一杯咖啡，按时间",
    answers: "how long each step takes, to scale",
    usage: "步骤耗时 / 流程节奏 / 操作教程",
    visual: "横向时间轴按真实比例缩放，每个节点用细刻度标出，圆点标出当前步骤；旁边放该步骤的小场景。",
    composition: "时间轴横穿画面中下部，标题左上，节点标签沿线排开，脚注写清数据来源或 illustrative。",
  },
  {
    slug: "parallel-timeline", en: "Parallel timeline", name: "并行时间轴", family: "time", usageGroup: "时间图表", tier: "pro",
    exampleEn: "Dinner at seven", exampleZh: "七点晚餐",
    answers: "jobs that run at once, and meet on time",
    usage: "多条任务并行 / 项目排期 / 做饭分工",
    visual: "多条水平时间条上下并排，同时开始、错峰推进，最终在同一时间点汇合；当前动作高亮。",
    composition: "左侧列任务名，时间从左到右按比例铺开，右侧标出汇合时刻。",
  },
  {
    slug: "clock", en: "Clock", name: "全天时钟", family: "time", usageGroup: "时间图表", tier: "free",
    exampleEn: "A cat’s day", exampleZh: "猫咪的一天",
    answers: "a whole day, round once",
    usage: "一天作息 / 习惯周期 / 日常安排",
    visual: "圆形时钟盘把一天画成一圈，每个时段是一个扇区，小场景贴在钟面外圈，指针或红点标出当前时段。",
    composition: "大钟居中，时段扇区沿圆周排开，标题左上，状态说明放钟下方。",
  },
  {
    slug: "time-lapse", en: "Time-lapse", name: "同地延时", family: "time", usageGroup: "时间图表", tier: "pro",
    exampleEn: "One street", exampleZh: "一条街",
    answers: "one place, changing through the day",
    usage: "同一场景的日夜变化 / 营业时段 / 环境变化",
    visual: "同一地点按时间分格或叠影呈现，天色、灯光与人流随时段变化，当前时段有红色标记。",
    composition: "固定机位的小景按时间顺序排布，标签标出时刻与变化，底部保留时间刻度。",
  },
  {
    slug: "timing-diagram", en: "Timing diagram", name: "时序波形图", family: "time", usageGroup: "时间图表", tier: "pro",
    exampleEn: "One crossing", exampleZh: "一个路口",
    answers: "each signal, second by second",
    usage: "信号时序 / 灯光变化 / 自动化流程",
    visual: "每个信号一条方波或阶梯线，按秒对齐排开，重叠与先后关系一眼可见；当前时刻有竖线。",
    composition: "左侧列信号名，横轴按秒按比例铺开，波形对齐同一时间网格。",
  },
  {
    slug: "bands", en: "Bands", name: "区间带图", family: "time", usageGroup: "时间图表", tier: "pro",
    exampleEn: "A fishing harbour", exampleZh: "渔港",
    answers: "which band a changing level is in",
    usage: "数值区间 / 温度带 / 水位与潮汐",
    visual: "多条水平色带划分区间，变化的曲线穿过色带，当前值用红点或红线标在对应带内。",
    composition: "色带铺满中部，曲线从左到右，右侧或底部标注各带名称与阈值。",
  },
  {
    slug: "exploded-view", en: "Exploded view", name: "分层爆炸图", family: "space", usageGroup: "空间结构", tier: "free",
    exampleEn: "Under your street", exampleZh: "你脚下的街道",
    answers: "what is inside, layer by layer",
    usage: "内部结构 / 地下与剖面 / 组件层次",
    visual: "等距盒体上下分层拉开，每层画出内部材料与部件，引线标注层名，当前层高亮。",
    composition: "层块垂直排开居中，标题左上，各层注释沿左右两侧引出。",
  },
  {
    slug: "annotated-scene", en: "Annotated scene", name: "场景标注图", family: "space", usageGroup: "空间结构", tier: "free",
    exampleEn: "A small farm", exampleZh: "小农场",
    answers: "everything happening in one place",
    usage: "一个地方的多件事 / 工厂与农场全景 / 岗位分工",
    visual: "一幅等距场景画满所有正在发生的事，边注用引线指向每个位置或角色，状态变化用红圈或高亮标出。",
    composition: "场景占画面中心，标题左上，标注沿四周留白引出，底部脚注写来源或 illustrative。",
  },
  {
    slug: "zoom", en: "Zoom", name: "缩放定位图", family: "space", usageGroup: "空间结构", tier: "pro",
    exampleEn: "One address", exampleZh: "一个地址",
    answers: "where it is, from the big picture down",
    usage: "从大到小定位 / 城市到门牌 / 系统到模块",
    visual: "由大到小的嵌套框逐级放大，红色框标出下一层的位置，最后落到具体的一点。",
    composition: "逐级缩放的取景框由外到内排开，标注写明每一级与最终位置。",
  },
  {
    slug: "route-map", en: "Route map", name: "路线图", family: "space", usageGroup: "空间结构", tier: "pro",
    exampleEn: "A cat’s afternoon", exampleZh: "猫咪的下午",
    answers: "where it went, stop by stop",
    usage: "行程轨迹 / 配送路线 / 巡检路径",
    visual: "一条弯曲路线串起若干落脚点，每个点有小场景或标记，当前所在站点高亮。",
    composition: "路线占满画面、站点标注按顺序排开，起点终点与方向箭头清楚。",
  },
  {
    slug: "bubble-diagram", en: "Bubble diagram", name: "气泡关系图", family: "space", usageGroup: "空间结构", tier: "pro",
    exampleEn: "One flat", exampleZh: "一间公寓",
    answers: "which spaces connect, and how big",
    usage: "房间与空间关系 / 面积对比 / 模块连接",
    visual: "大小不一的圆形气泡代表空间与面积，连线表示相连，当前所在空间用红色描边。",
    composition: "气泡按真实大小比例排布，连线清晰，名称直接写在气泡内。",
  },
  {
    slug: "flowchart", en: "Flowchart", name: "流程图", family: "order", usageGroup: "流程讲解", tier: "free",
    exampleEn: "One cup", exampleZh: "一杯咖啡",
    answers: "every step, and where it splits",
    usage: "步骤拆解 / 分支判断 / 科普流程",
    visual: "状态盒沿中轴自上而下用红色箭头连接，分支在两侧并排并在守卫处汇合；周围用等距小景画出每一步正在发生的事。",
    composition: "状态链居中，步骤小景环绕两侧，当前状态盒点亮。",
  },
  {
    slug: "decision-tree", en: "Decision tree", name: "决策树", family: "order", usageGroup: "流程讲解", tier: "pro",
    exampleEn: "Order a coffee", exampleZh: "点一杯咖啡",
    answers: "every answer, and every outcome in view",
    usage: "选择与后果 / 方案分支 / 新手引导",
    visual: "决策问题从根节点向下展开，每条分支写清答案，所有结局都摆在画面里，当前路径高亮。",
    composition: "树形结构居中展开，分支标签贴在连线上，结局用文字或小图标标出。",
  },
  {
    slug: "comic-strip", en: "Comic strip", name: "连环分镜格", family: "order", usageGroup: "流程讲解", tier: "free",
    exampleEn: "One letter", exampleZh: "一封信",
    answers: "a story, one panel at a time",
    usage: "故事叙述 / 用户旅程 / 事件回放",
    visual: "多个手绘分镜格按阅读顺序排列，每格一个场景，当前格用红框或高亮标出。",
    composition: "分镜格按行排列，格子间留白，旁边写简短旁白与事件按钮。",
  },
  {
    slug: "cycle", en: "Cycle", name: "循环图", family: "order", usageGroup: "流程讲解", tier: "pro",
    exampleEn: "One glass bottle", exampleZh: "一个玻璃瓶",
    answers: "a loop, and the one way off it",
    usage: "循环往复 / 回收与再利用 / 状态闭环",
    visual: "步骤围成一个圆环循环往复，唯一的出口用另一条路径画出并标清离开条件。",
    composition: "环形流程居中，出口分支在边缘离开，当前节点高亮。",
  },
  {
    slug: "flow-machine", en: "Flow machine", name: "流程机器图", family: "order", usageGroup: "流程讲解", tier: "free",
    exampleEn: "A baggage hall", exampleZh: "行李大厅",
    answers: "a process built as a machine",
    usage: "流程即机器 / 流水线 / 排队与处理",
    visual: "把流程画成一台真正的机器：入口、传送带、处理站与回路都看得到，当前所在站高亮。",
    composition: "机器横贯画面，站台按流程排列，标签贴在机器旁。",
  },
  {
    slug: "kanban", en: "Kanban", name: "看板图", family: "order", usageGroup: "流程讲解", tier: "pro",
    exampleEn: "Laundry day", exampleZh: "洗衣日",
    answers: "where each item is, and what is held up",
    usage: "任务状态 / 排队看板 / 项目进度",
    visual: "多列看板划分阶段，每张卡片写明事项，卡片按状态移动，被卡住的一列有明确标注。",
    composition: "看板列从左到右，卡片整齐排布，标题与状态计数在顶部。",
  },
  {
    slug: "game-board", en: "Game board", name: "棋盘概率图", family: "order", usageGroup: "流程讲解", tier: "free",
    exampleEn: "A slow Saturday", exampleZh: "慢悠悠的周六",
    answers: "what chance decides what comes next",
    usage: "随机事件 / 概率路径 / 游戏规则",
    visual: "棋盘格按路径排布，骰子或箭头表示由运气决定的分支，落点状态用红色标记。",
    composition: "棋盘占据中心，格内写事件，标题左上，规则与概率说明放在边缘。",
  },
  {
    slug: "sankey", en: "Sankey", name: "桑基图", family: "flow", usageGroup: "数据流向", tier: "pro",
    exampleEn: "Where the rain goes", exampleZh: "雨水去哪儿",
    answers: "where it all goes, and how much",
    usage: "流量去向 / 预算分配 / 资源流水",
    visual: "不同宽度的流线从源头分流到去向，宽度严格对应数量，关键分流节点高亮。",
    composition: "流线从左向右，节点大体对齐，流量旁标注数值或比例。",
  },
  {
    slug: "funnel", en: "Funnel", name: "漏斗图", family: "flow", usageGroup: "数据流向", tier: "pro",
    exampleEn: "Seeds to harvest", exampleZh: "从种子到收获",
    answers: "how many make it through each stage",
    usage: "转化流失 / 筛选过程 / 阶段通过量",
    visual: "漏斗自上而下逐级收窄，每一层写清数量或比例，当前阶段高亮。",
    composition: "漏斗居中，阶段标签在右侧，标题与总数放在顶部。",
  },
  {
    slug: "stock-and-flow", en: "Stock and flow", name: "存量流量图", family: "flow", usageGroup: "数据流向", tier: "pro",
    exampleEn: "A rain barrel", exampleZh: "雨水桶",
    answers: "what fills it, and what drains it",
    usage: "积累与消耗 / 库存与进出 / 资源平衡",
    visual: "一个容器代表存量，进水与出水管道分别用箭头表示流量，水位随事件变化。",
    composition: "容器居中，进水管在左、出水管在右，存量数值写在容器内。",
  },
  {
    slug: "sequence", en: "Sequence", name: "时序交互图", family: "who", usageGroup: "关系传递", tier: "pro",
    exampleEn: "Number 42, please", exampleZh: "42 号，请",
    answers: "who says what to whom, in order",
    usage: "多方沟通 / 请求与响应 / 系统协作",
    visual: "多位参与者的竖向泳道并排，横向箭头按时间顺序表示消息传递，当前一步高亮。",
    composition: "泳道从上到下延伸，消息箭头横跨其中，标签写清消息内容。",
  },
  {
    slug: "network", en: "Network", name: "网络传播图", family: "who", usageGroup: "关系传递", tier: "pro",
    exampleEn: "News in a village", exampleZh: "村里的消息",
    answers: "who reaches whom",
    usage: "传播路径 / 人际网络 / 信息扩散",
    visual: "节点用人物或小场景表示，连线表示谁传给谁，已收到消息的节点高亮。",
    composition: "网络节点分布画面，连线避免交叉，来源节点与当前扩散位置清楚标出。",
  },
  {
    slug: "fishbone", en: "Fishbone", name: "鱼骨因果图", family: "who", usageGroup: "关系传递", tier: "pro",
    exampleEn: "Why the cake sank", exampleZh: "蛋糕怎么塌了",
    answers: "which causes are ruled in or out",
    usage: "原因分析 / 排除假设 / 复盘归因",
    visual: "鱼骨主轴指向结果，鱼刺上列出可能原因，已证实的原因高亮、被排除的划掉。",
    composition: "主轴横向，结果在鱼头，原因按类别挂在上下鱼刺。",
  },
  {
    slug: "escalation", en: "Escalation", name: "逐级升级图", family: "who", usageGroup: "关系传递", tier: "pro",
    exampleEn: "A hotel complaint", exampleZh: "酒店投诉",
    answers: "who takes it next, if no one answers",
    usage: "升级路径 / 投诉处理 / 值班交接",
    visual: "台阶式路径逐级上升，每一级写清接手的人和条件，当前所在层级高亮。",
    composition: "阶梯从左下向右上，层级标注在台阶旁，触发条件写在连接处。",
  },
  {
    slug: "catalogue", en: "Catalogue", name: "多态图鉴", family: "comparison", usageGroup: "对比决策", tier: "free",
    exampleEn: "Nine house plants", exampleZh: "九盆绿植",
    answers: "one set of states, many at once",
    usage: "同时看多个对象 / 状态对照 / 图鉴",
    visual: "同一套状态画成一排排小对象（植物、角色或物品），每个对象各自处于不同状态，当前选中的高亮。",
    composition: "对象整齐排成网格或队列，标题左上，状态图例放在边缘。",
  },
  {
    slug: "break-even", en: "Break-even", name: "盈亏平衡图", family: "comparison", usageGroup: "对比决策", tier: "pro",
    exampleEn: "Bus pass or singles?", exampleZh: "公交通票还是单次票",
    answers: "the point where one option wins",
    usage: "两个方案对比 / 成本平衡点 / 选择决策",
    visual: "两条成本线随数量上升并交叉，交点标出平衡点，交线两侧写明哪个方案更划算。",
    composition: "坐标图居中，两条线清晰区分，平衡点用红点标出并写数值。",
  },
  {
    slug: "quadrant", en: "Quadrant", name: "象限图", family: "comparison", usageGroup: "对比决策", tier: "pro",
    exampleEn: "Grading apples", exampleZh: "苹果分选",
    answers: "where each one falls on two measures",
    usage: "双维度评估 / 优先级排布 / 分类分级",
    visual: "横纵两条轴把画面分成四个象限，每个对象作为圆点落在其中，轴名与象限含义写在边缘。",
    composition: "十字坐标居中，对象点分布四象限，轴标签与象限说明清楚。",
  },
];

const familyLabel = (key: string) => FAMILIES[key] || key;

const previewFolder = (slug: string) => `/library/engineering/tinycharts/${slug}/`;

function chartItem(row: ChartRow): LibraryItem {
  const free = row.tier === "free";
  const id = `eng-tinycharts-${row.slug}`;
  return {
    id,
    category: "engineering",
    name: `${row.name} · ${row.en}`,
    summary: `TinyCharts · ${row.name}：${row.answers}。官方示例《${row.exampleZh}》（${row.exampleEn}）${free ? "· 免费版 9 类" : "· Pro 28 类（仅公开预览）"}。`,
    fields: {
      styleCategory: `手绘信息图 → ${familyLabel(row.family)}图表`,
      visualFeatures: row.visual,
      ...FIELDS_COMMON,
      composition: row.composition,
      usage: row.usage,
    },
    prompt: [
      `使用 TinyCharts 的「${row.name}」类型，把我要解释的内容画成一张 1400×1400 手绘工作表：${row.answers}。`,
      "先写出真实的状态、事件与守卫条件，再把每个状态画成看得见的对象；当前状态用红色圈点亮。",
      "按钮最多 4 个，按事件命名；不允许的按键说明原因；页脚写清来源，查不到的依据标 illustrative。",
      `参考官方示例《${row.exampleZh}》（${row.exampleEn}）。`,
    ].join("\n"),
    source: `TinyCharts · April Zhu · ${row.en} · ${free ? "免费版 9 类 · 个人非商用" : "Pro 28 类 · 未购买，仅公开预览"} · 登记于 2026-12-24`,
    sourceUrl: SITE,
    sourceCategory: "手绘图表模板",
    sourcePack: free ? "Tinycharts · 免费版 9 类" : "Tinycharts · Pro 28 类（未授权）",
    sourceSubcategory: familyLabel(row.family),
    usageGroup: row.usageGroup,
    preview: {
      posterUrl: previewFolder(row.slug) + "poster.webp",
      previewUrl: previewFolder(row.slug) + "preview.mp4",
    },
    mediaKind: "video",
    pattern: "paper",
    engineering: {
      templateType: "手绘图表模板（Agent Skill 生成）",
      purpose: `${row.name}：${row.usage}`,
      notFor: NOT_FOR,
      inputs: ["一句要解释的过程或地点", "状态、事件与守卫条件", "可查证的事实来源"],
      params: ["标题与副标题", "状态与事件文本", "手绘配色与笔触", "按钮事件（最多 4 个）"],
      outputs: ["HTML（可交互工作表）", "按钮事件与状态线", "可选 Rules / Flow chart 逻辑面板"],
      runtime: "Python 3（assets/build.py 打包）；生成的 HTML 在桌面或手机浏览器打开；可选 npm pele 绘制 Flow chart 面板",
      version: free ? "TinyCharts 免费版 9 类（2026-11-26 打包）" : "TinyCharts Pro 28 类（本机未购买，仅登记公开预览）",
      sourceHash: free ? TARBALL_HASH : undefined,
      license: "Tinycharts 免费版许可 · 仅个人非商用；商业使用与 Pro 模板需购买 Pro",
      licenseNote: LICENSE_NOTE,
      commercial: "personal-only",
      packageNote: THIRD_PARTY,
      boundary: free
        ? "官方内容：免费 9 类手绘图表与生成器；预览为官网公开示例。本机不随素材库分发技能源文件，映序仅登记类型、用法与来源。"
        : "官方内容：Pro 28 类中的公开示例。本机未购买 Pro，未取到可编辑模板；此处只登记公开预览与用法，不得标为可直接使用的模板。",
      zone: "手绘图表",
    },
    status: "confirmed",
  };
}

const skillItem: LibraryItem = {
  id: "eng-tinycharts",
  category: "engineering",
  name: "Tinycharts · 手绘状态流程图技能",
  summary: "28 种手绘图解（免费版 9 类）：把过程或地点画成 1400×1400 手绘工作表，背后是真实状态图；按钮触发事件，非法操作会被一句话拒绝。",
  fields: {
    styleCategory: "工程模板 → Agent Skill（绘图技能）",
    visualFeatures: "马克笔色块、铅笔描线与状态图标签；每个状态是画面上看得见的对象，当前状态用红色圈点亮。",
    ...FIELDS_COMMON,
    composition: "1400×1400 方形工作表：标题左上、边注引线、底部脚注；图下方是按钮与状态说明行。",
    usage: "科普图解 / 流程讲解 / 空间结构 / 状态流程",
  },
  prompt: [
    "使用 Tinycharts 技能：把我要解释的过程或地点写成状态、事件与守卫条件，选一种图表类型，画出 1400×1400 手绘工作表并生成可交互 HTML。",
    "免费版支持 9 类：Flowchart、Flow machine、Comic strip、Timeline、Clock、Exploded view、Annotated scene、Game board、Catalogue。",
    "所有按钮按状态图事件触发；不允许的按键要给出原因。",
  ].join("\n"),
  source: `Tinycharts · April Zhu · 免费技能包 tinycharts.tar.gz（sha256 ${TARBALL_HASH.slice(0, 12)}…）· 登记于 2026-12-24`,
  sourceUrl: SITE,
  sourceCategory: "Agent Skill（绘图技能）",
  sourcePack: "Tinycharts · 免费版 9 类",
  usageGroup: "手绘科普图解",
  preview: {
    posterUrl: previewFolder("annotated-scene") + "poster.webp",
    previewUrl: previewFolder("annotated-scene") + "preview.mp4",
  },
  mediaKind: "video",
  pattern: "paper",
  engineering: {
    templateType: "Agent Skill（绘图技能）",
    purpose: "28 种手绘图解（免费版 9 类）：把过程、地点或状态变化画成可点击的手绘工作表",
    notFor: NOT_FOR,
    inputs: ["一句要解释的过程或地点", "状态、事件与守卫条件", "可查证的事实来源"],
    params: ["图表类型（9 类 / Pro 28 类）", "标题与副标题", "状态与事件文本", "手绘配色与笔触", "按钮事件（最多 4 个）"],
    outputs: ["HTML（可交互工作表）", "按钮事件与状态线", "可选 Rules / Flow chart 逻辑面板"],
    runtime: "Python 3（assets/build.py 打包）；生成的 HTML 在桌面或手机浏览器打开；可选 npm pele 绘制 Flow chart 面板",
    version: "TinyCharts 免费版 9 类（2026-11-26 打包）",
    sourceHash: TARBALL_HASH,
    license: "Tinycharts 免费版许可 · 仅个人非商用；商业使用与 Pro 模板需购买 Pro",
    licenseNote: LICENSE_NOTE,
    commercial: "personal-only",
    packageNote: THIRD_PARTY,
    boundary: "官方内容：免费 9 类手绘图表与生成器。本机不随素材库分发技能源文件；映序仅登记类型、用法、公开预览与来源。",
    zone: "手绘图表",
  },
  status: "confirmed",
};

export const tinychartsEngineeringItems: LibraryItem[] = [skillItem, ...rows.map(chartItem)];

export const tinychartsStyleItems: LibraryItem[] = [
  {
    id: "derived-style-tinycharts-handdrawn-statechart",
    sourceType: "tinycharts",
    category: "styles",
    name: "手绘状态流程图 · Hand-drawn Statechart",
    summary: "TinyCharts · 1400×1400 手绘工作表：马克笔色块与铅笔描线，把过程画成可点击的状态图，当前状态用红色圈点亮。源自 April Zhu 的 TinyCharts 28 种图表，免费版 9 类个人非商用。",
    fields: {
      styleCategory: "手绘信息图 → 状态流程图",
      visualFeatures: "马克笔色块、铅笔描线与纸纹；等距小景环绕状态链；每个状态是画面上看得见的对象，当前状态用红色圈点亮；边注用引线连接。",
      palette: FIELDS_COMMON.palette,
      typography: FIELDS_COMMON.typography,
      texture: FIELDS_COMMON.texture,
      lighting: FIELDS_COMMON.lighting,
      composition: "1400×1400 方形工作表：标题左上、边注与引线沿留白排开、底部脚注写来源；状态链居中，小景环绕。",
      usage: "科普图解 / 流程讲解 / 空间结构 / 状态流程 / 知识讲解插画",
    },
    prompt:
      "手绘信息图风格：米白纸底，铅笔描线搭配柔和马克笔色块；等距小场景与人物围绕中心流程排布；状态与步骤用大写短标签，箭头与事件说明用手写字体；当前状态用砖红色圈或红点强调；构图留白充足，标题左上、脚注底部，无渐变与发光。",
    source: "TinyCharts · April Zhu · 28 种手绘图解 · 免费版 9 类 / Pro 28 类 · 登记于 2026-12-24",
    sourceUrl: SITE,
    sourceCategory: "手绘信息图",
    sourceSubcategory: "状态流程图",
    imageUrl: "/library/derived/styles/tinycharts-statechart/poster.webp",
    mediaKind: "image",
    pattern: "paper",
    version: 1,
    status: "confirmed",
  },
];
