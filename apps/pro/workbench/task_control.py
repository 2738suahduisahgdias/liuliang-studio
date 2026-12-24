"""Stop the local process tree for an individual background task."""
import os
import signal
import subprocess
import time


class TaskStopped(Exception):
    pass


def check_stop(cancelled):
    if cancelled and cancelled():
        raise TaskStopped()


def process_group():
    if os.name == 'nt':
        return {'creationflags': subprocess.CREATE_NEW_PROCESS_GROUP}
    return {'start_new_session': True}


def stop_process(proc):
    if os.name == 'nt':
        if proc.poll() is None:
            try:
                subprocess.run(['taskkill', '/PID', str(proc.pid), '/T', '/F'],
                               stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=3)
            except (OSError, subprocess.TimeoutExpired):
                pass
            if proc.poll() is None:
                proc.kill()
    else:
        try:
            os.killpg(proc.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
    proc.wait()


def run_command(args, *, cancelled, input, timeout, **options):
    if cancelled is None:
        return subprocess.run(args, input=input, timeout=timeout, **options)
    check_stop(cancelled)
    deadline = time.monotonic() + timeout
    with subprocess.Popen(args, stdin=subprocess.PIPE, **process_group(), **options) as proc:
        try:
            while True:
                check_stop(cancelled)
                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    raise subprocess.TimeoutExpired(args, timeout)
                try:
                    stdout, stderr = proc.communicate(input, timeout=min(remaining, .4))
                    check_stop(cancelled)
                    return subprocess.CompletedProcess(args, proc.returncode, stdout, stderr)
                except subprocess.TimeoutExpired:
                    input = None
        except BaseException:
            stop_process(proc)
            raise
