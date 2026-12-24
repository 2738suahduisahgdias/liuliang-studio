// 选片示例与方法来源分开，保持历史分镜保存的 craft ID 不变。
type Study={key:string;name:string;en:string;film:string;original:string;observe:string;url?:string;aliases?:string}
export const studies:Record<string,Study>={
  reveal:{key:'hitchcock',name:'希区柯克',en:'Alfred Hitchcock',aliases:'阿尔弗雷德·希区柯克 希区考克',film:'破坏',original:'Sabotage',observe:'留意餐桌上的手、刀和视线。每次切回餐刀，观众对接下来会发生什么又多了一层预感。'},
  rhythm:{key:'wong',name:'王家卫',en:'Wong Kar-wai',aliases:'王家衛 Wong Kar Wai 沃尔特·默奇',film:'花样年华',original:'In the Mood for Love',observe:'同一段音乐、楼梯和相近的机位反复出现。比较两人每次擦肩时的停顿，哪一次让你意识到关系变了？',url:'https://www.bfi.org.uk/sight-and-sound/interviews/wong-kar-wai-mood-love-25'},
  pov:{key:'kurosawa',name:'黑泽明',en:'Akira Kurosawa',aliases:'黒澤明 黑澤明',film:'罗生门',original:'Rashomon',observe:'同一件事经过四个人的讲述，事实的轮廓不断改变。试着列出每一次讲述新增和隐去的信息。',url:'https://www.criterion.com/films/307'},
  montage:{key:'eisenstein',name:'爱森斯坦',en:'Sergei Eisenstein',aliases:'谢尔盖·爱森斯坦 艾森斯坦',film:'罢工',original:'Strike',observe:'工人遭到镇压的画面和屠宰场交替出现。单独看两组画面，再看它们并置后产生的含义。'},
  staging:{key:'welles',name:'奥逊·威尔斯',en:'Orson Welles',aliases:'奥森·威尔斯 奥逊威尔斯',film:'公民凯恩',original:'Citizen Kane',observe:'大人在屋内讨论孩子的去向，窗外的孩子仍然清楚可见。前后景让两个动作在同一个镜头里发生关系。'},
  light:{key:'kubrick',name:'库布里克',en:'Stanley Kubrick',aliases:'斯坦利·库布里克 约翰·阿尔科特 John Alcott',film:'巴里·林登',original:'Barry Lyndon',observe:'跟着摄影师约翰·阿尔科特的烛光场景，看蜡烛位置、面部亮侧、背景亮度如何互相解释。',url:'https://theasc.com/article/flashback-barry-lyndon/'},
  axis:{key:'ozu',name:'小津安二郎',en:'Yasujirō Ozu',aliases:'Yasujiro Ozu',film:'东京物语',original:'Tokyo Story',observe:'观察对谈中接近直视镜头的视线。这是轴线处理的变体，试着找出维持两人空间关系的其他线索。'},
  move:{key:'nolan',name:'诺兰',en:'Christopher Nolan',aliases:'克里斯托弗·诺兰',film:'黑暗骑士',original:'The Dark Knight',observe:'观察交锋中绕人物移动的摄影机。比较起幅和落幅的背景变化，判断运镜在哪一刻加强了不安。'},
  blocking:{key:'spielberg',name:'斯皮尔伯格',en:'Steven Spielberg',aliases:'史蒂文·斯皮尔伯格 斯匹尔伯格',film:'大白鲨',original:'Jaws',observe:'留意多人同框时谁站在前面，谁被挡住。人物前后移动就能改变注意力的落点。',url:'https://www.studiobinder.com/camera-shots/composition/depth-in-film/'},
  sound:{key:'lang',name:'弗里茨·朗',en:'Fritz Lang',aliases:'弗里茨朗 M就是凶手',film:'M 就是凶手',original:'M',observe:'先听到口哨，再寻找人在哪里。熟悉这段旋律后，声源即使不入画也能让人预感危险。',url:'https://www.criterion.com/films/558-m'},
  objective:{key:'chaplin',name:'卓别林',en:'Charlie Chaplin',aliases:'查理·卓别林 Charles Chaplin',film:'摩登时代',original:'Modern Times',observe:'流水线上的工人只想跟上机器。留意重复动作越来越快时，一个小小的停顿怎样造成新的麻烦。',url:'https://www.charliechaplin.com/en/articles/6-Filming-Modern-Times'},
  framing:{key:'dreyer',name:'德莱叶',en:'Carl Theodor Dreyer',aliases:'卡尔·西奥多·德莱叶',film:'圣女贞德蒙难记',original:'The Passion of Joan of Arc',observe:'在连续的面部特写中，背景信息减少，视线和表情的微小变化承担了更多叙事。'},
  setup:{key:'zemeckis',name:'泽米吉斯',en:'Robert Zemeckis',aliases:'罗伯特·泽米吉斯',film:'回到未来',original:'Back to the Future',observe:'钟楼募捐传单最早只是随手收下的纸。直到需要雷击的准确时刻，早先的细节才派上用场。',url:'https://www.scripy.io/blog/setup-and-payoff'},
  bridge:{key:'scorsese',name:'马丁·斯科塞斯',en:'Martin Scorsese',aliases:'马丁斯科塞斯 斯科西斯',film:'华尔街之狼',original:'The Wolf of Wall Street',observe:'留意下一场的哼唱从哪一帧开始。画面还在上一场，耳朵已经先进入了下一个空间。'},
  acting:{key:'badham',name:'约翰·班德汉姆',en:'John Badham',aliases:'约翰·巴德姆 约翰班德汉姆 周六夜狂热',film:'周末夜狂热',original:'Saturday Night Fever',observe:'这部影片列作代表作。方法来自导演的教学文章。给演员一个能对搭档做的动作，例如“试探”或“安抚”，再观察对方怎么回应。'},
  match:{key:'hitchcock',name:'希区柯克',en:'Alfred Hitchcock',aliases:'阿尔弗雷德·希区柯克 希区考克',film:'迷魂记',original:'Vertigo',observe:'沿着同一个动作观察机位切换。留意动作在前一镜停在哪里、后一镜从哪里接上，以及视线如何引向下一处。',url:'https://web.ics.purdue.edu/~fwinkler/AD30400_S20/AD30400_montage_continuity_S20.pdf#page=1'}
}
export const caseOrder=Object.keys(studies)
export function caseWords(id:string){
  const c=studies[id]
  return c?[c.name,c.name.replaceAll('·',''),c.en,c.aliases,c.film,'《'+c.film+'》',c.original].join(' '):''
}
