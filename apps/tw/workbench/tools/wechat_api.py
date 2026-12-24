"""微信公众号官方 API。网页不接触密钥，账户由 AppID 确定，ACCOUNT 仅是本机名称。

https://developers.weixin.qq.com/doc/subscription/api/
  wedata/news/api_getarticletotaldetail.html
  public/api_freepublish_submit.html
  public/api_freepublish_get.html
  draftbox/draftmanage/api_draft_add.html
  draftbox/draftmanage/api_getdraft.html
  material/permanent/api_addmaterial.html

submit 提交长文，submit_newspic 提交贴图。两者都会上传永久素材、新建草稿并
申请公开发表，不触发群发。调用方须先持久化防重占位，未拿到确定回执时不要重提。
"""
import html
import http.client
import json
import os
import re
import secrets
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlencode, urlsplit

_CONFIG = ("TW_WX_APPID", "TW_WX_SECRET", "TW_WX_ACCOUNT")
_MATERIAL = "/cgi-bin/material/add_material"
_DRAFT = "/cgi-bin/draft/add"
_GET_DRAFT = "/cgi-bin/draft/get"
_SUBMIT = "/cgi-bin/freepublish/submit"
_STATUS = "/cgi-bin/freepublish/get"
_DATA = "/datacube/getarticletotaldetail"
_ERRORS = {
    40001: "检查 AppSecret 或调用凭证",
    40013: "检查 AppID",
    40014: "调用凭证无效",
    40125: "检查 AppSecret",
    40164: "服务器出口地址不在微信 IP 白名单内",
    42001: "调用凭证已过期",
    45009: "接口调用达到日限额",
    45011: "接口调用过于频繁",
    48001: "微信未授予该接口权限，请检查主体认证与接口权限",
    53503: "草稿未通过微信发表检查，请到公众号后台查看",
    53504: "微信要求在公众平台官网使用该草稿",
    53505: "微信要求在公众平台官网手动保存该草稿后再发表",
}


class WeChatError(RuntimeError):
    """可展示给用户的消息，不含微信响应原文、URL 或密钥。"""


class _Unknown(WeChatError):
    """请求可能已被接受，禁止重发。"""


def configured():
    return all(os.environ.get(key, "").strip() for key in _CONFIG)


def _post(path, payload, token=None, *, image_type=None):
    """仅向官方主机发送 POST，不跟随重定向，不自动重试写入。"""
    query = {"access_token": token} if token else {}
    if image_type:
        query["type"] = "image"
        boundary = secrets.token_hex(24)
        mime = "multipart/form-data; boundary=" + boundary
        data = (f'--{boundary}\r\nContent-Disposition: form-data; name="media"; '
                f'filename="cover.{image_type}"\r\nContent-Type: image/{image_type}\r\n\r\n'
                ).encode("ascii") + payload + f"\r\n--{boundary}--\r\n".encode("ascii")
    else:
        data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        mime = "application/json; charset=utf-8"
    target = path + ("?" + urlencode(query) if query else "")
    conn = http.client.HTTPSConnection("api.weixin.qq.com", timeout=20)
    try:
        conn.request("POST", target, data, {"Content-Type": mime})
        response = conn.getresponse()
        if response.status != 200:
            raise _Unknown(f"微信接口 HTTP {response.status}，未取得有效回执")
        obj = json.loads(response.read(8 * 1024 * 1024).decode("utf-8"))
    except (OSError, ValueError, http.client.HTTPException, RecursionError):
        raise _Unknown("微信接口连接异常或回执无法解析") from None
    finally:
        conn.close()
    if not isinstance(obj, dict):
        raise _Unknown("微信接口回执格式异常")
    code = obj.get("errcode", 0)
    if type(code) is not int:
        raise _Unknown("微信接口错误码无法识别")
    if code:
        message = _ERRORS.get(code, "微信接口返回异常")
        raise WeChatError(f"{message}（微信错误码 {code}）")
    return obj


def _auth():
    if not configured():
        raise WeChatError("请在本机配置 TW_WX_APPID、TW_WX_SECRET 和 TW_WX_ACCOUNT")
    appid, secret, account = (os.environ[key].strip() for key in _CONFIG)
    result = _post("/cgi-bin/stable_token", {
        "grant_type": "client_credential", "appid": appid, "secret": secret, "force_refresh": False,
    })
    token = result.get("access_token")
    if not isinstance(token, str) or not token:
        raise WeChatError("微信未返回有效调用凭证")
    return token, account


def _article_url(raw):
    if not isinstance(raw, str) or not raw.isascii() or any(ord(c) < 33 for c in raw):
        return ""
    try:
        u = urlsplit(raw)
    except ValueError:
        return ""
    if u.netloc != "mp.weixin.qq.com" or u.scheme not in ("http", "https"):
        return ""
    if not (re.fullmatch(r"/s/[A-Za-z0-9_-]+", u.path) or (u.path == "/s" and u.query)):
        return ""
    return u._replace(scheme="https").geturl()


def _metric(value):
    return value if type(value) is int and value >= 0 else None


def _row(article, day, today, account):
    if not isinstance(article, dict) or article.get("ref_date") != day.isoformat():
        raise WeChatError("微信返回的发表日期与查询日期不一致，未导入")
    title, msgid = article.get("title"), article.get("msgid")
    if not isinstance(title, str) or not title.strip() or not isinstance(msgid, str) or not msgid:
        raise WeChatError("微信数据缺少标题或消息编号，未导入")
    details = article.get("detail_list")
    if not isinstance(details, list):
        raise WeChatError("微信未返回可核验的统计明细")
    by_day = {}
    for entry in details:
        try:
            stat = date.fromisoformat(entry["stat_date"])
        except (TypeError, KeyError, ValueError):
            raise WeChatError("微信统计日期格式异常，未导入") from None
        if stat >= today or not 0 <= (stat - day).days < 30 or stat in by_day:
            raise WeChatError("微信统计日期重复或超出统计窗口，未导入")
        by_day[stat] = entry
    # A verified publication can appear before its reader count. Retain its
    # identity separately, and let the backfill retry that day for measurements.
    kind = article.get("article_type")
    latest = max(by_day, default=None)
    values = by_day.get(latest, {})
    if values.get("read_user") is None and kind in ("news", "newspic"):
        return {
            "platform": "wx", "account": account, "title": title, "msgid": msgid,
            "type": "贴图" if kind == "newspic" else "长文", "publicationOnly": True,
            "date": day.isoformat(), "asof": today.isoformat(),
            "url": _article_url(article.get("content_url")) or None,
            "source": "微信公众平台 · 发表记录（暂无阅读统计）",
            **dict.fromkeys(("views", "shares", "likes", "saves", "comments", "followers", "exposure", "ctr")),
        }
    if not latest:
        return None
    # 统计接口的 publish_type 只代表有无通知。缺少明确形态时保留未知。
    return {
        "platform": "wx", "account": account, "title": title, "msgid": msgid,
        "type": "长文" if kind == "news" else "贴图" if kind == "newspic" else None,
        "date": day.isoformat(), "asof": latest.isoformat(),
        "url": _article_url(article.get("content_url")) or None,
        "source": "微信公众平台 · 发表内容详细数据（阅读人数）",
        "views": _metric(values.get("read_user")), "shares": _metric(values.get("share_user")),
        "likes": _metric(values.get("like_user")), "saves": _metric(values.get("collection_user")),
        "comments": _metric(values.get("comment_count")), "followers": _metric(values.get("read_subscribe_user")),
        "exposure": None, "ctr": None,
    }


def sync(days=7):
    """获取截至昨日、近 days 天发表的文章，整批成功才返回。"""
    today = datetime.now(timezone(timedelta(hours=8))).date()
    if type(days) is not int or not 1 <= days <= (today - date(2025, 11, 1)).days:
        raise WeChatError("查询天数应为正整数，且起始日期不得早于 2025-11-01")
    token, account = _auth()
    notes = ["微信每篇取发表日起最多 30 天内的最新累计快照。阅读、分享、收藏、拇指赞及阅读后关注按人数计，留言按条数计。"]
    posts = []
    seen = set()
    for offset in range(1, days + 1):
        day = today - timedelta(days=offset)
        payload = {"begin_date": day.isoformat(), "end_date": day.isoformat()}
        response = _post(_DATA, payload, token)
        if response.get("is_delay"):
            notes.append(f"{day} 发表文章的微信数据有延迟，按实际统计日展示")
        if not isinstance(response.get("list"), list):
            raise WeChatError("微信数据缺少文章列表，未导入")
        for article in response["list"]:
            row = _row(article, day, today, account)
            if row is None:
                notes.append(f"{day} 有文章暂未返回统计明细，已跳过")
            elif row["msgid"] in seen:
                raise WeChatError("微信返回重复的消息编号，未导入")
            else:
                posts.append(row)
                seen.add(row["msgid"])
    return {"posts": posts, "daily": [], "notes": notes}


def _result(state, detail, pid="", url=""):
    return {"state": state, "id": pid, "url": url, "detail": detail}


def _cover(path, label="封面"):
    limit = 10 * 1024 * 1024
    try:
        file = Path(path)
        if not file.is_file() or file.is_symlink():
            raise WeChatError(f"请使用本机{label}图片文件")
        with file.open("rb") as stream:
            data = stream.read(limit + 1)
    except (ValueError, OSError, TypeError):
        raise WeChatError(f"{label}文件读取失败") from None
    if len(data) > limit:
        raise WeChatError(f"{label}大小超过 10 MB")
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return data, "png"
    if data.startswith(b"\xff\xd8\xff"):
        return data, "jpeg"
    raise WeChatError(f"{label}须为 PNG 或 JPEG 文件")


def _check_quota(token, *, newspic_count=0):
    # 剩余额度只是预检。各 API 另行鉴权，未授权的错误由 _post 明确返回。
    paths = (_SUBMIT, _STATUS, _DRAFT, _MATERIAL) + ((_GET_DRAFT,) if newspic_count else ())
    for path in paths:
        result = _post("/cgi-bin/openapi/quota/get", {"cgi_path": path}, token)
        quota = result.get("quota")
        required = max(1, newspic_count) if path == _MATERIAL else 1
        if not isinstance(quota, dict) or (_metric(quota.get("remain")) or 0) < required:
            raise WeChatError(f"无法确认 {path} 有可用额度，未上传")


def _media(result):
    key = result.get("media_id")
    if not isinstance(key, str) or not key:
        raise _Unknown("微信未返回素材或草稿编号")
    return key


def _publish_id(value):
    return str(value) if re.fullmatch(r"[0-9]{1,30}", str(value)) else ""


def _publish_draft(token, draft_id, kind=""):
    """微信两种形态共用同一套异步发表接口，提交成功仅表示受理。"""
    try:
        reply = _post(_SUBMIT, {"media_id": draft_id}, token)
        pid = _publish_id(reply.get("publish_id"))
        if not pid:
            raise _Unknown("微信未返回有效发表任务编号")
        return _result("pending", f"微信已受理{kind}，等待发表结果", pid)
    except _Unknown as exc:
        return _result("pending", f"{exc}。请在公众号发表记录中核对，勿重复提交")
    except WeChatError as exc:
        return _result("failed", f"提交{kind}发表未完成。{exc}")


def submit(title, body, cover_path):
    """正文为纯文本。只提交单篇，调用后必须以 status 核实最终状态。"""
    if not isinstance(title, str) or not title.strip() or len(title) > 32 or len(title.splitlines()) != 1:
        return _result("failed", "公众号标题须为一行，长度 1–32 字")
    if not isinstance(body, str) or not body.strip():
        return _result("failed", "正文不能为空")
    # 与本地预览按相同的段落和换行排版，保留预览中的文字，禁止注入 HTML。
    content = "".join("<p>" + html.escape(p).replace("\n", "<br>") + "</p>"
                      for p in body.split("\n\n"))
    if len(content) >= 20000:
        return _result("failed", "转为微信图文格式后正文须少于 2 万字符")
    stage = "准备封面"
    try:
        cover, image_type = _cover(cover_path)
        stage = "获取接口凭证"
        token, _ = _auth()
        stage = "核对接口额度"
        _check_quota(token)
        stage = "上传封面"
        media = _media(_post(_MATERIAL, cover, token, image_type=image_type))
        stage = "创建草稿"
        draft = {"title": title, "article_type": "news", "content": content, "thumb_media_id": media}
        draft_id = _media(_post(_DRAFT, {"articles": [draft]}, token))
        return _publish_draft(token, draft_id)
    except WeChatError as exc:
        return _result("failed", f"{stage}未完成。{exc}")


def _verify_newspic(token, draft_id, expected):
    """提交前回读草稿，确保微信保存的形态、文字、首图和图片次序均符合原稿。"""
    items = _post(_GET_DRAFT, {"media_id": draft_id}, token).get("news_item")
    if not isinstance(items, list) or len(items) != 1 or not isinstance(items[0], dict):
        raise WeChatError("未能核对单篇贴图草稿")
    item = items[0]
    if item.get("article_type") != "newspic":
        raise WeChatError("微信返回的草稿未确认为贴图")
    if item.get("title") != expected["title"] or item.get("content") != expected["content"]:
        raise WeChatError("微信草稿的标题或正文与原稿不符")
    info = item.get("image_info")
    pictures = info.get("image_list") if isinstance(info, dict) else None
    if not isinstance(pictures, list) or not all(isinstance(p, dict) for p in pictures):
        raise WeChatError("微信草稿未返回贴图列表")
    actual = [pic.get("image_media_id") for pic in pictures]
    if actual != [pic["image_media_id"] for pic in expected["image_info"]["image_list"]]:
        raise WeChatError("微信草稿的图片、首图或次序与原稿不符")


def submit_newspic(title, body, image_paths):
    """按给定顺序上传并提交单篇贴图，首张即封面。用 status(id) 核验最终结果。"""
    if not isinstance(title, str) or not title.strip() or len(title) > 32 or title.splitlines() != [title]:
        return _result("failed", "公众号贴图标题须为一行，长度 1–32 字")
    if not isinstance(body, str) or not body.strip() or re.search(r"</?[a-zA-Z][^>]*>", body):
        return _result("failed", "公众号贴图正文须为非空纯文本")
    if not isinstance(image_paths, (list, tuple)) or not 1 <= len(image_paths) <= 20:
        return _result("failed", "请按展示顺序提供 1–20 张公众号贴图，首图即封面")
    stage = "检查贴图"
    try:
        # 整组验证后才开始写入，避免中途发现缺图仍在平台产生残缺素材。
        pictures = []
        for i, path in enumerate(image_paths, start=1):
            stage = f"检查第 {i} 张贴图"
            pictures.append(_cover(path, "贴图"))
        stage = "获取接口凭证"
        token, _ = _auth()
        stage = "核对贴图接口额度"
        _check_quota(token, newspic_count=len(pictures))
        ordered = []
        for i, (data, image_type) in enumerate(pictures, start=1):
            stage = f"上传第 {i} 张贴图"
            media = _media(_post(_MATERIAL, data, token, image_type=image_type))
            ordered.append({"image_media_id": media})
        draft = {"article_type": "newspic", "title": title, "content": body,
                 "image_info": {"image_list": ordered}}
        stage = "创建贴图草稿"
        draft_id = _media(_post(_DRAFT, {"articles": [draft]}, token))
        stage = "核对贴图草稿"
        _verify_newspic(token, draft_id, draft)
        return _publish_draft(token, draft_id, "贴图")
    except WeChatError as exc:
        return _result("failed", f"{stage}未完成。{exc}。未提交发表")


def status(publish_id):
    """非终态和无法确定结果的情况统一返回 pending，以免被误判为可重试。"""
    pid = _publish_id(publish_id)
    if not pid:
        return _result("pending", "缺少有效任务编号，请到公众号发表记录中核对")
    try:
        token, _ = _auth()
        reply = _post(_STATUS, {"publish_id": pid}, token)
    except WeChatError as exc:
        return _result("pending", f"无法核实发表结果。{exc}", pid)
    code = reply.get("publish_status")
    if _publish_id(reply.get("publish_id")) != pid or type(code) is not int:
        return _result("pending", "任务编号或发表状态无法核实，请勿重提", pid)
    if code == 0:
        detail = reply.get("article_detail")
        items = detail.get("item") if isinstance(detail, dict) else None
        if isinstance(items, list) and len(items) == 1 and isinstance(items[0], dict):
            url = _article_url(items[0].get("article_url"))
            if url:
                return _result("published", "微信已确认公开发表，未群发", pid, url)
        return _result("pending", "微信显示成功，尚缺可核对的单篇永久链接，勿重提", pid)
    reasons = {2: "原创校验失败", 3: "发表失败", 4: "平台审核未通过", 5: "已被用户删除", 6: "已被系统封禁"}
    if code in reasons:
        return _result("failed", reasons[code], pid)
    return _result("pending", "微信发表处理中" if code == 1 else "未知发表状态，请勿重提", pid)
