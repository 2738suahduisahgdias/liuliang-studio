"""Local stdio MCP server for the workbench field dictionary and interface catalogue."""
import json
import sys
from pathlib import Path


def load_catalog():
    path = Path(__file__).resolve().parent / 'docs' / 'developer' / 'radar-catalog.json'
    return json.loads(path.read_text(encoding='utf-8'))


def tools(catalog):
    groups = list(dict.fromkeys(row['group'] for row in catalog['interfaces']))
    options = {
        'describe_data': {'section': {'type': 'string', 'enum': list(catalog['sections'])},
                          'field': {'type': 'string', 'minLength': 1}},
        'describe_interfaces': {'group': {'type': 'string', 'enum': groups}},
    }
    return [{'name': r['name'], 'description': r['title'] + '。' + r['inputs'],
             'inputSchema': {'type': 'object', 'properties': options[r['name']], 'additionalProperties': False},
             'annotations': {'readOnlyHint': True}}
            for r in catalog['interfaces'] if r['group'] == '当前 MCP']


def call_tool(catalog, tool, args):
    properties = tool['inputSchema']['properties']
    if not isinstance(args, dict) or args.keys() - properties.keys():
        raise ValueError('工具参数无效，请核对工具清单。')
    for key, value in args.items():
        spec = properties[key]
        if not isinstance(value, str) or not value.strip() or ('enum' in spec and value not in spec['enum']):
            raise ValueError('参数值无效：' + key)
    if tool['name'] == 'describe_interfaces':
        return {'interfaces': [row for row in catalog['interfaces'] if args.get('group', row['group']) == row['group']]}
    sections = {}
    for key, section in catalog['sections'].items():
        if args.get('section', key) != key:
            continue
        rows = [r for r in section['fields'] if args.get('field', r['key']) == r['key']]
        if rows:
            sections[key] = {**section, 'fields': rows}
    return {'catalog_version': catalog['version'], 'sections': sections}


VERSIONS = ('2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05')


def rpc_error(code, message):
    return {'error': {'code': code, 'message': message}}


def dispatch(method, params, catalog, available):
    if not isinstance(params, dict):
        return rpc_error(-32602, 'params must be an object')
    if method == 'initialize':
        version = params.get('protocolVersion')
        return {'result': {'protocolVersion': version if version in VERSIONS else VERSIONS[0],
                           'capabilities': {'tools': {}}, 'serverInfo': {'name': 'radar-catalog', 'version': '1.0'}}}
    if method == 'ping':
        return {'result': {}}
    if method == 'tools/list':
        return {'result': {'tools': list(available.values())}}
    if method == 'tools/call':
        name = params.get('name')
        if not isinstance(name, str) or name not in available:
            return rpc_error(-32602, '未知工具。请通过 tools/list 查看本次可调用的工具。')
        try:
            data = call_tool(catalog, available[name], params.get('arguments', {}))
        except ValueError as error:
            return rpc_error(-32602, str(error))
        return {'result': {'content': [{'type': 'text', 'text': json.dumps(data, ensure_ascii=False)}]}}
    return rpc_error(-32601, 'Method not found')


def main():
    catalog = load_catalog()
    available = {tool['name']: tool for tool in tools(catalog)}
    for line in sys.stdin.buffer:
        request_id = None
        try:
            msg = json.loads(line)
        except (ValueError, UnicodeError):
            out = rpc_error(-32700, 'Parse error')
        else:
            if not isinstance(msg, dict) or msg.get('jsonrpc') != '2.0' or not isinstance(msg.get('method'), str):
                out = rpc_error(-32600, 'Invalid request')
            elif 'id' not in msg:
                continue
            else:
                request_id = msg['id']
                out = dispatch(msg['method'], msg.get('params', {}), catalog, available)
        reply = {'jsonrpc': '2.0', 'id': request_id, **out}
        sys.stdout.buffer.write(json.dumps(reply, ensure_ascii=False).encode('utf-8') + b'\n')
        sys.stdout.buffer.flush()


if __name__ == '__main__':
    main()
