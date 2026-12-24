"""Cross-platform process lock; held by the file handle for its lifetime."""
import os

def acquire(handle,blocking=True):
 if os.name=='nt':
  import msvcrt
  handle.seek(0)
  if not handle.read(1):handle.write('0');handle.flush()
  handle.seek(0);msvcrt.locking(handle.fileno(),msvcrt.LK_LOCK if blocking else msvcrt.LK_NBLCK,1)
 else:
  import fcntl
  fcntl.flock(handle,fcntl.LOCK_EX|(0 if blocking else fcntl.LOCK_NB))
