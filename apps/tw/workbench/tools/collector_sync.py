"""Check the 00:30 run using platform collection timestamps, never export mtime."""
import argparse
from datetime import datetime
import json,re
import ops
from tools import agent_snapshot as agent

def status(now):
    start=now.replace(hour=0,minute=30,second=0,microsecond=0)
    state=ops.read(ops.R/'agent_selected.json',{})
    results={}
    for label,key,account in agent.PLAT.values():
        block=state.get(key,{})
        when=block.get('when','')
        try:
            collected=datetime.fromisoformat(agent.stamp(when))
            fresh=start<=collected<=now
        except (ValueError,TypeError):
            fresh=False
        archived=False
        if when and fresh:
            prefix=re.sub(r'[^0-9A-Za-z一-鿿_-]','-',when)
            for folder in (agent.ROOT/label).glob(prefix+'_*'):
                item=ops.read(folder/'平台快照.json',{})
                if (item.get('account') or {}).get('name')==account and (folder/'账号分析.json').is_file() and item.get('items') and agent.stamp(item['collected_at'])==when:
                    archived=True
                    break
        results[label]={'账号':account,'采集时间':when or None,'本轮采集':fresh,'本轮归档':archived,
                       '纳入':block.get('count',0),'总数':block.get('total',0)}
    return results

def run(check=False):
    message='只读核对'
    if not check:
        try:message=agent.sync()
        except ValueError as e:message=str(e)
    now=datetime.now(agent.ZONE)
    data=status(now)
    receipt={'检查时间':now.isoformat(timespec='seconds'),'同步结果':message,'平台':data,
             '本轮完成':all(r['本轮归档'] and r['纳入']>0 for r in data.values())}
    if not check:
        ops.save(agent.ROOT/'采集器'/'同步记录'/f'{now:%Y-%m-%d}'/f'{now:%H%M%S-%f}.json',receipt)
    return receipt

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--check',action='store_true')
    res=run(parser.parse_args().check)
    print(json.dumps(res,ensure_ascii=False))
