"""Suggest one dependency-safe batch. No execution or external writes."""
import argparse
import json
import sys
import unicodedata
from pathlib import Path

STAGES = ("plan", "sample", "full")


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def words(values):
    return isinstance(values, list) and all(isinstance(s, str) and s.strip() for s in values)


def resource(s):
    return unicodedata.normalize("NFC", s).casefold()


def paths(root, values):
    result = []
    for name in values:
        p = Path(name)
        require(not p.is_absolute() and ".." not in p.parts and p.parts, "路径须在工作副本内 " + name)
        p = (root / p).resolve().relative_to(root)
        require(bool(p.parts), "不可声明整个项目目录")
        result.append(tuple(map(resource, p.parts)))
    return result


def overlap(a, b):
    return any(x[:len(y)] == y or y[:len(x)] == x for x in a for y in b)


def schedule(data, root, through, slots):
    require(isinstance(data, dict) and set(data) <= {"accepted", "running", "tasks"}, "检查任务表字段")
    require(slots >= 0, "名额不能为负")
    done = data.get("accepted", {})
    busy = data.get("running", [])
    require(isinstance(done, dict) and words(list(done.values())), "accepted 要有文字验收依据")
    require(words(busy) and len(busy) == len(set(busy)), "running 应为无重复的 ID 数组")
    tasks, deps, read, write, exclusive, phase = {}, {}, {}, {}, {}, {}
    require(isinstance(data.get("tasks"), list) and data["tasks"], "需要非空的 tasks 数组")
    for t in data["tasks"]:
        require(isinstance(t, dict) and set(t) <= {
            "id", "goal", "stage", "owner", "read", "write", "resources", "after", "accept"
        }, "检查任务字段")
        require(words([t.get(k) for k in ("id", "goal", "accept")]), "每项须有 id、goal、accept")
        i = t["id"]
        require(i not in tasks, "重复 ID " + i)
        require(t.get("stage") in STAGES and t.get("owner", "agent") in ("lead", "agent"),
                "阶段或负责人无效 " + i)
        for k in ("read", "write", "after", "resources"):
            require(words(t.get(k, [])), i + " 的 " + k + " 应为字符串数组")
        tasks[i] = t
        phase[i] = STAGES.index(t["stage"])
        deps[i] = set(t.get("after", []))
        read[i] = paths(root, t.get("read", []))
        write[i] = paths(root, t.get("write", []))
        exclusive[i] = set(map(resource, t.get("resources", [])))
    require((set(done) | set(busy)) <= tasks.keys() and not set(done).intersection(busy),
            "状态中的任务未知或重复")
    before = {}
    visiting = set()

    def ancestors(i):
        if i in before:
            return before[i]
        require(i not in visiting, "循环依赖 " + i)
        visiting.add(i)
        result = set(deps[i])
        for j in deps[i]:
            require(j in tasks, i + " 的依赖不存在 " + j)
            require(phase[j] <= phase[i], "不得依赖后续阶段 " + i)
            result.update(ancestors(j))
        visiting.remove(i)
        before[i] = result
        return result

    limit = STAGES.index(through)
    for i in tasks:
        ancestors(i)
        if i in busy or i in done:
            require(deps[i] <= done.keys(), "依赖未验收 " + i)
        if i in busy:
            require(phase[i] <= limit, "先处理超出本轮范围的运行任务 " + i)
    later_conflicts = []
    ids = list(tasks)
    for pos, i in enumerate(ids):
        for j in ids[pos+1:]:
            if j in before[i] or i in before[j]:
                continue
            if overlap(write[i], write[j] + read[j]) or overlap(write[j], read[i]):
                if max(phase[i], phase[j]) > limit:
                    later_conflicts.append([i, j])
                else:
                    raise ValueError("无先后关系的读写路径冲突，请拆文件或添加依赖 " + i + " / " + j)

    def role(i):
        return tasks[i].get("owner", "agent") if slots else "lead"

    capacity = {"lead": 1, "agent": slots}
    reserved, selected, held = set(), [], {}
    for i in busy:
        capacity[role(i)] -= 1
        require(capacity[role(i)] >= 0 and not exclusive[i].intersection(reserved),
                "运行中的任务超出名额或争用独占资源 " + i)
        reserved.update(exclusive[i])
    pending = [i for i in tasks if i not in done and i not in busy and phase[i] <= limit]
    deferred = [i for i in tasks if i not in done and phase[i] > limit]
    pending.sort(key=lambda i: -sum(i in before[j] for j in pending))
    for i in pending:
        worker = role(i)
        if deps[i] - done.keys():
            held[i] = {"waiting_for": sorted(deps[i] - done.keys())}
        elif exclusive[i].intersection(reserved):
            held[i] = {"resource": sorted(exclusive[i].intersection(reserved))}
        elif capacity[worker] <= 0:
            held[i] = {"capacity": worker}
        else:
            capacity[worker] -= 1
            reserved.update(exclusive[i])
            selected.append(dict(tasks[i], owner=worker))
    return {"through": through, "suggested": selected, "running": busy, "waiting": held,
            "outside_scope": deferred, "later_conflicts": later_conflicts,
            "stage_complete": not pending and not busy}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("plan", type=Path)
    parser.add_argument("--through", choices=STAGES, default="plan")
    parser.add_argument("--slots", type=int, default=1)
    a = parser.parse_args()
    try:
        p = a.plan.resolve()
        result = schedule(json.loads(p.read_text(encoding="utf-8")), p.parent, a.through, a.slots)
        print(json.dumps(result, ensure_ascii=False, indent=2))
    except (OSError, ValueError, RuntimeError) as exc:
        print("排程未生成，" + str(exc), file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
