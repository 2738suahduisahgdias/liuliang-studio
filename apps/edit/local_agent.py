"""Single-purpose technical advice via the user's local video-understanding CLI or API.

Only fixed guidance and scalar statistics cross the inference boundary. No asset,
transcript, filename, user prompt or arbitrary text is passed. An unavailable
agent is reported as such. The actual media tools run separately.
"""
import hashlib
import importlib.util
import json
import math
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import time
import urllib.error
import urllib.request

_HOME = Path.home()
_EXE = Path(shutil.which("codex") or _HOME / ".local/bin/codex")
_SKILLS = Path(os.environ.get('LIULIANG_SKILLS') or Path(__file__).resolve().parents[2] / 'skills')


def _load_av_reader():
    spec = importlib.util.spec_from_file_location('_ll_av_reader_local', Path(__file__).resolve().with_name('ll_av_reader.py'))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


_READER = _load_av_reader()

_ROLES = {
    "liuliang-koubo-edit": (
        ("原话决定时长", "原速连听各接缝"),
        "口播主剪。原话定时长，检查给出的剪点、映射覆盖与保留原声的要求。原片长于净剪、删除或重复取段均可。"),
    "liuliang-film": (
        ("主助手是总导演", "导演与动效素材库选材与网站交接"),
        "电影制作。只在授权层内制作画面，遵循主剪声画时基。导演与动效素材库提供选型参考，有条件的镜头才需叠加。"),
    "liuliang-review": (
        ("原件只读", "后台播过、波形正常"),
        "独立技术审片。检查报告中明确给出的技术结果和锁定条件。改画保声时允许画面变化。技术检查不能证明观感或声音质量。"),
}
_SCHEMA = {
    "type": "object",
    "properties": {"decision": {"type": "string", "enum": ["proceed", "hold"]},
                   "summary": {"type": "string"}},
    "required": ["decision", "summary"], "additionalProperties": False,
}
_FLAGS = ("apps", "plugins", "hooks", "shell_tool", "multi_agent", "multi_agent_v2",
          "browser_use", "computer_use", "in_app_browser", "in_app_local_automation",
          "memories", "view_image", "image_generation", "code_mode", "goals",
          "skill_mcp_dependency_install", "runtime_agent_instances", "remote_control",
          "enable_mcp_apps", "host_skills_read")


def provider_info():
    return _READER.provider_status()


def _stats(data):
    if type(data) is not dict or not 1 <= len(data) <= 48:
        raise ValueError
    for key, value in data.items():
        if type(key) is not str or not re.fullmatch(r"[a-zA-Z][a-zA-Z0-9_]{0,47}", key):
            raise ValueError
        if type(value) not in (bool, int, float) or abs(value) > 10**15 or not math.isfinite(value):
            raise ValueError
    return json.dumps(data, separators=(",", ":"), allow_nan=False, sort_keys=True)


def _message(role, context):
    tests, summary = _ROLES[role]
    raw = (_SKILLS / role / "SKILL.md").read_bytes()
    text = raw.decode("utf-8")
    if ("name: " + role + "\n") not in text or not all(s in text for s in tests):
        raise ValueError
    # Fixed summaries above match these versions' rules. Never send the installed
    # markdown directly: it may contain local paths or user-specific details.
    prompt = ("你只给出一次数值条件复核。不要调用工具、读文件、执行命令、发消息、访问网络或委派。"
              "岗位规则摘要：" + summary +
              "只判断下列已测数字能否继续。未提供的指标不作为阻断原因。"
              "仅在明确矛盾、检测报告失败、明确要求保留的轨道不一致时选 hold，否则选 proceed。"
              "summary 用简体中文一句话指出数据证据。不能声称看过画面、听过声音、已获批准或已交付。"
              "只按指定 JSON 格式回答。统计值：" + _stats(context))
    return prompt, hashlib.sha256(raw).hexdigest()


def _parse(out, result):
    usage = []
    reply = None
    tool = False
    for line in out.splitlines():
        if not line.startswith("{"):
            continue
        event = json.loads(line)
        kind = event.get("type")
        model = event.get("model")
        if type(model) is str and re.fullmatch(r'[a-zA-Z0-9._-]{1,70}', model):
            result['model'] = model
        if kind == "turn.completed":
            data = event.get("usage") or {}
            if type(data.get("input_tokens")) is int and type(data.get("output_tokens")) is int:
                usage.append({k: v for k, v in data.items() if k.endswith("_tokens") and type(v) is int})
        if kind in ("item.started", "item.completed"):
            item = event.get("item") or {}
            if item.get("type") == "agent_message" and kind == "item.completed":
                reply = item.get("text")
            if item.get("type") in ("command_execution", "file_change", "mcp_tool_call", "web_search", "collab_tool_call", "tool_call"):
                tool = True
    if usage:
        result['usage'] = {k: sum(u.get(k, 0) for u in usage) for k in set().union(*usage)}
        result['tokens'] = result['usage']['input_tokens'] + result['usage']['output_tokens']
    if tool:
        raise RuntimeError
    return reply


def _call_codex_readonly(prompt, schema, timeout, meta):
    cli = _READER._find_cli("codex") or _EXE
    if not Path(cli).is_file():
        raise _READER._ProviderUnavailable("未安装 Codex CLI")
    env = {"HOME": str(_HOME), "CODEX_HOME": str(_HOME / ".codex"),
           "PATH": os.environ.get("PATH",""), **{k:os.environ[k] for k in ("SystemRoot","TEMP","TMP","USERPROFILE","LOCALAPPDATA","APPDATA","PATHEXT","COMSPEC") if k in os.environ},
           "LANG": "en_US.UTF-8", "LC_ALL": "en_US.UTF-8"}
    identity = subprocess.run([str(cli), "--no-daemon", "login", "status"],
                              stdin=subprocess.DEVNULL, capture_output=True,
                              env=env, text=True, timeout=8)
    if identity.returncode != 0 or "logged in" not in (identity.stderr + identity.stdout).lower():
        raise _READER._ProviderUnavailable("未识别到本机 Codex 登录")
    with tempfile.TemporaryDirectory(prefix=".advice-") as d:
        schema_file = Path(d) / "response.json"
        schema_file.write_text(json.dumps(schema), encoding="utf-8")
        cmd = [str(cli), "--no-daemon", "-a", "never", "exec", "--ephemeral", "--ignore-user-config",
               "--skip-git-repo-check", "--sandbox", "read-only", "--no-subagents", "--json",
               "--enable", "skip_host_skill_discovery", "--output-schema", str(schema_file)]
        for flag in _FLAGS:
            cmd.extend(["--disable", flag])
        for conf in ('mcp_servers={}', 'project_doc_max_bytes=0', 'web_search="disabled"',
                     'model_reasoning_effort="low"', 'history.persistence="none"'):
            cmd.extend(["-c", conf])
        p = subprocess.run([*cmd, "-"], cwd=d, env=env, input=prompt, text=True, capture_output=True, timeout=timeout)
    reply = _parse(p.stdout, meta)
    completed = False
    for line in p.stdout.splitlines():
        if not line.startswith("{"):
            continue
        ev = json.loads(line)
        if ev.get("type") == "turn.completed":
            completed = True
        elif ev.get("type") == "turn.failed":
            reply = None
        elif ev.get("type") in ("item.started", "item.updated", "item.completed"):
            name = (ev.get("item") or {}).get("type")
            if name not in ("reasoning", "agent_message", "warning", "error"):
                raise RuntimeError
    if p.returncode or not reply or not completed:
        msg = (p.stderr + p.stdout).lower()
        if "usage_limit" in msg or "rate limit" in msg:
            raise _READER._ProviderUnavailable("Codex 当前额度或频率受限")
        if "operation not permitted" in msg or "permission denied" in msg:
            raise _READER._ProviderUnavailable("当前进程权限不足，Codex 调用未完成")
        if "connect" in msg or "network" in msg:
            raise _READER._ProviderUnavailable("本机 Codex 未能连接模型")
        raise _READER._ProviderUnavailable("Codex 未返回有效结论")
    meta["provider"] = "codex"
    return _READER._extract_json(reply)


def _call_cli_readonly(provider, prompt, schema, timeout, meta):
    cli = _READER._find_cli(provider)
    if not cli or not Path(cli).is_file():
        raise _READER._ProviderUnavailable(f"未安装 {provider} CLI")
    full_prompt = (prompt + "\n\n请严格仅输出符合以下 JSON Schema 的单个 JSON 对象，禁止调用任何工具或输出额外解释：\n"
                   + json.dumps(schema, ensure_ascii=False))
    model = os.environ.get("LL_AV_MODEL") or ""
    stdin_data = None
    if provider == "kimi":
        cmd = [str(cli), "--auto", "--output-format", "stream-json", "-p", full_prompt]
        if model:
            cmd += ["-m", model]
    elif provider == "gemini":
        cmd = [str(cli), "-p", full_prompt, "--output-format", "json"]
        if model:
            cmd += ["-m", model]
    elif provider == "claude":
        cmd = [str(cli), "-p", full_prompt, "--output-format", "json"]
        if model:
            cmd += ["--model", model]
    elif provider == "qwen":
        cmd = [str(cli), "-p", full_prompt]
        if model:
            cmd += ["-m", model]
    else:
        cmd = [str(cli)] + (["-m", model] if model else [])
        stdin_data = full_prompt
    env = dict(os.environ, LANG="en_US.UTF-8", LC_ALL="en_US.UTF-8")
    with tempfile.TemporaryDirectory(prefix=".advice-") as d:
        p = subprocess.run(cmd, cwd=d, env=env,
                           input=stdin_data,
                           stdin=None if stdin_data is not None else subprocess.DEVNULL,
                           capture_output=True, text=True, timeout=timeout)
    if p.returncode != 0:
        raise _READER._ProviderUnavailable(f"{provider} CLI 未返回有效结果")
    if provider == "kimi":
        for line in p.stdout.splitlines():
            line = line.strip()
            if line.startswith("{"):
                try:
                    ev = json.loads(line)
                    if ev.get("type") in ("tool_call", "tool_use", "function_call"):
                        raise RuntimeError
                except json.JSONDecodeError:
                    pass
    raw = _READER._parse_cli_output(provider, p.stdout)
    meta["provider"] = provider
    if model:
        meta["model"] = model
    return _READER._extract_json(raw)


def _call_api_readonly(provider, prompt, schema, timeout, meta):
    full_prompt = (prompt + "\n\n请严格只输出符合以下 JSON Schema 的单个 JSON 对象：\n"
                   + json.dumps(schema, ensure_ascii=False))
    if provider == "gemini-api":
        key = os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY")
        if not key:
            raise _READER._ProviderUnavailable("缺少 GEMINI_API_KEY")
        model = os.environ.get("LL_AV_MODEL") or "gemini-2.5-flash"
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={key}"
        body = json.dumps({
            "contents": [{"parts": [{"text": full_prompt}]}],
            "generationConfig": {"responseMimeType": "application/json"},
        }).encode("utf-8")
        req = urllib.request.Request(url, data=body, headers={"Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                res = json.loads(resp.read().decode("utf-8"))
            text = res["candidates"][0]["content"]["parts"][0]["text"]
        except (urllib.error.URLError, KeyError, IndexError) as exc:
            raise _READER._ProviderUnavailable("Gemini API 请求未完成") from exc
    else:
        if provider == "qwen-omni-api":
            key = os.environ.get("DASHSCOPE_API_KEY")
            base = (os.environ.get("DASHSCOPE_BASE_URL") or "https://dashscope.aliyuncs.com/compatible-mode/v1").rstrip("/")
            model = os.environ.get("LL_AV_MODEL") or "qwen-plus"
        elif provider == "openai-api":
            key = os.environ.get("OPENAI_API_KEY")
            base = (os.environ.get("OPENAI_BASE_URL") or "https://api.openai.com/v1").rstrip("/")
            model = os.environ.get("LL_AV_MODEL") or "gpt-4o"
        elif provider == "ark-api":
            key = os.environ.get("ARK_API_KEY")
            base = (os.environ.get("ARK_BASE_URL") or "https://ark.cn-beijing.volces.com/api/v3").rstrip("/")
            model = os.environ.get("LL_AV_MODEL") or "doubao-seed-1-6-vision-250815"
        elif provider == "kimi-api":
            key = os.environ.get("MOONSHOT_API_KEY") or os.environ.get("KIMI_API_KEY")
            base = (os.environ.get("MOONSHOT_BASE_URL") or "https://api.moonshot.cn/v1").rstrip("/")
            model = os.environ.get("LL_AV_MODEL") or "kimi-latest"
        else:
            raise _READER._ProviderUnavailable(f"不支持的接口 {provider}")
        if not key:
            raise _READER._ProviderUnavailable(f"缺少 {provider} API Key")
        res = _READER._http_chat_json(f"{base}/chat/completions", key, {
            "model": model,
            "messages": [{"role": "user", "content": full_prompt}],
        }, timeout=timeout)
        text = res["choices"][0]["message"]["content"]
        usage = res.get("usage") or {}
        if isinstance(usage.get("total_tokens"), int):
            meta["tokens"] = usage["total_tokens"]
    meta["provider"] = provider
    meta["model"] = model
    return _READER._extract_json(text)


def invoke_readonly_json(prompt, schema, timeout=90):
    candidates = [p for p in _READER._detect_providers() if p not in ("agent", "text-only")]
    if not candidates:
        raise LookupError("未识别到已登录的视频理解 CLI（Codex/Gemini/Qwen/Kimi/豆包/Claude/Workbuddy）或可用 API Key")
    pinned = bool((os.environ.get("LL_AV_PROVIDER") or "").strip())
    last_err = None
    for provider in candidates:
        meta = {"tokens": None, "model": None, "provider": provider}
        try:
            kind = _READER.PROVIDER_SPECS[provider]["kind"]
            if provider == "codex":
                data = _call_codex_readonly(prompt, schema, timeout, meta)
            elif kind == "api":
                data = _call_api_readonly(provider, prompt, schema, timeout, meta)
            else:
                data = _call_cli_readonly(provider, prompt, schema, timeout, meta)
            return data, meta
        except _READER._ProviderUnavailable as exc:
            last_err = exc
            if pinned:
                break
            _READER._FAILED_PROVIDERS.add(provider)
            continue
    raise LookupError(str(last_err or "本机智能体未就绪，请检查 CLI 登录或 API Key"))


def advise(role, context, jobroot):
    """Return {ok,summary,decision,tokens,model,seconds,...}. No I/O in jobroot."""
    t = time.monotonic()
    result = {"ok": False, "decision": "hold", "summary": "智能体未完成复核", "tokens": None, "model": None}

    def fail(reason):
        result["reason"] = reason
        return result

    try:
        if role not in _ROLES or not Path(jobroot).is_dir():
            return fail("岗位或任务目录无效")
        prompt, result["skill_sha256"] = _message(role, context)
        data, meta = invoke_readonly_json(prompt, _SCHEMA, timeout=90)
        result.update(tokens=meta.get("tokens"), model=meta.get("model"), provider=meta.get("provider"))
        if "usage" in meta:
            result["usage"] = meta["usage"]
        if (type(data) is not dict or set(data) != {"decision", "summary"}
                or data["decision"] not in ("proceed", "hold") or type(data["summary"]) is not str
                or not 0 < len(data["summary"].strip()) <= 400):
            return fail("模型结论格式不合要求")
        result.update(ok=True, decision=data["decision"], summary=data["summary"].strip())
        return result
    except LookupError as exc:
        return fail(str(exc)[:180])
    except FileNotFoundError:
        return fail("本机智能体 CLI 或指定技能缺失")
    except subprocess.TimeoutExpired:
        return fail("本机智能体调用超时")
    except RuntimeError:
        return fail("检测到超出岗位的工具事件，不接受结论")
    except (TypeError, ValueError):
        return fail("统计字段、技能版本或返回格式不符合要求")
    except Exception:
        return fail("本机智能体调用异常，未取得可核验结论")
    finally:
        result["seconds"] = round(time.monotonic() - t, 3)
