"""Read render progress without select() on a Windows anonymous pipe."""
import queue,threading
def progress(stream):
    rows=queue.SimpleQueue()
    def read():
        try:
            for row in stream:rows.put(row)
        finally:rows.put('')
    threading.Thread(target=read,daemon=True).start()
    def get():
        try:return rows.get(timeout=.4)
        except queue.Empty:return None
    return get
