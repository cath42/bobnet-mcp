#!/bin/bash
# $1 scratch, $2 source json
S=$1
cp "$2" $S/board.json
python3 -I - $S <<'P'
import json,sys
S=sys.argv[1]; d=json.load(open(S+'/board.json')); json.dump(d,open(S+'/compact.json','w'),ensure_ascii=False,separators=(',',':'))
print('exported_at',d['exported_at'])
P
ls -l $S/board.json $S/compact.json
curl -s -o $S/import-reply.json -w 'import http=%{http_code} time=%{time_total}s sent=%{size_upload}\n' -X POST -H 'origin: http://localhost:8799' -H 'content-type: application/json' -H 'Expect:' --data-binary @$S/compact.json http://localhost:8799/v1/board/import
head -c 1500 $S/import-reply.json; echo
curl -s -o $S/export2.json -w 'export http=%{http_code} time=%{time_total}s size=%{size_download}\n' http://localhost:8799/v1/board/export
python3 -I - $S <<'P'
import json,sys
S=sys.argv[1]; a=json.load(open(S+'/board.json')); b=json.load(open(S+'/export2.json'))
print('keys',[p['key'] for p in a['projects']],[p['key'] for p in b['projects']])
B={p['key']:p for p in b['projects']}
def norm(evs): return [{k:v for k,v in e.items() if k not in('seq','undo_of')} for e in evs if e['op']!='import']
for p in a['projects']:
    q=B[p['key']]; diff=[k for k in p if (norm(p[k])!=norm(q.get(k)) if k=='events' else p[k]!=q.get(k))]
    print(p['key'],p['name'],{k:len(v) for k,v in p.items() if isinstance(v,list)},{k:len(v) for k,v in q.items() if isinstance(v,list) and len(v)!=len(p.get(k,[]))},'differs in',diff)
P
date
