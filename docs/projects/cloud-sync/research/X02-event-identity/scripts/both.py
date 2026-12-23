import sys,re,collections
from icslib import *
from transitions import norm
repo=sys.argv[1]; c=Cat('/tmp/cloud-sync-spikes/event-identity/data/'+repo); st=collections.Counter(); prs=collections.Counter()
for path,hs in history(f'/tmp/cloud-sync-spikes/event-identity/{repo}.raw').items():
    prev=None
    for d,b in hs:
        if not b: continue
        by={e.uid:e for e in parse(c.get(b))}; K={(norm(e.title),e.start) for e in by.values()}
        if prev:
            for u,e in prev.items():
                n=by.get(u)
                if n and e.start[:8]>d[:10].replace('-','') and n.start!=e.start and norm(n.title)!=norm(e.title) and (norm(e.title),e.start) not in K:
                    m=lambda t:t.split(' ')[0]
                    st['total']+=1; st['same module code']+=m(n.title)==m(e.title); st['same day']+=n.start[:8]==e.start[:8]; prs[d[:10],e.title[:45],n.title[:45]]+=1
        prev=by
print(repo,dict(st)); print(prs.most_common(6))
