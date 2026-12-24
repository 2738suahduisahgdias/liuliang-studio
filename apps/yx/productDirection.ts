export const fields=['具体产品','形态','材质','功能','主卖点'] as const
export const examples=[
 ['直板手机','薄直板、后置镜组','玻璃背板、金属中框','长焦摄影','远处细节'],
 ['入耳式耳机','左右分体、耳塞与声孔','磨砂外壳、硅胶','主动降噪','通勤降噪'],
 ['折叠手机','折叠双屏、铰链','拉丝金属、玻璃','分屏操作','多任务'],
 ['头戴耳机','弧形头梁、耳罩','织物、金属','蓝牙连接','佩戴舒适']
]
export function extract(text:string){
 const t=text.replace(/(?:不要|避免|禁止|不拍|不出现)[^，。；,\n]*/g,'')
 const take=(r:RegExp)=>t.match(r)?.[0]||''
 const detected=take(/手机应用|手机壳|折叠屏?手机|直板手机|手机|头戴式?耳机|入耳式?耳机|蓝牙耳机|耳机|[\w-]+(?:phone|buds)|相机|腕表|音箱|汽车|跑鞋|沙发|饮料|机械臂/i)
 const name=t.match(/(?:给|为|产品[名]?[：:])\s*([^，。；,\n]{1,28}?)(?=拍|制作|做一|，|。|$)/)?.[1]?.trim()||detected
 const shape=take(/折叠屏?|头戴式?|入耳式?|分体|铰链|直板|圆柱|球形|曲面|薄片|流线型|环形|方形/)||({手机:'直板屏幕（待核实）',耳机:'耳机单元（结构待核实）'} as Record<string,string>)[detected]||''
 const mat=t.match(/铝合金|不锈钢|拉丝金属|金属|玻璃|硅胶|磨砂|陶瓷|皮革|织物|塑料|木纹|车漆|碳纤维|钛合金/g)?.join('、')||''
 const fn=take(/主动降噪|降噪|长焦摄影|长焦|拍照|影像|夜拍|夜景|快充|续航|多任务|分屏|开合|蓝牙|收纳|防水|防抖|清洁|播放/)
 const benefit=t.match(/(?:主打|卖点|突出|强调|侧重|重点展示)[为是：: ]*([^，。；,\n]+)/)?.[1]||take(/轻薄|便携|舒适|清晰|静音|音质|质感|耐用|轻盈|省空间/)||fn
 return [name,shape,mat,fn,benefit]
}
export function direct(values:string[],demo:boolean,seconds:number){
 const [name,shape,material,fn,benefit]=values.map(v=>v.trim())
 const form=shape||name
 const goal=benefit||fn||'外观辨识'
 const surface=[
 [/玻璃|镜面|釉|陶瓷|车漆/,'黑旗压倒影，移动宽条柔光，留出透射层次'],
 [/金属|合金|钢|铝|钛/,'窄条灯掠过棱边，沿加工纹理转动光位'],
 [/硅胶|橡胶|软胶/,'大柔光侧逆照边缘，保留半透明厚度和接触阴影'],
 [/磨砂|塑料/,'宽面漫射，收住热点，让细颗粒留在焦内'],
 [/布|织|皮|木|纤维/,'低角度擦光，焦平面贴着纹理走，检查摩尔纹']
 ] as const
 const light=surface.filter(([r])=>r.test(material)).map(x=>x[1]).join('。')||(material?'同一位置试拍硬光与柔光，按实物反光选光位':'材质待核实，先用中性柔光记录真实表面')
 const [anchor,cam,move]=/折叠|铰链|开合/.test(form)?['转轴与两侧面板','轴端平视，留足展开半径','沿转轴移动，展开过程保持两端同框']:
 /头戴|头梁|耳罩|弧形/.test(form)?['头梁弧线与耳罩','侧逆光拍完整弧线，微距接连接点','沿外弧下摇，停在软垫接缝']:
 /入耳|分体|左右|成对/.test(form)?['左右单元的朝向与间距','斜俯双主体，再切单侧微距','焦点从前件移到后件，保持左右关系']:
  /耳机单元/.test(form)?['发声单元与外壳','微距侧拍出声位置，保留壳体参照','从外壳拉焦到声孔，先确认佩戴形态']:
 /直板|屏|薄片|平板/.test(form)?['正面比例与边缘厚度','长焦平视薄边，转正时校正透视','由边缘横移至正面，保留直线']:
 /圆|曲|球|环|流线/.test(form)?['曲面转折和最大截面','切线方向布机，轮廓光分离背景','沿曲率短弧绕移，观察高光转折']:
 ['外轮廓和连接位置','三分之四视角交代比例，局部用微距','沿最长外边移到结构变化处']
 const emphasis=/降噪|静音|隔音|长焦|摄影|夜拍|影像|快充|续航|分屏|连接|蓝牙|收纳|开合/.test(goal)?goal:fn
 const [point,act,proof,sound]=/降噪|静音|隔音/.test(emphasis)?['模式开关','固定声源、距离与采集增益，同一环境切换模式','对齐同源双轨，标明采集方式，缺录音只展示状态','停掉配乐，原始对照不做增益补偿']:
 /摄影|长焦|拍照|影像|夜拍|夜景|防抖/.test(emphasis)?['取景与成像','固定目标和照度，保留取景、触发和打开原图的过程','同倍率核对原图局部，注明焦段、裁切与拍摄条件','保留现场底声，取景到出图不补快门声']:
 /快充|续航|电量/.test(emphasis)?['初始电量与计时','同负载连续计时，保留设备状态和温度条件','对照起止时间及电量记录，跳时必须标明','不加加速音，给读数留白']:
 /分屏|多任务|界面|软件/.test(emphasis)?['工作区与原始对象','保持同一文档，连续展示入口、操作和反馈','重新打开同一记录复核修改','只留实际界面反馈，停顿供阅读']:
 /蓝牙|连接|配对/.test(emphasis)?['连接前的两端','从未连接状态跟到设备确认，再触发一次实际输出','核对设备名、连接状态与接收端输出','保留设备实际提示，避免后配成功音']:
 /开合|收纳|折叠/.test(emphasis)?['起始位置','固定机位保留完整行程与真实限位','同角度比较前后占用范围','保留扣合原声，落定后静一拍']:
 [fn||'可见结构',fn?'保持同一对象，完整记录「'+fn+'」的触发和响应':'沿实物结构找出部件连接关系','同机位复查实际状态，缺记录时仅描述可见结构','按实录保留接触声，无来源则留白']
 function shot(task:string,director:string,camera:string,motion:string,sound:string,weight:number,method:string){
  return {task,director,camera,motion,sound,weight,method,cut:''}
 }
 const outline=shot('辨认'+anchor,(shape||'待确认外形')+'，从完整比例找到细节。',cam,move,'环境底声入场',16,'framing')
 const texture=shot('读出表面层次',material||'先核实样本材质',light,'固定产品与曝光，只改变光位','保留底噪，不给扫光配机械声',18,'light')
 const action=shot('追踪'+point,act,'同框保留触发端与反馈区，必要时用连续实录插入特写','按真实速度，标注在动作前退场',sound,27,'staging')
 const check=shot('核验'+(fn||goal),proof,'复用起始视角，保持比例与曝光','对齐参考点再切换状态，保留原始结果',sound,22,'match')
 const look=/轻薄|薄|便携|小巧|轻盈|省空间/.test(goal)
 const comfort=/舒适|贴合|佩戴/.test(goal)
 const finish=/工艺|设计|材质|质感|外观|色泽/.test(goal)
 const hero=shot('突出'+goal,look?'同一平面放尺度参照，实测尺寸和重量分开呈现':comfort?'观察接触面与回弹，舒适感需试用反馈':finish?light:'让「'+goal+'」落在可核对的结果上。'+proof,
 look?'正侧位长焦压低透视，参照物与产品同焦':comfort?'微距侧拍接触区，保留未受力基线':finish?cam:'锁定结果区，保留条件和原始记录',
 look?'从宽面切到最薄侧面，不拉伸轮廓':comfort?'实录一次压缩与释放，不模拟变形':finish?move:'先展示原始结果，再局部标记依据',look||comfort||finish?'让细节停留一拍':sound,30,look?'framing':finish?'light':'reveal')
 const end=shot('回到'+name,'用首镜同一辨识点收尾，只写已确认的产品信息',cam,'画面稳定后留净空','自然收尾',12,'setup')
 const visual=look||comfort||finish
 let shots=demo?[outline,action,check,...(visual?[hero]:[]),...(material&&finish?[texture]:[])]:
 visual?[hero,outline,...(material&&!finish?[texture]:[]),...(fn?[action,check]:[]),end]:
 [outline,...(material?[texture]:[]),...(fn?[action]:[]),hero,end]
 const max=Math.max(3,Math.round(seconds/2.2))
 for(const candidate of demo?[texture,hero]:[texture,end,outline,check])if(shots.length>max&&shots.includes(candidate))shots=shots.filter(s=>s!==candidate)
 shots.forEach((s,i)=>{s.cut=shots[i+1]?'沿同一主体接「'+shots[i+1].task+'」':'停在可核对的画面'})
 if(material&&!shots.includes(texture)&&!finish)shots[0].camera+='。'+light
 if(demo&&!visual)check.director+='。围绕「'+goal+'」复核，保留适用条件。'
 const method=demo?'从起始状态跟到真实反馈':visual?'用「'+goal+'」开场，再揭示整体':'先认出结构，用实际结果说明「'+goal+'」'
 return {method,light,shots,brief:fields.map((k,i)=>values[i]?k+'　'+values[i]:'').filter(Boolean).join('\n')+'\n'+method+'。'+light+'。'+shots.map(s=>s.task+'·'+s.director).join(' → ')}
}
