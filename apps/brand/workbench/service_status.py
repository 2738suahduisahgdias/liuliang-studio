import json
from pathlib import Path
from service_launcher import healthy,ROOT
print('品牌雷达：'+('正常运行 http://127.0.0.1:8794/' if healthy() else '点击“启动品牌雷达”恢复服务'))
p=ROOT/'data/logs/service-events.jsonl'
if p.exists():
 for line in p.read_text().splitlines()[-8:]:
  x=json.loads(line);print(x['time'],x['event'],'退出码',x.get('exit_code','—'),'信号',x.get('signal','—'),'重启间隔',x.get('restart_in_seconds','—'))
print('程序日志：',ROOT/'data/logs/server.log')
