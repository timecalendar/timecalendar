import collections
from icslib import *
from transitions import norm
c=Cat('/tmp/cloud-sync-spikes/event-identity/data/hizaak')
for path,hs in history('/tmp/cloud-sync-spikes/event-identity/hizaak.raw').items():
    prev=None; n=0
    for d,b in hs:
        if not b: continue
        by={e.uid:e for e in parse(c.get(b))}
        if prev:
            x=collections.Counter((e.start[8:],by[u].start[8:]) for u,e in prev.items() if u in by and by[u].start!=e.start)
            if x: print(path,d[:16],sum(x.values()),'of',len(prev),x.most_common(3))
        prev=by
