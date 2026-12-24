"""Receive-only, project-local Weixin iLink client.

Wire format follows @tencent-weixin/openclaw-weixin 2.4.10 (login-qr, api,
media-download, pic-decrypt). This module does not load the plugin, inspect
other installations, forward messages, or send acknowledgements to Weixin. Owner-only Claw
report opt-in can refresh a reply credential on the private Studio backend.
on_message(record) must durably upsert by id and return True, also on replay.
"""
import base64
import hashlib
import http.client
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import subprocess
import tempfile
import threading
import time
from datetime import datetime, timezone, timedelta
from urllib.parse import quote, urlencode, urlsplit

_BASE = 'https://ilinkai.weixin.qq.com'
_CDN = 'https://novac2c.cdn.weixin.qq.com/c2c/download'
_QR = '/ilink/bot/get_bot_qrcode?bot_type=3'
_POLL = '/ilink/bot/get_qrcode_status?'
_UPDATES = '/ilink/bot/getupdates'
_LIMIT = 100 * 1024 * 1024
_TZ = timezone(timedelta(hours=8))
_TYPES = {2: 'image', 4: 'file', 5: 'video'}
_VIDEO = {'mp4', 'mov', 'webm', 'mkv', 'avi', 'm4v'}
_IMAGE = {'png', 'jpg', 'webp', 'gif', 'heic', 'avif'}
_ID = re.compile(r'[a-f0-9]{40}')


class _Expired(Exception):
    pass


def _https(url, domain):
    if not isinstance(url, str) or not url.isascii() or re.search(r'[\x00-\x20\\\x7f]', url):
        raise ValueError('无效微信地址')
    p = urlsplit(url)
    if (p.scheme != 'https' or p.fragment or
            not re.fullmatch(r'(?:[a-z0-9-]+\.)*' + re.escape(domain) + r'(?::443)?', p.netloc)):
        raise ValueError('微信地址未通过校验')
    return p


def _base(url):
    p = _https(url, 'ilinkai.weixin.qq.com')
    if p.path not in ('', '/') or p.query:
        raise ValueError('微信服务地址未通过校验')
    return 'https://' + p.netloc


def _http(host, path, body, headers, timeout, limit):
    # Deliberately no redirects, third-party QR service, cookies or shared browser.
    conn = http.client.HTTPSConnection(host, timeout=timeout)
    try:
        conn.request('GET' if body is None else 'POST', path, body, headers)
        response = conn.getresponse()
        if response.status != 200 or (response.length is not None and response.length > limit):
            raise ValueError('微信接口未返回可用内容')
        data = response.read(limit + 1)
        if not data or len(data) > limit or response.length:
            raise ValueError('微信响应大小异常')
        return data
    finally:
        conn.close()


def _request(base, endpoint, body=None, token='', timeout=35):
    host = urlsplit(_base(base)).hostname
    if endpoint not in (_QR, _UPDATES) and not endpoint.startswith(_POLL):
        raise ValueError('仅支持微信扫码与接收')
    headers = {'iLink-App-Id': 'bot', 'iLink-App-ClientVersion': str((2 << 16) | (4 << 8) | 10)}
    if body is not None:
        headers.update({'Content-Type': 'application/json', 'AuthorizationType': 'ilink_bot_token',
                        'X-WECHAT-UIN': base64.b64encode(str(secrets.randbits(32)).encode()).decode()})
        if endpoint == _UPDATES:
            headers['Authorization'] = 'Bearer ' + token
            body = {**body, 'base_info': {'channel_version': '2.4.10', 'bot_agent': 'Tuwen/1.0'}}
        body = json.dumps(body).encode()
    return json.loads(_http(host, endpoint, body, headers, timeout, 8 * 1024 * 1024))


def _checked(response):
    if not isinstance(response, dict):
        raise ValueError('微信接口格式异常')
    if -14 in (response.get('ret'), response.get('errcode')):
        raise _Expired()
    if response.get('ret') or response.get('errcode'):
        raise ValueError('微信接口暂不可用')
    return response


def _codec(mode, data):
    node = shutil.which('node') or '/usr/local/bin/node'
    result = subprocess.run([node, str(Path(__file__).with_name('claw_codec.cjs')), mode],
                            input=data, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                            env={k:os.environ[k] for k in ('PATH','SYSTEMROOT','TEMP','TMP','USERPROFILE') if k in os.environ}, timeout=45)
    if result.returncode or not result.stdout:
        raise ValueError('本地编解码失败')
    return result.stdout


def _qr(value):
    if not isinstance(value, str) or not value or len(value) > 2300:
        raise ValueError('微信未返回可用二维码')
    png = _codec('qr', value.encode())
    return 'data:image/png;base64,' + base64.b64encode(png).decode()


def _atomic(path, data):
    if not isinstance(data, bytes):
        data = json.dumps(data, ensure_ascii=False, separators=(',', ':')).encode()
    fd, tmp = tempfile.mkstemp(dir=path.parent)
    try:
        with os.fdopen(fd, 'wb') as f:
            os.fchmod(f.fileno(), 0o600)
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, path)
    finally:
        Path(tmp).unlink(missing_ok=True)


def _load(path):
    if path.is_symlink() or not path.is_file() or path.stat().st_mode & 0o077:
        raise ValueError('请检查本项目微信接收文件的权限')
    return json.loads(path.read_bytes())


def _extension(data):
    if data.startswith(b'\xff\xd8\xff'):
        return 'jpg'
    if data.startswith(b'\x89PNG\r\n\x1a\n'):
        return 'png'
    if data.startswith((b'GIF87a', b'GIF89a')):
        return 'gif'
    if data.startswith(b'RIFF') and data[8:12] == b'WEBP':
        return 'webp'
    if data.startswith(b'RIFF') and data[8:12] == b'AVI ':
        return 'avi'
    if data[4:8] == b'ftyp':
        if data[8:12] in (b'heic', b'heix', b'mif1', b'hevc'):
            return 'heic'
        if data[8:12] == b'avif':
            return 'avif'
        if data[8:12] in (b'M4A ', b'M4B '):
            return 'm4a'
        if data[8:12] == b'M4V ':
            return 'm4v'
        return 'mov' if data[8:12] == b'qt  ' else 'mp4'
    if data.startswith(b'\x1a\x45\xdf\xa3'):
        return 'mkv' if b'matroska' in data[:128] else 'webm'
    if data.startswith(b'%PDF-'):
        return 'pdf'
    return 'bin'


def _download(part):
    # Only the original media object, never the thumbnail or a URL from chat text.
    item = part['item']
    media = item['media']
    url = media.get('full_url')
    if not url:
        param = media.get('encrypt_query_param')
        if not isinstance(param, str) or not param:
            raise ValueError('微信未提供原件地址')
        url = _CDN + '?encrypted_query_param=' + quote(param, safe='')
    p = _https(url, 'cdn.weixin.qq.com')
    if not p.path.startswith('/'):
        raise ValueError('微信原件地址无效')
    key = None
    if part['kind'] == 'image' and item.get('aeskey'):
        key = bytes.fromhex(item['aeskey'])
    elif media.get('aes_key'):
        key = base64.b64decode(media['aes_key'], validate=True)
        if len(key) == 32:
            key = bytes.fromhex(key.decode('ascii'))
    if (key is None and part['kind'] != 'image') or (key is not None and len(key) != 16):
        raise ValueError('未取得可用的原件密钥')
    data = _http(p.hostname, p.path + ('?' + p.query if p.query else ''), None, {}, 60, _LIMIT + 16)
    if key is not None:
        data = _codec('media', key + data)
    if not data or len(data) > _LIMIT:
        raise ValueError('原件大小超出接收范围')
    md5 = item.get('md5') or item.get('video_md5')
    if md5 and re.fullmatch('[a-fA-F0-9]{32}', md5) and hashlib.md5(data).hexdigest() != md5.lower():
        raise ValueError('微信原件校验失败')
    if (part['kind'] == 'file' and str(item.get('len') or '').isdigit()
            and int(item['len']) > 0 and int(item['len']) != len(data)):
        raise ValueError('文件长度校验失败')
    ext = _extension(data)
    if (part['kind'] == 'image' and ext not in _IMAGE) or (part['kind'] == 'video' and ext not in _VIDEO):
        raise ValueError('文件格式未能核实')
    return data, ext


def _record(msg, bot):
    mid = msg.get('message_id')
    if not mid or type(mid) not in (int, str):
        raise ValueError('缺少可核验的微信消息编号')
    key = hashlib.sha256((bot + '\0' + str(mid)).encode()).hexdigest()[:40]
    texts, parts = [], []
    for entry in msg.get('item_list') or []:
        kind = _TYPES.get(entry.get('type'))
        if kind:
            original = entry.get(kind + '_item') or {}
            # Keep only the temporary fields needed to retry this original.
            part = {k: original[k] for k in ('aeskey', 'md5', 'video_md5', 'len') if k in original}
            media = original.get('media') or {}
            part['media'] = {k: media[k] for k in ('encrypt_query_param', 'full_url', 'aes_key') if k in media}
            parts.append({'kind': kind, 'item': part, 'index': len(parts) + 1})
        elif entry.get('type') == 1:
            text = (entry.get('text_item') or {}).get('text')
            if isinstance(text, str):
                texts.append(text)
    text = '\n'.join(texts)
    urls = []
    for match in re.finditer(r'https?://[^\s<>“”「」《》，。！？、；【】（）]+', text, re.I):
        value = match.group().rstrip('.,;!?)\'"]')
        try:
            parsed = urlsplit(value)
            if parsed.hostname and parsed.username is None and parsed.password is None and value not in urls:
                urls.append(value)
        except ValueError:
            continue
    url = urls[0] if urls else ''
    if not parts and not text.strip():
        return None
    received = datetime.now(_TZ)
    try:
        if int(msg.get('create_time_ms') or 0) > 0:
            received = datetime.fromtimestamp(int(msg['create_time_ms']) / 1000, _TZ)
    except (ValueError, TypeError, OSError, OverflowError):
        pass
    kind = next((name for name in ('video', 'image', 'file') if any(p['kind'] == name for p in parts)),
                'link' if url else 'text')
    obj = {'id': key, 'kind': kind, 'received_at': received.isoformat(timespec='seconds'),
           'text': text, 'url': url, 'files': [], 'error': '', '_parts': parts}
    if len(urls) > 1 or (parts and urls):
        obj['links'] = urls
    return obj


def _refresh_growth_context(state):
    """Refresh the owner's reply context. No inbox data, names, or bot login token leave this client."""
    import hmac
    if not state.get('growth_opt_in') or not state.get('reply_context') or not state.get('token'):
        return
    payload = json.dumps({'at': state['context_at'], 'context': state['reply_context']}, separators=(',', ':')).encode()
    signed = hmac.new(state['token'].encode(), b'LL-GROWTH-CONTEXT-1\n'+payload, 'sha256').hexdigest()
    headers = {'Content-Type': 'application/json', 'Origin': 'https://llmseeding.cn', 'X-LL-Claw-Signature': signed}
    for delay in (0, 8, 45):
        if delay:
            time.sleep(delay)
        try:
            body = _http('llmseeding.cn', '/growth/claw-context', payload, headers, 10, 2048)
            if json.loads(body).get('ok') is True:
                return
        except Exception:
            pass



class ClawClient:
    def __init__(self, root, on_message, *, transport=None, before_download=None):
        self._callback = on_message
        self._before_download = before_download
        self._request = transport or _request
        self.root = Path(root).absolute()
        self.incoming = self.root / 'incoming'
        self._pending = self.root / 'pending'
        for folder in (self.root, self.incoming, self._pending):
            if folder.is_symlink():
                raise ValueError('微信接收目录必须为本机独立目录')
            folder.mkdir(mode=0o700, parents=True, exist_ok=True)
            folder.chmod(0o700)
        self._file = self.root / 'session.json'
        self._state = {}
        self._error = ''
        self._mode = 'disconnected'
        self._login = {}
        self._lock = threading.RLock()
        self._auth_lock = threading.Lock()
        self._write_lock = threading.Lock()
        self._stop = threading.Event()
        self._thread = None
        self._timeout = 35
        if self._file.exists():
            try:
                saved = _load(self._file)
                if saved:
                    _base(saved['base'])
                    if all(isinstance(saved[k], str) and saved[k].strip() for k in ('owner', 'bot')):
                        self._state = saved
                        if not saved.get('token'):
                            self._mode, self._error = 'expired', '微信连接已过期，请重新扫码'
                    else:
                        raise ValueError()
            except Exception:
                self._error = '本地微信连接信息不可用，请重新扫码'

    def _save(self, state):
        _atomic(self._file, state)
        self._state = state

    def status(self):
        with self._lock:
            if self._login and time.monotonic() - self._login['created'] > 300:
                self._mode, self._login, self._error = 'expired', {}, '二维码已过期，请重新获取'
            return {'status': self._mode, 'error': self._error, 'qr': self._login.get('qr', ''),
                    'received': self._state.get('received', 0),
                    'retry_count': sum(1 for _ in self._pending.glob('*.json'))}

    def _begin(self, mode):
        self._mode, self._error = mode, ''
        self._stop.set()
        self._stop = threading.Event()
        return self._stop

    def login(self):
        if not self._auth_lock.acquire(False):
            return self.status()
        try:
            with self._lock:
                if self._state.get('token'):
                    return self.start()
                if self._login and self.status()['qr']:
                    return self.status()
                event = self._begin('wait')
            try:
                r = _checked(self._request(_BASE, _QR, {'local_token_list': []}))
                if not isinstance(r.get('qrcode'), str) or not r['qrcode']:
                    raise ValueError()
                qr = _qr(r['qrcode_img_content'])
                with self._lock:
                    if not event.is_set():
                        self._login = {'key': r['qrcode'], 'qr': qr, 'base': _BASE, 'created': time.monotonic()}
            except Exception:
                with self._lock:
                    if not event.is_set():
                        self._mode, self._error = 'disconnected', '未能获取微信二维码，请稍后重试'
            return self.status()
        finally:
            self._auth_lock.release()

    def poll(self, code=''):
        if not self._auth_lock.acquire(False):
            return self.status()
        try:
            with self._lock:
                current = self.status()
                if not self._login or (self._mode == 'need_verifycode' and not code):
                    return current
                if code and (not isinstance(code, str) or not re.fullmatch(r'[0-9]{1,12}', code)):
                    return {**current, 'error': '请输入微信显示的数字'}
                query = {'qrcode': self._login['key']}
                if code:
                    query['verify_code'] = code
                base, event = self._login['base'], self._stop
            try:
                r = _checked(self._request(base, _POLL + urlencode(query)))
                with self._lock:
                    if event.is_set() or not self._login:
                        return self.status()
                    value = r.get('status')
                    self._error = ''
                    if value in ('wait', 'scaned', 'need_verifycode'):
                        self._mode = value
                        if code and value == 'need_verifycode':
                            self._error = '配对码不匹配，请核对微信显示的数字'
                    elif value == 'scaned_but_redirect':
                        self._login['base'] = _base('https://' + r['redirect_host'])
                        self._mode = 'scaned'
                    elif value == 'confirmed':
                        session = {'base': _base(r.get('baseurl') or base), 'bot': r['ilink_bot_id'],
                                   'owner': r['ilink_user_id'], 'token': r['bot_token']}
                        if not all(isinstance(s, str) and s.strip() for s in session.values()):
                            raise ValueError()
                        if self._state.get('owner') and self._state['owner'] != session['owner']:
                            raise ValueError()
                        if self._state.get('bot') == session['bot']:
                            session = {k:v for k,v in {**self._state, **session}.items() if k not in ('reply_context','context_at')}
                        self._save(session)
                        self._login = {}
                        return self.start()
                    else:
                        messages = {'expired': '二维码已过期，请重新获取',
                                    'verify_code_blocked': '配对码已锁定，请稍后重新扫码',
                                    'binded_redirect': '微信未为本项目签发新凭据，请选择独立的 Claw 连接'}
                        self._mode = 'expired' if value == 'expired' else 'disconnected'
                        self._error = messages.get(value, '微信未确认连接，请重新扫码')
                        self._login = {}
            except TimeoutError:
                pass
            except Exception:
                with self._lock:
                    if not event.is_set():
                        self._error = '微信扫码结果未能核对，请检查网络和扫码账号'
            return self.status()
        finally:
            self._auth_lock.release()

    def start(self):
        with self._lock:
            if not self._state.get('token') or (self._mode == 'connected' and self._thread and self._thread.is_alive()):
                return self.status()
            event = self._begin('connected')
            self._thread = threading.Thread(target=self._run, args=(event,), name='tuwen-claw', daemon=True)
            self._thread.start()
            return self.status()

    def stop(self):
        with self._lock:
            self._stop.set()
            self._mode, self._error, self._login = 'disconnected', '', {}
            return self.status()

    def disconnect(self):
        """本机解除接收，保留曾经入库的选题与原件，不操作任何远端机器人。"""
        with self._lock:
            self.stop()
            self._save({})
            return self.status()

    def _deliver(self, raw, event, retry=False):
        key = raw['id']
        pending = self._pending / (key + '.json')
        record = {k: v for k, v in raw.items() if not k.startswith('_')}
        record['error'] = ''
        missing, files = [], dict(raw.get('_saved', {}))
        if self._before_download and raw['_parts'] and not retry:
            with self._lock:
                if event.is_set():
                    return False
                _atomic(pending, {**record, '_parts': raw['_parts'], '_saved': files,
                                  '_owner': self._state['owner']})
                if self._before_download(record) is not True:
                    raise ValueError('选题库尚未确认记录')
        for part in raw['_parts']:
            if event.is_set():
                return False
            i = str(part['index'])
            try:
                data, ext = _download(part)
            except Exception:
                missing.append(part)
                continue
            if event.is_set():
                return False
            path = self.incoming / f'{key}-{i}.{ext}'
            _atomic(path, data)
            files[i] = str(path)
        record['files'] = [files[i] for i in sorted(files, key=int)]
        # Images and videos shared as original files arrive as type 4. Trust the
        # file signature, never the sender-provided filename, for classification.
        if record['kind'] == 'file' and files:
            extensions = {Path(name).suffix[1:] for name in files.values()}
            if extensions & _VIDEO:
                record['kind'] = 'video'
            elif extensions & _IMAGE:
                record['kind'] = 'image'
        if missing:
            record['error'] = '微信有 ' + str(len(missing)) + ' 个原件未下载，可重试或重新发送原件'
        with self._lock:
            if event.is_set():
                return False
            if missing:
                # Save only the failed media descriptors, never expose them through the callback.
                _atomic(pending, {**record, 'kind': raw['kind'], '_parts': missing, '_saved': files,
                                  '_owner': self._state['owner']})
            if self._callback(record) is not True:
                raise ValueError('选题库尚未确认保存')
            if not missing:
                pending.unlink(missing_ok=True)
            if not retry:
                self._save({**self._state, 'received': self._state.get('received', 0) + 1,
                            'recent': (self._state.get('recent', []) + [key])[-512:]})
            return not missing

    def retry(self, message_id):
        if not isinstance(message_id, str) or not _ID.fullmatch(message_id):
            raise ValueError('请核对微信选题编号')
        with self._write_lock:
            try:
                raw = _load(self._pending / (message_id + '.json'))
                with self._lock:
                    if (raw['id'] != message_id or not self._state.get('token')
                            or self._mode != 'connected' or raw['_owner'] != self._state.get('owner')):
                        raise ValueError()
                    event = self._stop
                ok = self._deliver(raw, event, retry=True)
            except Exception:
                raise ValueError('请确认微信已连接且此选题有待重试的原件') from None
            if not ok:
                raise ValueError('部分原件仍无法取得，请稍后重试或在微信中重发原件')
            return self.status()

    def _receive(self, event):
        with self._lock:
            state = self._state
        response = _checked(self._request(state['base'], _UPDATES,
                            {'get_updates_buf': state.get('cursor', '')}, state['token'], timeout=self._timeout))
        if event.is_set():
            return
        timeout = response.get('longpolling_timeout_ms')
        if type(timeout) is int and timeout > 0:
            self._timeout = min(120, max(35, timeout / 1000 + 5))
        messages = response.get('msgs', [])
        if not isinstance(messages, list):
            raise ValueError('微信消息格式无法确认')
        with self._write_lock:
            for msg in messages:
                if event.is_set():
                    return
                if (msg.get('from_user_id') != state['owner'] or msg.get('message_type') != 1
                        or msg.get('group_id') or msg.get('room_id') or msg.get('delete_time_ms')
                        or msg.get('to_user_id') not in (None, '', state['bot'])):
                    continue
                # Save the reply token only for the already verified owner DM.
                # Keep it in the existing private bot session, never in a topic or public API.
                context = msg.get('context_token')
                items = msg.get('item_list') or []
                opt_in = len(items)==1 and items[0].get('type')==1 and str((items[0].get('text_item') or {}).get('text') or '').strip()=='接收日报'
                if isinstance(context, str) and 0 < len(context) <= 2048 and context.isascii() and context.isprintable() and (opt_in or state.get('growth_opt_in')):
                    with self._lock:
                        if event.is_set() or self._state.get('bot') != state['bot']:
                            return
                        self._save({**self._state, 'reply_context': context, 'context_at': int(time.time()*1000), 'growth_opt_in': True})
                        current = self._state
                    if self._request is _request:
                        threading.Thread(target=_refresh_growth_context, args=(current,), daemon=True, name='studio-claw-refresh').start()
                    if opt_in:
                        continue
                raw = _record(msg, state['bot'])
                if raw and raw['id'] not in self._state.get('recent', []):
                    self._deliver(raw, event)
            with self._lock:
                if event.is_set():
                    return
                cursor = response.get('get_updates_buf')
                if cursor and isinstance(cursor, str) and cursor != self._state.get('cursor'):
                    self._save({**self._state, 'cursor': cursor})
                self._error = ''

    def _run(self, event):
        errors = 0
        while not event.is_set():
            delay = 0.25
            try:
                self._receive(event)
                errors = 0
            except _Expired:
                with self._lock:
                    if not event.is_set():
                        self._mode, self._error = 'expired', '微信连接已过期，请重新扫码'
                        event.set()
                        self._save({k: v for k, v in self._state.items() if k != 'token'})
                return
            except TimeoutError:
                pass  # No messages during a long poll.
            except Exception:
                with self._lock:
                    if not event.is_set():
                        self._error = '微信接收或选题保存暂未成功，保留当前进度并自动重试'
                errors += 1
                delay = min(30, 2 * min(errors, 15))
            event.wait(delay)
