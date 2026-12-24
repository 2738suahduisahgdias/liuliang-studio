"""Single worker lock, released by the OS if a process exits."""
import os
if os.name != 'nt':
    from fcntl import flock, LOCK_EX, LOCK_NB, LOCK_UN
else:
    import msvcrt
    LOCK_EX, LOCK_NB, LOCK_UN = 2, 4, 8
    def flock(file, flags):
        file.seek(0)
        try:
            msvcrt.locking(file.fileno(), msvcrt.LK_UNLCK if flags == LOCK_UN else msvcrt.LK_NBLCK, 1)
        except OSError as exc:
            if flags != LOCK_UN and exc.errno in (11, 13, 36):
                raise BlockingIOError from exc
            raise
