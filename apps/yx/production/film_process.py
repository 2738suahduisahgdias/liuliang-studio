"""只响应本版本的停止标记，子进程始终在独立进程组中运行。"""
import os
import signal
import subprocess
from contextlib import contextmanager


class Cancelled(Exception):
    pass


def check_stop(job):
    if (job/"stop.requested").is_file():
        raise Cancelled()
    from production_policy import check
    check(job)


@contextmanager
def owned_process(job, cmd, **kwargs):
    check_stop(job)
    with subprocess.Popen(cmd, cwd=job, start_new_session=os.name!='nt', **kwargs) as child:
        try:
            yield child
        finally:
            if child.poll() is None:
                try:
                    (child.kill() if os.name=='nt' else os.killpg(child.pid,signal.SIGTERM))
                    child.wait(timeout=2)
                except subprocess.TimeoutExpired:
                    try:
                        (child.kill() if os.name=='nt' else os.killpg(child.pid,signal.SIGKILL))
                    except ProcessLookupError:
                        pass
                except ProcessLookupError:
                    pass


def run_tool(cmd, *, cwd, timeout, input=None, capture_output=False, check=False, **kwargs):
    if capture_output:
        kwargs.update(stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    if input is not None:
        kwargs["stdin"] = subprocess.PIPE
    import time
    until = time.monotonic()+timeout
    with owned_process(cwd, cmd, **kwargs) as child:
        while True:
            check_stop(cwd)
            try:
                out, err = child.communicate(input=input, timeout=.4)
                break
            except subprocess.TimeoutExpired:
                input = None
                if time.monotonic() >= until:
                    raise subprocess.TimeoutExpired(cmd, timeout)
        check_stop(cwd)
        result = subprocess.CompletedProcess(cmd, child.returncode, out, err)
        if check:
            result.check_returncode()
        return result
