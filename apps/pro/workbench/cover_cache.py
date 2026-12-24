"""Persist search covers independently of expiring CDN links and original search observations."""
import http.client
import logging
import re
import sqlite3
import threading
import time
from urllib.parse import urlsplit

import app
import features

KEY = re.compile(r'[A-Za-z0-9_.-]{1,160}')
NOTE = re.compile(r'[0-9a-f]{24}')
LIMIT = 12 * 1024 * 1024


def resource_key(url):
    parts = urlsplit(url)
    name = parts.path.rsplit('/', 1)[-1].split('!', 1)[0]
    if (parts.scheme == 'https' and (parts.hostname or '').endswith('.xhscdn.com')
            and not parts.username and not parts.password and KEY.fullmatch(name)):
        return name


def schema(db):
    db.execute("""CREATE TABLE IF NOT EXISTS work_covers (
        note_id TEXT NOT NULL, resource TEXT NOT NULL, source TEXT NOT NULL,
        image BLOB, mime TEXT, attempts INTEGER NOT NULL DEFAULT 0,
        retry_at REAL NOT NULL DEFAULT 0, PRIMARY KEY(note_id,resource))""")
    db.execute("CREATE INDEX IF NOT EXISTS work_covers_pending ON work_covers(retry_at) WHERE image IS NULL AND attempts<3")


def enqueue(db, note_id, url):
    key = resource_key(url or '')
    if key and NOTE.fullmatch(note_id):
        db.execute("""INSERT INTO work_covers(note_id,resource,source) VALUES(?,?,?)
            ON CONFLICT(note_id,resource) DO UPDATE SET source=excluded.source, attempts=0,retry_at=0
            WHERE work_covers.image IS NULL AND work_covers.source!=excluded.source""",
                   (note_id, key, url))


def cache_next():
    with app.connect() as db:
        row = db.execute("""SELECT note_id,resource,source,attempts FROM work_covers
            WHERE image IS NULL AND attempts<3 AND retry_at<=? ORDER BY rowid DESC LIMIT 1""", (time.time(),)).fetchone()
    if not row:
        return False
    nid, key, url, attempts = row
    try:
        data = features.fetch_image(url)
        if len(data) > LIMIT:
            raise ValueError('封面文件过大')
        mime, _ = features.image_type(data)
    except (ValueError, OSError, http.client.HTTPException) as error:
        logging.info('封面未保存 %s：%s', nid, type(error).__name__)
        with app.connect() as db:
            db.execute("""UPDATE work_covers SET attempts=attempts+1,retry_at=?
                WHERE note_id=? AND resource=? AND source=? AND image IS NULL""",
                       (time.time() + 30 * (attempts + 1), nid, key, url))
    else:
        with app.connect() as db:
            db.execute("""UPDATE work_covers SET image=?,mime=? WHERE note_id=? AND resource=?
                       AND image IS NULL""", (data, mime, nid, key))
    return True


def start_worker():
    with app.connect() as db:
        schema(db)

    def run():
        while True:
            try:
                if cache_next():
                    continue
            except (sqlite3.Error, OSError):
                logging.exception('本地封面缓存暂不可用')
            time.sleep(1)

    threading.Thread(target=run, name='work-covers', daemon=True).start()
