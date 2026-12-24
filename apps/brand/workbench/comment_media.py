"""Persist comment image bytes independently of collection transactions."""
import threading,time
import app,features
LOCK=threading.Lock()
def process_one():
 s=app.read();item=next(((c,u) for c in s['comments'] for u in c.get('image_urls',[]) if u not in c.get('image_results',{})),None)
 if not item:return False
 c,url=item
 try:
  asset=features.store_image(features.fetch_image(url),'评论图片-'+c['source_id'],url)['asset'];result={'status':'saved','url':asset['url'],'asset_id':asset['id'],'kind':'原图','at':app.now()}
 except Exception:result={'status':'failed','error':'图片保存失败，可查看源图或回到原评论截图','at':app.now()}
 def save(s):app.get(s['comments'],c['id']).setdefault('image_results',{})[url]=result
 features.transaction(save);return True
def start_worker():
 def loop():
  while True:
   try:process_one()
   except Exception:pass
   time.sleep(2)
 threading.Thread(target=loop,daemon=True,name='comment-images').start()
