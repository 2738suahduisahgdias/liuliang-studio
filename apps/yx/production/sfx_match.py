"""从已渲染帧定位运动，再用导演单中的动作、手选动效及声音意图挑选本机 WAV。"""
import json
import subprocess
import re
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1] / 'motion-sfx'
KIT = json.loads((ROOT / 'sounds.json').read_text())
SOUNDS = {s['id']:s for s in KIT['sounds']}
NAMES = {s["id"]:s["name"] for s in json.loads((ROOT/"index.json").read_text())}
CLIPS = {'dy-7720208981508116857-'+s['id']:s for s in json.loads((ROOT/'clips.json').read_text())}
if len(SOUNDS)!=320:
    raise ValueError('音效目录不完整')
cv2.setNumThreads(1)


def measure(path, shots):
    """单遍解码。每帧测色差、局部变化面积与稀疏光流，不把上一镜剪口算作本镜物体运动。"""
    # 始终以展示顺序输出原始帧，不依赖系统视频框架，不补帧、不跳帧。
    size=192*108*3
    command=['ffmpeg','-nostdin','-v','error','-xerror','-i',str(path),'-map','0:v:0',
             '-vf','scale=192:108:flags=area','-fps_mode','passthrough','-pix_fmt','bgr24','-f','rawvideo','pipe:1']
    with subprocess.Popen(command,stdout=subprocess.PIPE) as decoder:
        for shot in shots:
            n=shot['endFrame']-shot['startFrame']
            signal=np.zeros((n,5),np.float32)
            for i in range(n):
                raw=decoder.stdout.read(size)
                if len(raw)!=size:
                    raise ValueError('画面帧数少于执行单')
                img=np.frombuffer(raw,dtype=np.uint8).reshape(108,192,3)
                gray=cv2.cvtColor(img,cv2.COLOR_BGR2GRAY)
                if i:
                    diff=cv2.absdiff(img,last).max(axis=2)
                    # 屏幕按钮可能只占很小一块，保留局部突变。均匀渐变不推断为物体碰撞。
                    area=(diff>12).mean()
                    signal[i,0]=np.maximum(diff.astype(np.float32)-3,0).mean()+8*area
                    signal[i,1]=area
                    if signal[i,0]>.03:
                        pts=cv2.goodFeaturesToTrack(prev,68,.008,6,blockSize=5)
                        if pts is not None and len(pts)>=5:
                            to,valid,err=cv2.calcOpticalFlowPyrLK(prev,gray,pts,None,winSize=(11,11),maxLevel=2)
                            good=(valid[:,0]>0)&(err[:,0]<19)
                            if good.sum()>=5:
                                x=pts[good,0]
                                flow=to[good,0]-x
                                center=x-x.mean(axis=0)
                                denom=np.square(center).sum()
                                signal[i,2:4]=np.median(flow,axis=0)
                                if denom>1400:
                                    signal[i,4]=(center*flow).sum()/denom
                last,prev=img,gray
            yield signal
        if decoder.stdout.read(1):
            raise ValueError('画面帧数多于执行单')
        if decoder.wait():
            raise RuntimeError('音效分析时画面解码不完整')


def window(signal, beat, fps):
    """在导演给的时间附近找显著变化段。返回起动、速度峰、停稳、瞬变四个独立帧位。"""
    n=len(signal)
    strength=signal[:,0]
    if n<3 or float(strength.max())<.048:
        return None
    f=np.arange(n)
    weight=.52+.48*np.exp(-.5*((f-beat)/max(2,min(fps*.50,n*.26)))**2)
    smooth=np.convolve(strength,[.22,.56,.22],mode='same')
    peak=int(np.argmax(smooth*weight))
    if peak<1:peak=1
    threshold=max(.022,.12*smooth[peak])
    a=b=peak
    while a>1 and smooth[a-1]>=threshold:a-=1
    while b<n-1 and smooth[b+1]>=threshold:b+=1
    active=np.flatnonzero(strength[a:b+1]>=max(.018,.09*strength[peak]))+a
    if not len(active):return None
    a,b=int(active[0]),int(active[-1])
    # 对匀速运动优先用真实停点，接触帧附近的突变与光标触发单独记录。
    change=np.maximum(0,strength-np.roll(strength,1))
    change[0]=0
    lo,hi=max(1,beat-round(.26*fps)),min(n,beat+round(.26*fps)+1)
    instant=int(lo+np.argmax(change[lo:hi]*weight[lo:hi])) if hi>lo else peak
    if change[instant]<max(.07,.2*strength[peak]):
        instant=b if abs(b-beat)<fps*.24 else peak
    # 两个物体相向时，径向光流为负；碰撞后反向。把接触落在反向前，
    # 避免用反弹、光屑和尾部缓动结束的那一帧来放撞击声。
    landing=b
    radius=max(2,round(fps*.20))
    stop=min(b,peak+radius)
    for f in range(peak,stop):
        if strength[f+1]<.5*strength[peak] and strength[f+1]<.72*strength[f]:
            landing=f
            break
    radial=signal[:,4]
    boundaries=[k for k in range(max(a,peak-2),min(n-1,stop+1))
                if radial[k]<=0 and radial[k+1]>0 and radial[max(a,k-radius):k+1].min()<-.025]
    if boundaries:landing=boundaries[0]
    # 书写等动作往往在主要笔画前已有一段缓慢的起笔。
    onset=a
    while onset>1 and strength[onset-1]>=max(.035,.035*strength[peak]):
        onset-=1
    drift=signal[a:b+1,2:4]
    return dict(onset=onset,peak=peak,settle=b,landing=landing,hit=instant,span=round((b-a+1)/fps,4),
                delta=round(float(strength[peak]),4),coverage=round(float(signal[:,1].max()),4),
                pan=round(float(np.linalg.norm(drift.sum(axis=0))),3),
                zoom=round(float(signal[a:b+1,4].sum()),4))


# 各通道先确定动作类型，再按时长、质感和力度在该族的多个变体间选择。
# 声源类别分开，能把“推进、飞入、落地”分别落到相应的帧上。
RULES={
 '运镜':[
    (r'拉远|后拉|缩远|拉镜头|(?:镜头|摄像机|摄影机|相机)[^，]{0,3}(?:后退|退出|拉出)|zoom out','move-zoom-out'),
    (r'推近|推镜|变焦放大|(?:镜头|摄像机|摄影机|相机)[^，]{0,4}(?:推进|推入|拉近)|(?:^|，)(?:缓慢|快速|缓缓)?推进(?=，|$|到|至)|zoom in','move-zoom-in')],
 '移动':[
    ('手指滑|滑屏|滑动(?:翻页|页面|切换|卡片|列表|屏幕)|滑过屏幕|划屏|左右滑动|缓慢拖动·','swipe'),
    ('持续吸入|短促吸入|反向吸|倒吸转场|吸入转场|倒放转场|反向转场|向心收拢|吸回|回吸','reverse-whoosh'),
    ('翻牌|卡片翻转|翻面|卡片快翻|(?:^|，)缓慢翻页(?=$|，)','appear-flip'),
    ('翻书|翻页|书页翻|翻动书页|翻[过到][^，]{0,5}页','props-page-turn'),
    ('回弹|弹簧','move-spring'),('弹跳|蹦跳','move-bounce'),
    ('旋转呼啸|飞快旋转|(?<!硬币)(?<!金币)快速旋转|旋转飞|旋转入|转圈|转盘旋转','move-spin'),
    ('闪入|甩入|飞入急停|窜入','zip-in'),('快速飞出|闪退转场|甩出|窜出','zip-out'),
    ('快切|挥动|挥舞|短促划过','swish'),
    ('嗖|飞入|飞过|掠过|扫入|疾驰|甩镜|快速横移|滑入|滑出|划过(?!菜单)|擦除转场|呼啸|斜带|风切|破风|丝滑转场|缓慢扫过·','whoosh'),
    ('升调|秒渐强|音效渐强|声音渐强|上升音|蓄力|蓄势音','riser'),
    ('坠落|(?<!轰鸣)(?<!低音)下坠(?!音)|向下跌|下行音|渐落音|秒渐落','faller')],
 '动作':[
    ('(?:手机|电话|来电)[^，]{0,8}(?:[震振]动|[震振]两下|震颤)|[震振]动的手机','phone-vibrate'),
    ('来电铃|电话铃|手机铃|手机响|电话响|来电(?![震振])','phone-ring'),('拨号|拨打电话','phone-keypad'),
    ('橡皮擦','writing-eraser'),('荧光笔|高亮划线','writing-highlighter'),
    ('涂鸦|乱笔涂画|乱涂|乱画|潦草涂','writing-scribble'),('擦白板|擦净白板','writing-wipe'),
    ('书写|写字|手写(?!体)|落笔|画线|绘图|划线|画出|签名|笔打[钩勾]|笔画[钩勾]','writing'),
    ('回车键|按下回车|敲回车','keyboard-return'),('空格键|按下空格','keyboard-space'),
    ('字母按键|字母键|键盘单键|按下快捷键','keyboard-letter'),('键入|打字|敲击键盘|输入文字','keyboard-typing'),
    ('拍手|击掌|打板声','click-clap'),('夹子扣|夹紧纸|弹簧夹','click-clip'),
    ('按键锁定|按动圆珠笔|按动笔帽','click-latch'),('翘板开关|按下电源开关','click-rocker'),
    ('鼠标(?:单击|点击|双击|轻点)|(?:点击|按下)鼠标','click-mouse'),
    ('手指(?:轻点|点按|点击)|轻触屏幕|触屏点击|点按屏幕','click-tap'),
    ('开关打开|开启开关|打开开关|启用开关','click-toggle-on'),('关闭开关|开关关闭','click-toggle-off'),
    ('开关切换|拨动开关|切换开关','click-toggle'),('悬停|划过菜单','click-hover'),
    ('按键|点击(?!率)|按钮(?:被)?按下|按下(?:按钮|按键|开关|确认|发送|提交)|轻点|点按|点选|单击|按压按钮|click','click-button'),
    ('响指|吸附|卡位|吸合|卡入|卡扣','click-snap'),
    ('快门|拍照','mechanical-shutter'),('落锁|上锁|门锁|锁芯|开锁','mechanical-lock'),
    ('门闩|门栓|锁扣扣合','mechanical-latch'),
    ('[咔喀卡][哒嗒嚓]|机械扣响|档位轻响|换挡声|卡位声|定位轻响','mechanical-switch'),
    ('棘轮|(?:转动|拧动|扭动|旋动)(?:[一-龥]{0,5})旋钮|(?:旋钮|拨轮|齿轮|滚轮|调谐轮)[^，。]{0,7}(?:转动|转过|旋转|拧动|顺时针|逆时针)','mechanical-ratchet'),
    ('滑轨|抽屉滑|拉动滑块','mechanical-slider'),('机械开关|开灯|关灯','mechanical-switch'),
    ('拉链','props-zip'),('剪刀|咔嚓剪','props-scissors'),('撕开?胶带|扯开胶带','props-tape'),
    ('纸箱开盖|开箱|拆箱|打开[^，]{0,5}盒|掀开盒','props-box-open'),('合上书|合书','props-book-close'),
    ('店门铃|商店铃|店铺门铃','props-shop-bell'),('门铃','props-doorbell'),
    ('水滴|滴水|滴落|单滴','props-drip'),('水花|溅起|落水','props-splash'),
    ('(?<!提示·)气泡|水泡|泡泡|弹出|蹦出|跳出|图标冒出|弹窗关闭|图标缩回|弹回','pop'),
    ('摩擦|轻擦|材料滑动|(?:卡片|纸张|布料|木头|玻璃|塑料)(?:滑动|轻碰|轻触)','foley'),
    ('闹钟|闹铃','time-alarm'),('秒表','time-stopwatch'),('计时结束|计时器响|定时器响','time-timer'),
    ('倒计时|三二一倒数','time-countdown'),('急促滴答|快速滴答|秒针加速','time-clock-fast'),
    ('滴答|滴嗒|时钟走|钟摆|秒针','time-clock'),
    ('数钱|点钞|清点钞票','money-notes'),('收银机|钱箱弹开','money-register'),
    ('金币雨|硬币雨|(?:金币|硬币)(?:倾泻|洒下|涌出)','money-coins-pour'),
    ('金币|硬币|钱币','money-coin'),('刷卡|支付成功|收款到账|付款成功|扫码支付','money-card-tap'),
    ('单步计数|计数器跳一格|数字跳一格','data-tick'),
    ('递减|倒数(?!第|[一二三四五六七八九十]+[个秒名行])|数值下降|降价数字','data-decrease'),
    ('数字[^，]{0,6}滚动|数字跳|计数(?!结束)|(?:读数|数字|数值)(?:增长|递增|攀升|跳动)','data-countup'),
    ('进度条|加载进度','data-progress'),('柱状图|柱形图','data-bar-grow'),
    ('图表(?:展开|出现|揭晓|入场)|展示图表|折线图','data-chart-reveal'),
    ('电子短鸣|数字短音|电子短音','digital-blip'),('系统警报|入侵警示|安全告警|威胁检测','digital-breach'),
    ('数据损坏|文件损坏|画面破碎','digital-corrupt'),('解密成功|解锁成功|密码解开','digital-decrypt'),
    ('拒绝访问|访问被拒|密码错误|无权访问','digital-denied'),('终端运算|代码飞滚|黑客代码','digital-hacker'),
    ('信号干扰|电子干扰','digital-interference'),('设备关机|关机声|断电熄灭','digital-power-down'),
    ('设备开机|(?:电脑|计算机|设备)重启|开机声|屏幕启动','digital-power-up'),('收音机调频|电台调频','digital-radio'),
    ('字符乱序|文字乱码|代码打乱','digital-scramble'),('信号中断|信号丢失|通话中断','digital-signal-drop'),
    ('电视雪花|雪花屏|电视杂音','digital-static'),
    ('扫描|扫码','digital-scan'),('故障转场|画面故障|像素错位|花屏','digital-glitch'),
    ('数据处理|正在运算|计算中|加载运算','digital-process'),
    ('电子低音鼓|808低音|808底鼓','bass-808'),('低频震颤|低频轰鸣|地面震动|隆隆声','bass-rumble'),
    ('超低音下沉|低频下沉|低音滑落','bass-sub-drop'),('轰鸣下坠|低音下坠','boom-drop'),
    ('重低音|低频脉冲|低音炮','boom-hit'),('电影重击|震撼撞击|震撼重击|金属撞击|雷声|雷霆|大鼓重击|摔门|关门重响','cinematic'),
    ('轻物落下|落(?:到|在)(?:软垫|地面|木板|桌面|地上|桌上)|物体撞落|碰撞|撞击|相撞|落地(?!执行|方案|实施|项目|页|窗|灯|服务|应用|推广)|着地|触地|砸下|砸落|落桌|摔落|撞上|重击','impact'),
    ('粒子聚合|粒子聚拢|粒子成字|粒子汇聚|粒子成形','appear-materialise'),
    ('瞬间消失|凭空消失|烟雾消失','appear-poof'),('爆裂绽放|图形炸开|光点爆开','appear-burst'),
    ('逐渐消失|粒子消散|溶解|消散','appear-dissolve'),
    ('气球漏气|放气变瘪','transform-deflate'),('液体排空|容器排空','transform-empty'),
    ('填满|灌满|注满','transform-fill'),('变形|形变','transform-morph'),('拉伸|拉长变形','transform-stretch'),
    ('膨胀|鼓起','transform-inflate'),('收缩|缩小','transform-shrink'),('生长|逐渐长大','transform-grow')],
 '反馈':[
    ('单次提醒|引起注意|注意提示','notification-attention'),('警告声|(?<!系统)警报|警告提示','notification-alert'),
    ('报错|错误提示|出错提示|出错提醒','notification-error'),('失败提示|操作失败','notification-failure'),
    ('发送消息|消息发出','notification-message-out'),
    ('消息到达|收到消息|新消息|收到通知','notification-message-in'),
    ('成功提示|提示成功|显示成功|提交成功|操作成功|确认提示|完成提示|(?<!笔)打勾|对勾出现|勾选|已完成','notification-success'),
    ('数值落定|数字落定|计数结束','data-number-land'),
    ('闪光|闪亮|星光闪|明亮闪烁|柔光闪烁|高光扫|扫光|点亮|光晕浮现','shimmer'),
    ('鼓掌|掌声','celebration-applause'),('拉炮|派对礼炮','celebration-popper'),
    ('礼花|彩纸','celebration-confetti'),('烟花','celebration-fireworks'),
    ('品牌音|品牌声标|片尾音标|标志音|标识音|标志落版|logo音|(?:空灵|浑厚|明亮|极简|俏皮|科技|温暖)片头·','sting'),
    ('上行音阶|逐条提示|列表逐项|依次响起','tone-step'),('提示音|叮声|叮一声|叮咚|叮响','tone-ding')]
}
BLOCK=(
    r'(?:全片|全程|完全|全段|本镜|本段)(?:都)?(?:保持)?(?:无声|静音|安静)|静音版|无声版|不要任何声音|无音轨'
    r'|(?:^|[，。、；;！!,\s])(?:请)?(?:全程|全片)?(?:保持|保留)?(?:静音|无声|全静音)(?=$|[，。、；;！!,\s])'
    r'|(?:不要|去掉|无需|不需要|不加|不用|禁止|无|不配|关闭|取消|不放|不许|别)(?:再|任何|额外|自动|添加|叠加|增加|加入|加|配|生成|的){0,6}(?:音效|拟音|音响效果|声音)'
    r'|(?:仅|只)(?:保留|留|要|用|有|听)?(?:原声|音乐|配乐|旁白|环境声|环境音|现场声|原音|同期声|人声)'
    r'|^(?:留白|无|保持安静)[。！ ]*$'
)
SPEECH=r'旁白|对白|口播|解说|讲话|人声|同期声|配音'
DUPLICATE={
    'click':'按键|点击|扣响|单击|响指', 'keyboard':'按键|键盘',
    'mechanical':'扣响|机械|金属(?:接触|轻鸣)|锁扣',
    'impact':'撞击|碰撞|低鼓|落地|轻叩|金属(?:接触|轻鸣)|碰沿|叠落|脚步',
    'cinematic':'低鼓|重击|撞击|金属(?:接触|轻鸣)', 'boom':'低鼓|轰鸣|重低音',
    'props-drip':'水滴|单滴|滴水', 'props-splash':'水花|单滴落水|溅水',
    'props-page-turn':'翻页|翻书', 'foley':'摩擦|轻擦|轻叩',
    'transform-fill':'注水|倒水|入盏', 'phone-vibrate':'手机[震振]动',
    'riser':'渐强|上升音', 'whoosh':'掠过|破风|风切|飞入',
}
def suppressed(idea,shot,cue,enabled=None):
    note=str(shot.get('sound') or '').strip()
    if re.search(BLOCK,idea.strip()) or re.search(BLOCK,note) or re.search('沿用原片声场|保留原声不变|不动原声',note):return '指定静音、留白或保留原声'
    audio=cue.get('audio')
    if enabled is False:return '本版未启用自动音效'
    if enabled is not True and audio and all(audio.get(k)=='none' for k in ['air','music','foley']) and not re.search('音效|拟音|配声',idea):
        return '模板安排为静音'
    return ''

def pick(prefix,words,span,previous):
    if prefix in SOUNDS:return SOUNDS[prefix]
    options=[s for k,s in SOUNDS.items() if k.startswith(prefix+'-')]
    if not options:return None
    def has(rx):return bool(re.search(rx,words,re.I))
    def prefer(choices,default):
        return next((value for rx,value in choices if has(rx)),default)

    # 按官方 variant 字段区分同名参数，例如 medium 可能指中速，也可能指中等力度。
    speech=has(SPEECH)
    soft=has('轻柔|轻声|轻轻|柔和|轻微|微弱|小声|细微|克制|微小|轻点|轻触|轻拍|轻敲|^轻$')
    strong=has('强劲|强烈|猛烈|重重|巨大|重击|剧烈|厚重|用力|清脆|硬朗|有力|震撼')
    desired={}
    if soft or speech and not strong:desired['intensity']={'soft','subtle','big'}
    if strong:desired['intensity']={'hard','firm','strong','clear','massive'}
    if has('快速|飞快|疾速|急速|快切|甩镜|迅速|急促'):
        desired.update(speed={'fast'},pace={'quick'})
    elif has('缓慢|徐徐|慢速|慢慢|缓缓'):
        desired.update(speed={'slow'},pace={'steady'})
    if has('短促|短音|短版|短响|短暂|·短'):desired['length']={'short','1s'}
    elif has('悠长|长音|长版|长响|绵长|·长'):desired['length']={'long','4s'}
    if prefix=='impact':
        desired['weight']={prefer([('深沉|沉闷|低频','deep'),('重物|重重|砸|沉重|重击|猛烈','heavy'),
                                  ('轻|小物|图标|小球','light')],'medium')}
        desired['surface']={prefer([('软垫|柔软|布面|棉|地毯','soft'),('硬面|金属|石板|石头|瓷砖|玻璃','hard')],'firm')}
    elif prefix=='writing':
        options=[s for s in options if 'tool' in s['variant']]
        desired['tool']={prefer([('铅笔','pencil'),('粉笔|黑板','chalk'),('白板|记号笔|马克笔','marker')],'pen')}
        desired['action']={prefer([('打[钩勾]|画[钩勾]','tick'),('绘图|画线|划线|画出|画图','draw')],'write')}
    elif prefix=='foley':
        desired['material']={prefer([('玻璃','glass'),('塑料','plastic'),('木','wood'),('纸|信封','paper'),
                                     ('卡片|名片|扑克牌','card')],'fabric')}
        desired['action']={'touch' if has('轻触|轻碰|敲击|放下') else 'slide'}
    elif prefix=='pop':
        desired['kind']={prefer([('水泡|气泡|泡泡','bubble'),('弹回|弹窗关闭|图标缩回','out')],'in')}
        desired['size']={prefer([('大幅|大字|大气泡|大标题|大块|面板','large'),('小幅|小字|小气泡|小点|小图标|微小','small')],'medium')}
    elif prefix=='cinematic':
        desired['kind']={prefer([('金属|钢铁','metal'),('雷声|雷霆','thunder'),('摔门|关门','slam')],'drum')}
    elif prefix=='tone-ding':
        desired['pitch']={prefer([('高音|高调','high'),('低音|低调','low')],'mid')}
    elif prefix=='tone-step':
        for i,number in enumerate('一二三四五',1):
            if has(f'第[{number}{i}]'):desired['step']={str(i)}
    elif prefix=='sting':
        desired['character']={prefer([('科技|电子|技术','tech'),('温暖|温馨','warm'),('空灵|轻盈','airy'),
                                      ('明亮|闪耀','bright'),('浑厚|大气|厚重','bold'),('俏皮|活泼','playful')],'minimal')}
    elif prefix=='shimmer':
        desired['character']={prefer([('星光|闪耀|魔法','sparkle'),('柔光|微光|轻柔','soft')],'bright')}
    elif prefix=='phone-vibrate':
        desired['item']={'vibrate-hand' if has('手中|手持|手里|握着') else 'vibrate-table'}
    elif prefix=='phone-ring':
        desired['item']={'ring-classic' if has('座机|老式|复古|固定电话') else 'ring-modern'}
    elif prefix=='money-coin':
        desired['item']={prefer([('旋转|转动|抛起','coin-spin'),('堆叠|累加|叠起','coin-stack')],'coin-drop')}
    elif prefix in ('notification-failure','notification-success'):
        style=prefer([('泄气','deflate'),('降调','fall'),('敲木','knock'),('低音','low'),('小调','minor'),
                      ('拨弦','pluck'),('闷响','thud'),('颤音','wobble'),('气泡','bubble'),('钟声','chime'),
                      ('双响','ding-ding'),('号角','fanfare'),('木琴','flourish'),('闪耀','sparkle'),('暖调','warm')],None)
        if style:desired['style']={style}
    elif prefix=='celebration-applause':
        desired['item']={'applause-big' if has('全场|观众|热烈|雷鸣') else 'applause-small'}
    elif prefix=='appear-flip':
        desired['item']={'flip-slow' if has('缓慢|慢速|慢慢') or span>.5 else 'flip-quick'}
    if prefix.startswith('mechanical-'):desired['weight']={'heavy' if strong or has('重型|沉重') else 'light'}

    def score(s):
        key=s['id']
        variant=s['variant']
        value=sum(6 for feature,values in desired.items() if variant.get(feature) in values)
        if NAMES[key] in words:value+=40
        if variant.get('intensity')=='medium':value+=.5
        if variant.get('intensity') in ('soft','big','subtle'):value+=.2
        if 'fits_seconds' in s:
            lo,hi=s['fits_seconds']
            value-=min(4,abs(span-np.clip(span,lo,hi))/max(.15,hi-lo))
        else:value-=.18*abs(s['duration']-span)
        if key in previous:value-=.6
        if speech:value-=max(0,-s['under_voiceover_db']-2)*.24
        return value
    return max(options,key=score)

def action_sound(note):
    # 配乐描述里的“弹出几个音”“尾音消散”不等于画面里出现弹窗或粒子。
    out=[]
    for clause in re.split('[，,。；;！!\n]',note):
        # 已有声部在此收掉时不重新触发。保留“停下时发出咔哒声”这类新的接触声。
        if re.search(r'(?:声|音效|拟音|杂音|噪音)(?:音)?(?:在此|逐渐|慢慢|立即|突然|自然|随之|同时|骤然)?(?:停止|停下|消失|停住|结束|淡出|收住|收尾|消散|渐弱|退去|止息|归零|止)(?:$|\s|后|时|并)',clause):
            continue
        if re.match('(?:停止|结束|撤掉|收起|收住|淡出|切断|取消)(?:此前|原有|上一镜的)?[^，。]{0,12}(?:声|音效|拟音)$',clause):
            continue
        if re.search('背景乐|音乐|BGM|配乐|钢琴|吉他|音阶|和弦|尾音|余音|余韵|旋律|乐句|乐器|弦乐|鼓点|贝斯|节拍',clause,re.I):
            hits=re.findall('(?:两声|两次|两下|双响)?[^，。]{0,3}(?:[咔喀卡][哒嗒嚓]|按键声|开关声|点击声|机械声|落地声|脚步声|关门声|快门声|摩擦声|碰撞声|破风声|提示音)',clause)
            out.extend(hits)
        else:out.append(clause)
    return '，'.join(out)

def plan(shot,cue,signal,direction,existing,previous):
    fps=direction['fps']
    start=shot['startFrame']
    # 广告的制作时间线取 floor(镜头帧数 × beat)，插画按首尾帧之间的距离取整。
    fraction=cue.get('beat',.5)
    local=int(fraction*len(signal)) if 'kind' in cue else round(fraction*(len(signal)-1))
    beat=cue.get('syncFrame',start+local)-start
    beat=max(0,min(beat,len(signal)-1))
    info={'shot':shot['number'],'startFrame':start,'endFrame':shot['endFrame'],'beatFrame':beat+start}
    idea=str(direction.get('sourceIdea') or '')
    skip=suppressed(idea,shot,cue,direction.get('autoSfx'))
    if skip:return dict(info,skip=skip),[]
    visual=window(signal,beat,fps)
    if visual:info['motion']=visual
    note=str(shot.get('sound') or '')
    refs=[CLIPS.get(r.get('id')) for r in shot.get('refs',[]) if not r.get('auto')]
    foley=action_sound(note)
    words=foley+'，'+'，'.join(str(shot.get(k) or '') for k in ('action','motion','camera','title'))
    words+='，'+str(cue.get('note') or '')
    rig=cue.get('rig',{})
    if rig.get('effect')=='pointer' and rig.get('timing')=='press':
        words+='，光标点击'
    move=rig.get('move') or cue.get('motion')
    if move in ('push','pull'):
        words+='，'+('镜头推进' if move=='push' else '镜头拉远')
    # 全片要求只作克制及避让依据，正向动作只取本镜，避免每镜都重复创意里的指令。
    parts=re.split('[，,。、；;！!\n]',words)
    avoid=[s for s in parts+re.split('[，,。、；;！!\n]',idea)
           if re.search('不要|不需要|不用|未发生|不出现|不使用|禁止|不加|不做|不放|避免|没有|无需|不配|去掉|取消',s)]
    words='，'.join(p for p in parts if p not in avoid)
    speech=bool(re.search(SPEECH,words) or re.search('有旁白|带旁白|有对白|有口播|有解说|配旁白',idea))
    pin='syncFrame' in cue or 'beat' in cue and cue.get('kind') is not None
    contact=beat if pin or not visual else visual['hit']
    selected=[]
    def add(track,s,at,why,adjust=0):
        if not s:return
        frame=max(start,min(shot['endFrame']-1,start+int(round(at))))
        if track!='手选动效' and len(selected)>=3:return
        if any(x['frame']==frame and x['id']==s['id'] for x in selected):return
        if sum(x['frame']==frame for x in selected)>=3:return
        if any(s['id'] in p.lower() or NAMES[s['id']] in p for p in avoid):return
        duplicate=next((rx for prefix,rx in DUPLICATE.items() if s['id'].startswith(prefix)),None)
        if track!='指定音效' and duplicate and any(abs(e['time']-frame/fps)<.26 and re.search(duplicate,e['event']) for e in existing):
            info.setdefault('covered',[]).append(s['id'])
            return
        selected.append(dict(id=s['id'],track=track,shot=shot['number'],frame=frame,
                             reason=why,voiceover=speech,span=visual['span'] if visual else 0,adjust=adjust))
    # 声音栏中的精确名称优先。英文编号只从本机白名单查找。
    ids=re.findall(r'(?<![a-z0-9-])[a-z][a-z0-9-]+(?=\.wav|[^a-z0-9-]|$)',note.lower())
    labels=set(re.split(r'[，,、。；;＋+\s]',note))
    ids.extend(k for k,name in NAMES.items() if name in labels or '「'+name+'」' in note)
    for key in ids:
        if key in SOUNDS:add('指定音效',SOUNDS[key],contact,'分镜声音栏指定')
    if selected:return info,selected
    if not visual:return dict(info,skip='没有明显画面动作'),[]
    chosen=next((r for r in refs if r),None)
    if chosen:
        # 保留多次吸附、悬停等重复事件的相对间隔。镜头不足时整体压缩，避免挤到第一帧。
        points=chosen['cues']
        scale=min(fps/30,(len(signal)-1)/max(1,chosen['motion']))
        anchor=points[-1][1]
        origin=max(-points[0][1]*scale,min(contact-anchor*scale,len(signal)-1-anchor*scale))
        for key,offset,*gain in points:
            add('手选动效',SOUNDS[key],origin+offset*scale,'对应手选动效 '+chosen['id'],gain[0] if gain else 0)
        return info,selected
    generated=(direction.get('productProfile') or {}).get('generator')=='scene-v1'
    moving=visual['span']>=.065
    for track,rules in RULES.items():
        # 已明确指定声响时，它优先于本镜背景里的物件。
        for pattern,prefix in sorted(rules,key=lambda rule:not re.search(rule[0],foley,re.I)):
            m=re.search(pattern,words,re.I)
            if not m or any(re.search(pattern,x,re.I) for x in avoid):continue
            if prefix=='pop' and m.group() in ('气泡','水泡','泡泡') and not re.search('气泡|水泡|泡泡',note):
                if not re.search('(?:气泡|水泡|泡泡)[^，。]{0,6}(?:破裂|炸开|爆开|消失|冒出)',words):continue
            if track=='运镜' and (not moving or rig.get('move')=='locked'):continue
            if generated and track in ('移动','运镜') and not re.search(pattern,foley,re.I):
                # 慢速的商品摄影和材质反光不应抢过主体物声，定格落版保留收束的旋律。
                if cue.get('kind')=='final' or re.search('缓缓|慢推|缓慢|轻移|慢慢|缓退|反光|柔光|高光',words):continue
            if generated and prefix=='shimmer' and not re.search('闪烁音|亮起|接通|点亮|提示音|泛音|叮',words):continue
            if prefix=='move-zoom-in' and visual['span']>1.05:prefix='whoosh-slow-soft'
            s=pick(prefix,words,visual['span'],previous)
            if not s:continue
            timing=s['sync']['meets']
            if timing=='action-start' or prefix=='phone-vibrate':at=visual['onset']
            elif timing=='move-peak':at=visual['peak']
            elif timing=='arrival':at=contact if pin else visual['landing']
            elif timing=='release':at=contact if pin else visual['settle']
            elif prefix=='impact':at=contact if pin else visual['landing']
            elif prefix.startswith('click') and not pin:
                lo=max(1,contact-round(.075*fps))
                zone=signal[lo:min(len(signal),contact+round(.075*fps)+1),0]
                at=lo+int(np.argmax(zone)) if len(zone) else contact
            elif track=='反馈':at=max(contact,visual['hit'])
            else:at=contact
            if prefix=='mechanical-switch' and re.search('(?:两次|两声|两下|双响)[^，。]{0,8}[咔喀卡][哒嗒嚓]|[咔喀卡][哒嗒嚓][、 ]?[咔喀卡][哒嗒嚓]',words):
                gap=min(round(.23*fps),contact,len(signal)-1-contact)
                if gap>1:
                    add(track,s,contact-gap,'机械双响 · 第一声',-2)
                    add(track,s,contact+gap,'机械双响 · 第二声')
                    break
            add(track,s,at,'分镜「'+m.group()+'」与画面运动对齐',-6 if generated and track in ('运镜','移动') else 0)
            break
    if not selected and 'covered' not in info and not avoid and not generated:
        # 无文字线索时，只为短促且明确的位移/缩放拟音，环境漂移和慢镜头留白。
        if .12<=visual['span']<=1.5 and visual['coverage']>.04:
            if abs(visual['zoom'])>.12:
                add('运镜',SOUNDS['move-zoom-in' if visual['zoom']>0 else 'move-zoom-out'],visual['settle'],'画面径向缩放')
            elif visual['pan']>13:
                add('移动',pick('whoosh','轻',visual['span'],previous),visual['peak'],'画面快速位移')
    if not selected:info['skip']='已有同类拟音' if info.get('covered') else '动作依据不足'
    return info,selected
