"""A news item may support a shop decision only with evidence about that very decision."""
import re

VERSION=3
SHOP='店主|门店|商户|商家|小店|实体店|店员|店长|理发店|美容院|养生馆|餐饮店|餐厅|健身房|美发店|咖啡店|开店老板|餐饮老板|服装店|美甲店|线下店|到店|进店|回店|到店核销|收银台|导购'
# Business task, signals in the owner's work, topic vocabulary, proof needed in one source passage.
NEEDS={
 'booking':('询价转预约','获客系统|到店|私信|问价|客户加了微信','私信|问价|询价|预约|咨询|留资','私信|问价|询价|咨询|留资','预约|到店|转化|回复'),
 'member':('办卡顾虑','山姆|预付|办卡|储值|会员费','次卡|办卡|开卡|储值|预付|会员卡|退卡','办卡|开卡|会员卡|储值|预付|次卡','退费|退款|退卡|余额|到期|权益|有效期|核销|履约|转卡'),
 'repeat':('首单后复购','瑞幸|引流|复购|回头客|首单|新客','复购|回头|再来|二次|第二次|下次|回店|再约|留客','团购|首单|体验|新客|首购|优惠券|首杯|老客|老顾客|回访|会员|复购率|回头客|回店','复购|回头客|再到店|二次消费|第二次|复访|回店|回访|唤醒|召回|留存'),
 'local':('同城获客','获客系统|同城|探店|门店笔记|引流|小红书','同城|探店|门店笔记|小红书|附近|团购|引流','同城|探店|小红书|本地生活|团购|新客|引流|拉新|获客|附近|低价|体验价|招牌菜','到店|私信|核销|预约|佣金|客流|咨询|进店|进去试|引流|客人|顾客|推广|活动|流量'),
 'inquiry':('朋友圈询价','门店|获客|朋友圈|私信','朋友圈|问价|咨询','朋友圈|报价单','咨询|回复|询价|问价|私信'),
 'conversion':('进店成交','获客系统|成交|门店|办卡|山姆','成交|转化|问价|进店|客单价|报价|嫌贵|试用','进店|客流|问价|报价|顾客|导购|询价|试用|试穿','成交|转化率|客单价|嫌贵|付款|下单|报价'),
 'ai':('门店用 AI','AI|GPT|Workbuddy|智能体','AI|GPT|智能体','AI|GPT|智能体|人工智能','预约|报价|接待|排班|回访|客服|门店笔记|咨询|团购')
}
def matches(title,i):
    return bool(re.search(NEEDS[i][1],title,re.I))

def issues(title):
    return [i for i in NEEDS if matches(title,i)]

def proofs(body):
    found={}
    sentences=[x.strip() for x in re.split(r'(?<=[。；！？])|\n',body or '') if x.strip()]
    for line in sentences:
        if not 12<=len(line)<=180:continue
        if not re.search(SHOP,line) and not ('朋友圈' in line and re.search('店主|门店|老板',body)):continue
        for key,(_,_,_,a,b) in NEEDS.items():
            if re.search(a,line,re.I) and re.search(b,line) and len(set(re.findall(a,line,re.I)+re.findall(b,line)))>1:
                found.setdefault(key,line)
    return found

def on_topic(text,i):
    return bool(i in NEEDS and re.search(NEEDS[i][2],text,re.I))

def article(a):
    if not a:return {}
    # Old cache entries can contain a model-written analogy. Never infer relevance from that text.
    proof=proofs(a.get('body'))
    if a.get('issue') in proof and on_topic(a.get('topic',''),a['issue']) and a.get('decision'):
        return {**a,'infoOnly':False,'proof':proof[a['issue']]}
    return {**a,'infoOnly':True,'topic':'','reason':'','hook':'','refs':[],'references':[],
            'xhs':'','wx':'','wxpic':'','issue':'','decision':''}

def question_counts(comments):
    # Only aggregate topical questions locally. No message or account identifiers leave here.
    counts={}
    for row in comments:
        body=re.sub(r'https?://\S+','',str(row.get('body','')))
        if not re.search('怎么|如何|为什么|能不能|怎么办|请问|[？?]',body):continue
        for issue in NEEDS:
            if on_topic(body,issue):
                counts[issue]=counts.get(issue,0)+1
    return counts
