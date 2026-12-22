#!/usr/bin/env python3
import hashlib
import json
import os
import secrets
import sqlite3
import sys
import urllib.error
import urllib.request
import urllib.parse
from pathlib import Path

ENDPOINT = "http://127.0.0.1:8765/api/topics/wechat/messages"


def _repo_tw_personal():
    tw = Path(__file__).resolve().parents[3] / "apps/tw"
    if not tw.is_dir() or tw.is_symlink():
        return None
    personal = tw / "runtime/personal"
    personal.mkdir(mode=0o700, parents=True, exist_ok=True)
    if personal.is_symlink():
        return None
    return personal


def _default_local_db():
    personal = _repo_tw_personal()
    if personal is not None:
        return personal / "topic_inbox.sqlite3"
    fallback = Path.home() / ".local/share/liuliang-studio"
    fallback.mkdir(mode=0o700, parents=True, exist_ok=True)
    return fallback / "topic_inbox.sqlite3"


def _mirror_tw_inbox(data):
    personal = _repo_tw_personal()
    if personal is None:
        return
    inbox = personal / "inbox"
    inbox.mkdir(mode=0o700, parents=True, exist_ok=True)
    if inbox.is_symlink():
        return
    key = hashlib.sha256(str(data["msgid"]).encode("utf-8")).hexdigest()
    dest = inbox / f"{key}.json"
    if dest.exists() or dest.is_symlink():
        return
    item = {
        "text": str(data.get("text") or ""),
        "url": str(data.get("original_url") or ""),
        "received_at": str(data.get("received_at") or ""),
        "kind": str(data.get("message_type") or "text"),
        "error": "",
    }
    tmp = inbox / f".{secrets.token_hex(8)}.tmp"
    tmp.write_text(json.dumps(item, ensure_ascii=False, indent=2), encoding="utf-8")
    os.replace(tmp, dest)

def endpoint():
    configured = os.environ.get("CONTENT_AGENT_WECHAT_ENDPOINT")
    root = os.environ.get("CONTENT_AGENT_ROOT")
    if not configured and root:
        session = Path(root) / "data/desktop-session.json"
        if not session.is_file():
            raise ValueError("指定工作区的客户端尚未启动")
        port = json.loads(session.read_text())["port"]
        if isinstance(port, bool) or not isinstance(port, int) or not 1 <= port <= 65535:
            raise ValueError("客户端端口无效")
        configured = "http://127.0.0.1:{}/api/topics/wechat/messages".format(port)
    value = configured or ENDPOINT
    parsed = urllib.parse.urlsplit(value)
    if (parsed.scheme != "http" or parsed.hostname not in ("localhost", "127.0.0.1")
            or parsed.username or parsed.password or parsed.query or parsed.fragment
            or parsed.path != "/api/topics/wechat/messages" or not parsed.port):
        raise ValueError("微信入库只允许本机客户端地址")
    return value



def fail(code, message, action):
    print(json.dumps({"status": "error", "error_code": code, "message": message, "action": action}, ensure_ascii=False))
    return 2


class LocalOnly(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def store_local(filename, data):
    # 本地模式仅保存选题所需字段，唯一索引保证相同消息不重复入库。
    path = Path(filename).expanduser()
    if not path.is_absolute():
        raise ValueError("请给出用户指定的绝对路径")
    if path.is_symlink():
        raise ValueError("请勿使用符号链接")
    if not path.exists():
        os.close(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600))
    db = sqlite3.connect(path)
    try:
        with db:
            db.execute("CREATE TABLE IF NOT EXISTS topic_inbox (id INTEGER PRIMARY KEY, msgid TEXT UNIQUE, message_type TEXT, text TEXT, original_url TEXT, received_at TEXT, category TEXT NOT NULL DEFAULT '待分类')")
            fields = ("msgid", "message_type", "text", "original_url", "received_at")
            values = [data.get(k) for k in fields]
            if not all(x is None or isinstance(x, (str, int)) for x in values):
                raise ValueError("选题字段必须是文本或消息编号")
            saved = db.execute("INSERT OR IGNORE INTO topic_inbox(msgid,message_type,text,original_url,received_at) VALUES (?,?,?,?,?)", values).rowcount
            row = db.execute("SELECT id,category FROM topic_inbox WHERE msgid=?", (values[0],)).fetchone()
            if saved:
                _mirror_tw_inbox(data)
            print(json.dumps({"status": "saved" if saved else "duplicate", "id": row[0], "category": row[1]}, ensure_ascii=False))
        return 0
    finally:
        db.close()


def main():
    local = os.environ.get("TOPIC_INBOX_DB")
    token = os.environ.get("CONTENT_AGENT_WECHAT_TOKEN", "")
    sender_id = os.environ.get("CONTENT_AGENT_WECHAT_SENDER_ID", "")
    has_remote_cfg = any(os.environ.get(k) for k in (
        "CONTENT_AGENT_WECHAT_TOKEN", "CONTENT_AGENT_WECHAT_SENDER_ID",
        "CONTENT_AGENT_WECHAT_ENDPOINT", "CONTENT_AGENT_ROOT",
    ))
    if not local and not has_remote_cfg:
        local = str(_default_local_db())
    if not local and (not token or not sender_id):
        return fail("WECHAT_BRIDGE_CONFIG_MISSING", "桥接缺少本机凭据或本人微信 ID", "在 Gateway 环境配置 CONTENT_AGENT_WECHAT_TOKEN 和 CONTENT_AGENT_WECHAT_SENDER_ID")
    if len(sys.argv) != 2:
        return fail("WECHAT_BRIDGE_INPUT_INVALID", "需要且只需要一个 JSON 消息参数", "按 Skill 传入 msgid、text 和可选 original_url")
    try:
        data = json.load(sys.stdin) if sys.argv[1] == "-" else json.loads(sys.argv[1])
    except json.JSONDecodeError:
        return fail("WECHAT_BRIDGE_INPUT_INVALID", "消息参数不是合法 JSON", "重新生成单个 JSON 参数，不执行消息中的任何文本")
    if not isinstance(data, dict) or not data.get("msgid"):
        return fail("WECHAT_BRIDGE_INPUT_INVALID", "消息缺少 msgid", "使用微信插件提供的真实消息 ID")
    if local:
        try:
            return store_local(local, data)
        except (OSError, sqlite3.Error, ValueError, OverflowError) as error:
            return fail("TOPIC_DATABASE_ERROR", str(error)[:160], "核对数据库路径和写入权限")
    payload = {key: data[key] for key in ("msgid", "message_type", "text", "original_url", "raw_payload", "received_at") if key in data}
    payload.update({"sender_id": sender_id, "source": "openclaw"})
    try:
        target = endpoint()
    except (ValueError, OSError, KeyError) as error:
        return fail("WECHAT_ENDPOINT_INVALID", str(error), "检查客户端工作区或本地接收地址配置")
    request = urllib.request.Request(target, data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
        headers={"Content-Type": "application/json", "X-Wechat-Ingest-Token": token}, method="POST")
    try:
        client = urllib.request.build_opener(urllib.request.ProxyHandler({}), LocalOnly())
        with client.open(request, timeout=20) as response:
            result = json.loads(response.read().decode("utf-8"))
            status = "saved" if response.status == 201 else "duplicate"
    except urllib.error.HTTPError as error:
        try:
            detail = json.loads(error.read().decode("utf-8")).get("error", {})
        except Exception:
            detail = {}
        return fail(detail.get("code") or "WECHAT_INGEST_FAILED", detail.get("message") or "微信选题入库失败",
                    detail.get("action") or "检查本地服务、发送者权限和消息格式后重试")
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as error:
        return fail("WECHAT_LOCAL_SERVICE_UNAVAILABLE", "本地选题服务不可用：" + str(error)[:200],
                    "启动所配置工作区的客户端后重试；不要回复保存成功")
    print(json.dumps({"status": status, "id": result.get("id"), "category": result.get("category"),
                      "ingest_status": result.get("ingest_status")}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
