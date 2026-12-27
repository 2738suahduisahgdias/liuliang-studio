#!/usr/bin/env python3
"""Run a modeling job via the local Studio API or the bundled headless engine."""
import argparse
import base64

import json
import os
from pathlib import Path

import sys
import time
import urllib.error
import urllib.request

sys.dont_write_bytecode = True
if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8')
sys.path.insert(0, str(Path(__file__).resolve().parent/'engine'))
import hy3d as engine
from model_runtime import STUDIO_STORE

ORIGIN = 'http://127.0.0.1:8765'
DESK = ORIGIN + '/library/director?view=hy3d'
API = ORIGIN + engine.PREFIX
STORE = Path.home()/'Documents/刘量 Studio/三维产品资产'

def try_lock(file):
    # Held until the file is closed, even if the process is interrupted.
    if os.name == 'nt':
        import msvcrt
        import errno
        file.seek(0)
        try:
            msvcrt.locking(file.fileno(), msvcrt.LK_NBLCK, 1)
        except OSError as exc:
            if exc.errno not in (errno.EACCES, errno.EAGAIN, errno.EDEADLK):
                raise
            raise BlockingIOError from None
    else:
        import fcntl
        fcntl.flock(file, fcntl.LOCK_EX | fcntl.LOCK_NB)


def encode(path, limit):
    path = path.expanduser()
    if not path.is_file() or not 0 < path.stat().st_size <= limit*1024**2:
        raise engine.Problem(f'需要有效文件，最大 {limit} MB。请检查 {path}')
    raw = path.read_bytes()
    if not raw or len(raw) > limit*1024**2:
        raise engine.Problem('文件内容已变更，请检查。')
    if limit == 32:
        engine.validate_glb(raw)
    return base64.b64encode(raw).decode('ascii')


def payload(args):
    data = dict(finish=args.finish, color=args.color, size=args.size, resolution=args.resolution)
    if args.command == 'reuse':
        data.update(source=args.id)
    else:
        data.update(image=encode(args.photo, 6))
        if args.mesh:
            data.update(model='local', mesh=encode(args.mesh, 32))
        else:
            data.update(model=args.cloud, submit=engine.MODELS[args.cloud])
    return data


class Studio:
    def __init__(self):
        self.client = urllib.request.build_opener(urllib.request.ProxyHandler({}),
              urllib.request.HTTPCookieProcessor(), engine.NoRedirect)
        with self.client.open(ORIGIN+'/session-bootstrap', timeout=3):
            pass
        info = self.info()
        self.csrf = info['csrf']
        self.checks = {k:info[k] for k in ('hasKey','keySource','missing')}
        self.checks['workbench'] = DESK

    def info(self):
        with self.client.open(API, timeout=8) as response:
            return json.load(response)

    def start(self, data):
        request = urllib.request.Request(API, data=json.dumps(data).encode(),
            headers={'Content-Type':'application/json','Origin':ORIGIN,'X-CSRF-Token':self.csrf})
        try:
            with self.client.open(request, timeout=90) as response:
                return json.load(response)['id']
        except urllib.error.HTTPError as err:
            if err.code == 400:
                raise engine.Problem(json.load(err)['error']) from None
            raise

    def state(self, jid):
        for job in self.info()['jobs']:
            if job['id'] == jid:
                return job
        raise engine.Problem('工作台近期记录里没有该编号。请核对编号与执行方式。')


def select_backend(args):
    engine.ROOT = args.output.expanduser().absolute() if args.output else STORE
    if args.output and args.backend == 'studio':
        raise engine.Problem('自定义目录用于独立运行。')
    if args.command in ('reuse', 'status', 'wait'):
        folder = engine.jobdir(args.id)
        if args.backend == 'auto' and (folder/'status.json').is_file():
            return None
    if args.backend == 'standalone' or args.output:
        return None
    try:
        return Studio()
    except urllib.error.URLError as exc:
        if args.backend == 'auto' and isinstance(exc.reason, ConnectionRefusedError):
            return None
        raise


def start_local(data):
    engine.ROOT.mkdir(parents=True, exist_ok=True, mode=0o700)
    with (engine.ROOT/'.model.lock').open('a+b') as lock:
        try:
            try_lock(lock)
        except BlockingIOError:
            raise engine.Problem('独立建模任务执行中，请稍后再试。')
        jid = engine.start(data)
        print('standalone', jid, file=sys.stderr, flush=True)
        while engine.active:
            time.sleep(0.5)
        return jid


def disk_state(jid):
    folder = engine.jobdir(jid)
    if not (folder/'status.json').is_file():
        raise engine.Problem('未找到独立任务，请核对编号与输出目录。')
    # A second CLI process cannot inspect the worker thread of the first.
    item = engine.read(folder/'status.json')
    if item['state'] == 'running' and (engine.ROOT/'.model.lock').exists():
        with (engine.ROOT/'.model.lock').open('a+b') as lock:
            try:
                try_lock(lock)
            except BlockingIOError:
                if (folder/'step.json').is_file():
                    item['stage'] = engine.read(folder/'step.json')['step']
                return item
    return engine.state(folder)


def execute(args):
    studio = select_backend(args)
    backend = 'studio' if studio else 'standalone'
    if args.command == 'doctor':
        if studio:
            checks = studio.checks
        else:
            source = engine.credentials()[1]
            checks = dict(hasKey=bool(source), keySource=source, missing=engine.dependencies(), directory=str(engine.ROOT))
        return dict(backend=backend, **checks)
    if args.command in ('run','reuse'):
        data = payload(args)
        if studio:
            jid = studio.start(data)
            print('studio', jid, file=sys.stderr, flush=True)
        else:
            jid = start_local(data)
    else:
        jid = args.id
    engine.jobdir(jid)
    deadline = time.monotonic()+10000
    while True:
        item = studio.state(jid) if studio else disk_state(jid)
        if args.command == 'status' or item['state'] != 'running':
            break
        if time.monotonic() >= deadline:
            raise engine.Problem('等待超时，可用 wait 加原编号继续查看。')
        time.sleep(3)
    folder = (STUDIO_STORE if studio else engine.ROOT)/jid
    item['backend'] = backend
    if studio:
        item['workbench'] = DESK
    item['files'] = {n:str(folder/n) if (folder/n).is_file() else API+'/'+jid+'/'+n
                     for n in item.get('assets',[]) if n in engine.FILES}
    return item


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--backend', choices=('auto','studio','standalone'), default='auto')
    p.add_argument('--output', type=Path, help='独立任务存储目录')
    sub = p.add_subparsers(dest='command', required=True)
    sub.add_parser('doctor')
    for command in ('run','reuse','status','wait'):
        q = sub.add_parser(command)
        if command == 'run':
            q.add_argument('photo', type=Path)
            mode = q.add_mutually_exclusive_group(required=True)
            mode.add_argument('--mesh', type=Path)
            mode.add_argument('--cloud', choices=engine.MODELS)
        else:
            q.add_argument('id')
        if command in ('run','reuse'):
            q.add_argument('--finish', default='auto', choices='auto clay metal glass matte coat rubber ceramic'.split())
            q.add_argument('--color', default='')
            q.add_argument('--size', type=int, default=200)
            q.add_argument('--resolution', type=int, default=768, choices=(768,1280,1920))
    try:
        result = execute(p.parse_args())
    except engine.Problem as exc:
        result = dict(error=str(exc))
    except (OSError, ValueError, KeyError, TypeError, AttributeError, RecursionError):
        result = dict(error='请检查附件、目录和工作台连接。提交中断时，先查原任务记录，避免重复扣费。')
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return int(bool(result.get('error') or result.get('missing') or result.get('state')=='error'))


if __name__ == '__main__':
    sys.exit(main())
