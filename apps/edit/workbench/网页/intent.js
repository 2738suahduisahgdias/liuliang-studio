/* Text-only routing. A selected example supplies context, never a locked mode. */
window.llIntent = function llIntent(text, fileCount = 0, hint = '') {
  const count = Math.max(0, Math.trunc(Number(fileCount) || 0));
  const selected = ['voice', 'travel', 'review', 'script', 'brand'].includes(hint) ? hint : '';
  const fallback = selected || (count > 1 ? 'travel' : count === 1 ? 'voice' : '');
  const raw = String(text ?? '').normalize('NFKC').trim();
  if (!raw) return count && !selected ? 'survey' : fallback;
  // Keep analysis-only requests away from every cut, render and export route.
  if (/(?:别|不(?:用|必|要|需要)?|暂缓|无需)(?:你|给我|帮我|动手|直接|马上|自动|实际|开始|真的|急着|进行|做)*剪(?:辑|片|视频)?(?:了|[。！,.!?，、；; ]|$)|(?:先|只|仅|帮我)?(?:分析|梳理|盘点|看一下|看看|看下).{0,12}(?:素材|原片)|(?:原片|素材).{0,9}(?:适合怎么|怎么剪|怎么做|能做什么|分析)|只(?:给|出|要).{0,4}(?:建议|思路|剪辑方案)/.test(raw))return 'survey';
  // A marked-up script may itself mention editing, ads or a journey.
  if (/^(?:【|\[)(?:出镜|口播|录屏|真实录屏|暂缓|画面|旁白|实拍|镜寻|补画面)[】\]：:]/m.test(raw)) return 'script';
  const s = raw.toLowerCase().replace(/\s+/g, '')
    .replace(/(?:不需要|不要|不用|别|无需)(?:做|剪|进行|给我做)?(?:审片|净剪|口播|广告片?|旅行片|配素材|挑镜头)/g, '');
  const has = pattern => pattern.test(s);
  // The requested operation takes precedence over the subject of the video.
  if (has(/审片|审一下片|审一?遍|初审|质检|验收|返修|改片|检查.{0,10}(?:片|视频|画面|字幕|声音|音轨|卡顿|黑帧|剪点)|(?:对比|比对|比较|核对).{0,10}(?:版|成片|差异|视频|ab|a和b)|(?:两版|新旧|a\/?b).{0,8}(?:对比|区别|差异|不同|改了)|音画不同步|有没有卡顿|找出.{0,6}(?:问题|瑕疵|黑帧)|(?:成片|剪好的|剪完的).{0,12}(?:改|修|看|查|调|换)|(?:只改|修改|改掉|修复|换掉).{0,12}(?:字幕|片尾|片头|音乐|配乐|音效|成片|秒|镜头)/)) return 'review';
  if (has(/从文案|文案成片|手头只有.{0,4}(?:稿|文案)|只有(?:一篇|一段|一份|个)?(?:稿|脚本|文案|台词)|(?:文案|稿子?|脚本|台词|解说词).{0,14}(?:配图|配片|配画面|找画面|找素材|匹配|补录|补拍|拆成|拆镜|生成视频|做成视频)|(?:按|根据|照着).{0,6}(?:文案|稿子|口播稿|台词|解说词)|补录清单|缺.{0,4}(?:素材|录屏|补录)|(?:逐句|每句).{0,6}(?:画面|素材|分镜)/)) return 'script';
  if (has(/净剪|剪口播|剪辑口播|(?:去掉|删掉|删除|剪掉|去除|缩短|清理|去|删).{0,10}(?:停顿|空白|静音|沉默|口误|气口|废话|重复|重说|嗯啊|语气词)|(?:口播|访谈|采访).{0,10}(?:原片|原声|停顿|剪辑|粗剪|精剪)|说错的地方/)) return 'voice';
  if (has(/(?:挑|筛|选|找|保留|串起|串联).{0,9}(?:精彩|高光|好看|素材里|片段|笑声|鸟叫|鸟鸣|海浪声|现场声)|(?:旅行|旅游|旅拍|外拍|出游|航拍|游记|vlog).{0,10}(?:原片|素材|片段|挑选|混剪|串起来)|高光集锦|精彩镜头|自动选镜/)) return 'travel';
  if (has(/品牌(?:广告|大片|短片|宣传|形象|片)|广告(?:大片|短片|片|视频|创意|分镜)|产品(?:宣传|大片|广告|展示片)|宣传片|形象片|商业大片|tvc|(?:做|拍|制作|设计|创作|生成).{0,14}广告|导演分镜|美术设计|原创大片/)) return 'brand';
  if (has(/已有成片|有(?:一条|个)?成片|已经剪好|剪完了|新旧两版|两个版本|修改成片|修改视频|成片修改|帮我看(?:看|下|一下).{0,7}(?:视频|片子|问题)/)) return 'review';
  if (has(/口播稿|文案|解说词|旁白稿|逐字稿|找素材|配画面|补录|配片/)) return 'script';
  if (has(/口播|访谈|采访|对镜头讲|提词器|讲话视频/)) return 'voice';
  if (has(/旅行|旅拍|旅游|外拍|游记|vlog|一堆素材|批量拼接|混剪|集锦/)) return 'travel';
  if (has(/广告|品牌片/)) return 'brand';
  if (!selected && !count && (raw.length >= 36 || /\S[^\n]*\n\s*\S/.test(raw))) return 'script';
  return fallback;
};
