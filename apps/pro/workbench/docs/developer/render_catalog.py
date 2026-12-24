"""Render GitHub references from the same catalogue used by the stdio server."""
import argparse
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent


def table(headings, rows):
    def line(values):
        return '| ' + ' | '.join(str(v).replace('|', r'\|').replace('\n', '<br>') for v in values) + ' |'
    return '\n'.join([line(headings), line(['---'] * len(headings)), *(line(row) for row in rows)])


def render(catalog):
    source = '[机器可读清单](radar-catalog.json)'
    fields = ['# 可采集数据字段字典', '按数据对象查找字段。表格同时说明网页可读值、本地关联和派生值。判断是否实际读取，请核对每个字段的来源和缺失规则。']
    for group in catalog['sections'].values():
        fields.extend(['## ' + group['title'], '工作台入口为「' + group['view'] + '」。',
                       table(['字段', '含义', '来源', '采集或生成入口', '缺失表现'],
                             (['`' + f['key'] + '`', f['name'], f['source'], f['action'], f['missing']]
                              for f in group['fields']))])
    fields.append(source + ' · [MCP 与执行接口](mcp-interfaces.md)')
    interfaces = ['# MCP 与执行接口', '## 连接本机服务',
                  '在 MCP 客户端选择 stdio。命令填写 Python 3 可执行文件，参数填写专业版源码根目录中 `radar_mcp.py` 的绝对路径。连接后调用 `tools/list` 查看当前可用工具。',
                  '通过 `tools/call` 查询某个字段的参数示例：',
                  '```json\n{"name":"describe_data","arguments":{"section":"comment","field":"comment_region"}}\n```',
                  '调用 `describe_interfaces` 可读取完整目录或按 group 筛选。这个服务提供字段与接口说明。浏览器执行任务、内部桥接和专用下载工具的可用范围见下表，标为“设计待实现”的接口仅供规划。']
    for group in dict.fromkeys(i['group'] for i in catalog['interfaces']):
        items = [i for i in catalog['interfaces'] if i['group'] == group]
        interfaces.extend(['## ' + group + '（' + str(len(items)) + '）',
                           table(['接口', '用途', '输入', '返回', '开放状态', '实现位置'],
                                 (['`' + i['name'] + '`', i['title'], i['inputs'], i['outputs'], i['status'], i['implementation']]
                                  for i in items))])
    interfaces.append(source + ' · [可采集数据字段字典](data-fields.md)')
    return {name: '\n\n'.join(blocks) + '\n' for name, blocks in
            [('data-fields.md', fields), ('mcp-interfaces.md', interfaces)]}


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--check', action='store_true')
    args = parser.parse_args()
    catalog = json.loads((ROOT / 'radar-catalog.json').read_text(encoding='utf-8'))
    for name, body in render(catalog).items():
        path = ROOT / name
        if args.check:
            if not path.exists() or path.read_text(encoding='utf-8') != body:
                raise SystemExit('请重新生成 ' + name)
        else:
            path.write_text(body, encoding='utf-8')
