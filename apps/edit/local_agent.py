"""Single-purpose technical advice via the user's signed-in, local Codex CLI.

Only fixed guidance and scalar statistics cross the inference boundary. No asset,
transcript, filename, user prompt or arbitrary text is passed. An unavailable
agent is reported as such. The actual media tools run separately.
"""
import hashlib
import json
import math
import os
from pathlib import Path
import re
import subprocess
import tempfile
import time

_HOME = Path.home()
import shutil
_EXE = Path(shutil.which("codex") or _HOME / ".local/bin/codex")
_SKILLS = Path(os.environ['LIULIANG_SKILLS'])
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
    "type":"object",
    "properties":{"decision":{"type":"string","enum":["proceed","hold"]},
                  "summary":{"type":"string"}},
    "required":["decision","summary"],"additionalProperties":False,
}
_FLAGS = ("apps","plugins","hooks","shell_tool","multi_agent","multi_agent_v2",
          "browser_use","computer_use","in_app_browser","in_app_local_automation",
          "memories","view_image","image_generation","code_mode","goals",
          "skill_mcp_dependency_install","runtime_agent_instances","remote_control",
          "enable_mcp_apps","host_skills_read")

def _stats(data):
    if type(data) is not dict or not 1 <= len(data) <= 48:
        raise ValueError
    for key, value in data.items():
        if type(key) is not str or not re.fullmatch(r"[a-zA-Z][a-zA-Z0-9_]{0,47}", key):
            raise ValueError
        if type(value) not in (bool,int,float) or abs(value)>10**15 or not math.isfinite(value):
            raise ValueError
    return json.dumps(data, separators=(",",":"), allow_nan=False,sort_keys=True)

def _message(role,context):
    tests,summary=_ROLES[role]
    raw=(_SKILLS/role/"SKILL.md").read_bytes()
    text=raw.decode("utf-8")
    if ("name: "+role+"\n") not in text or not all(s in text for s in tests):
        raise ValueError
    # Fixed summaries above match these versions' rules. Never send the installed
    # markdown directly: it may contain local paths or user-specific details.
    prompt=("你只给出一次数值条件复核。不要调用工具、读文件、执行命令、发消息、访问网络或委派。"
            "岗位规则摘要：" + summary +
            "只判断下列已测数字能否继续。未提供的指标不作为阻断原因。"
            "仅在明确矛盾、检测报告失败、明确要求保留的轨道不一致时选 hold，否则选 proceed。"
            "summary 用简体中文一句话指出数据证据。不能声称看过画面、听过声音、已获批准或已交付。"
            "只按指定 JSON 格式回答。统计值：" + _stats(context))
    return prompt,hashlib.sha256(raw).hexdigest()

def _parse(out,result):
    usage=[]
    reply=None
    tool=False
    for line in out.splitlines():
        if not line.startswith("{"):continue
        event=json.loads(line)
        kind=event.get("type")
        model=event.get("model")
        if type(model) is str and re.fullmatch(r'[a-zA-Z0-9._-]{1,70}',model):result['model']=model
        if kind=="turn.completed":
            data=event.get("usage") or {}
            if type(data.get("input_tokens")) is int and type(data.get("output_tokens")) is int:
                usage.append({k:v for k,v in data.items() if k.endswith("_tokens") and type(v) is int})
        if kind in ("item.started","item.completed"):
            item=event.get("item") or {}
            if item.get("type")=="agent_message" and kind=="item.completed":
                reply=item.get("text")
            if item.get("type") in ("command_execution","file_change","mcp_tool_call","web_search","collab_tool_call","tool_call"):
                tool=True
    if usage:
        result['usage']={k:sum(u.get(k,0) for u in usage) for k in set().union(*usage)}
        result['tokens']=result['usage']['input_tokens']+result['usage']['output_tokens']
    if tool:
        raise RuntimeError
    return reply

def advise(role, context, jobroot):
    """Return {ok,summary,decision,tokens,model,seconds,...}. No I/O in jobroot."""
    t=time.monotonic()
    result={"ok":False,"decision":"hold","summary":"智能体未完成复核","tokens":None,"model":None}
    def fail(reason):
        result["reason"]=reason
        return result
    try:
        if role not in _ROLES or not Path(jobroot).is_dir():return fail("岗位或任务目录无效")
        prompt,result["skill_sha256"]=_message(role,context)
        env={"HOME":str(_HOME),"CODEX_HOME":str(_HOME/".codex"),
             "PATH":"/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin",
             "LANG":"en_US.UTF-8","LC_ALL":"en_US.UTF-8"}
        identity=subprocess.run([_EXE,"--no-daemon","login","status"],capture_output=True,
                                env=env,text=True,timeout=8)
        if identity.returncode!=0 or "Logged in using ChatGPT" not in identity.stderr+identity.stdout:
            return fail("未识别到本机 Codex 的 ChatGPT 登录，未调用其他付费接口")
        with tempfile.TemporaryDirectory(prefix=".advice-",dir=Path(__file__).resolve().parent) as d:
            schema=Path(d)/"response.json"
            schema.write_text(json.dumps(_SCHEMA))
            cmd=[_EXE,"--no-daemon","-a","never","exec","--ephemeral","--ignore-user-config",
                 "--skip-git-repo-check","--sandbox","read-only","--no-subagents","--json",
                 "--enable","skip_host_skill_discovery","--output-schema",str(schema)]
            for flag in _FLAGS:cmd.extend(["--disable",flag])
            for conf in ('mcp_servers={}','project_doc_max_bytes=0','web_search="disabled"',
                         'model_reasoning_effort="low"','history.persistence="none"'):
                cmd.extend(["-c",conf])
            p=subprocess.run([*cmd,"-"],cwd=d,env=env,input=prompt,text=True,capture_output=True,timeout=90)
        response=_parse(p.stdout,result)
        if p.returncode or not response:
            msg=(p.stderr+p.stdout).lower()
            if "operation not permitted" in msg:return fail("当前进程权限不足，Codex 调用未完成")
            if "unknown feature" in msg or "unexpected argument" in msg:return fail("本机 Codex 版本不支持限定参数")
            if "usage_limit" in msg or "rate limit" in msg:return fail("Codex 当前额度或频率受限")
            if "connect" in msg or "network" in msg:return fail("本机 Codex 未能连接模型")
            return fail("Codex 未返回有效结论，进程退出码 "+str(p.returncode))
        data=json.loads(response)
        if (type(data) is not dict or set(data)!={"decision","summary"}
                or data["decision"] not in ("proceed","hold") or type(data["summary"]) is not str
                or not 0<len(data["summary"].strip())<=400):
            return fail("模型结论格式不合要求")
        result.update(ok=True,decision=data["decision"],summary=data["summary"].strip())
        return result
    except FileNotFoundError:return fail("本机 Codex 或指定技能缺失")
    except subprocess.TimeoutExpired:return fail("本机智能体调用超时")
    except RuntimeError:return fail("检测到超出岗位的工具事件，不接受结论")
    except (TypeError,ValueError):return fail("统计字段、技能版本或返回格式不符合要求")
    except Exception:return fail("本机智能体调用异常，未取得可核验结论")
    finally:
        result["seconds"]=round(time.monotonic()-t,3)
