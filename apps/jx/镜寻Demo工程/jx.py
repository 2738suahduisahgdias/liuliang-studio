"""Read-only local command line search. Output JSON to the caller."""
import argparse,json,urllib.request,urllib.parse
if __name__=='__main__':
 parser=argparse.ArgumentParser()
 parser.add_argument('query')
 args=parser.parse_args()
 with urllib.request.urlopen('http://127.0.0.1:17864/search?'+urllib.parse.urlencode({'q':args.query}),timeout=120) as r:
  print(json.dumps(json.load(r),ensure_ascii=False))
