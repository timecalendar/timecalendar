import sys,collections
from icslib import *
from transitions import norm
for repo in sys.argv[1:]:
    c=Cat('/tmp/cloud-sync-spikes/event-identity/data/'+repo)
    for path,hs in history(f'/tmp/cloud-sync-spikes/event-identity/{repo}.raw').items():
        prev=None
        for d,b in hs:
            if not b: continue
            ev=parse(c.get(b)); by={e.uid:e for e in ev}; K={(norm(e.title),e.start):e for e in ev}
            if prev:
                x=[(e,K[(norm(e.title),e.start)]) for u,e in prev.items() if u not in by and (norm(e.title),e.start) in K]
                if x:
                    g=collections.Counter((a.uid.split(':')[-2] if ':' in a.uid else a.uid[:12], z.uid.split(':')[-2] if ':' in z.uid else z.uid[:12]) for a,z in x)
                    print(repo,path,d[:16],len(x),'of',len(prev),'course id pairs',len(g),'e.g.',[(a.uid,z.uid) for a,z in x[:2]],'weeks kept',sum(a.uid.split(':')[-1]==z.uid.split(':')[-1] for a,z in x))
            prev=by
