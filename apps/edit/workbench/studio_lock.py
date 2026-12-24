import os
if os.name!='nt':
    from fcntl import flock,LOCK_SH,LOCK_EX,LOCK_UN,LOCK_NB
else:
    import msvcrt,time
    LOCK_SH,LOCK_EX,LOCK_NB,LOCK_UN=1,2,4,8
    def flock(f,flags):
        if isinstance(f,int):
            with os.fdopen(os.dup(f),"r+b",buffering=0) as stream:return flock(stream,flags)
        f.seek(0)
        if flags==LOCK_UN:return msvcrt.locking(f.fileno(),msvcrt.LK_UNLCK,1)
        while True:
            try:return msvcrt.locking(f.fileno(),msvcrt.LK_NBLCK,1)
            except OSError as e:
                if e.errno not in (11,13,36):raise
                if flags&LOCK_NB:raise BlockingIOError from e
                time.sleep(.1)
