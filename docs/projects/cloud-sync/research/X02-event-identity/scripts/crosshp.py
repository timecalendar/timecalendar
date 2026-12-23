import re,collections
from icslib import *
from transitions import norm
R='/tmp/cloud-sync-spikes/event-identity/'; c=Cat(R+'data/heb.git-src'); g=collections.defaultdict(list); last=collections.defaultdict(list)
for p,hs in history(R+'heb.raw').items():
    if hs and hs[-1][1]: last[hs[-1][0]].append((p,hs[-1][1]))
for d,files in sorted(last.items(),key=lambda x:-len(x[1]))[:3]:
    g.clear(); kinds=collections.Counter(p.rsplit('/',1)[0] for p,_ in files); n=0
    for p,b in files:
        for e in parse(c.get(b)):
            m=re.match(r'Cours-(\d+-\d+)-(.*)-Index',e.uid)
            if m: g[m[1]].append((p,e)); n+=1
    m=[v for v in g.values() if len({p for p,_ in v})>1]
    seg=lambda t:set(re.split(r' - ',norm(t)))
    print(d[:10],'files',len(files),'events',n,kinds.most_common(4),'course+week in 2+ files',len(m),'| same start',sum(len({e.start for _,e in v})==1 for v in m),'same uid',sum(len({e.uid for _,e in v})==1 for v in m),'same title',sum(len({norm(e.title) for _,e in v})==1 for v in m),'same first title part',sum(len({re.split(r' - ',norm(e.title))[0] for _,e in v})==1 for v in m))
