import re,collections
from icslib import *
from transitions import norm
R='/tmp/cloud-sync-spikes/event-identity/'; c=Cat(R+'data/heb.git-src'); H=history(R+'heb.raw')
for day in('2021-10-15','2022-01-20','2022-03-25','2022-10-15','2023-01-20'):
    g=collections.defaultdict(list); kinds=collections.Counter()
    for p,hs in H.items():
        b=None
        for d,x in hs:
            if d[:10]<=day: b=x
        if not b: continue
        k=p.rsplit('/',1)[0]; kinds[k]+=1
        for e in parse(c.get(b)):
            m=re.match(r'Cours-(\d+-\d+)-(.*)-Index',e.uid)
            if m and e.start[:8]>=day.replace('-',''): g[m[1]].append((p,k,e))
    m=[v for v in g.values() if len({p for p,_,_ in v})>1]; q=lambda f:sum(len({f(e) for _,_,e in v})==1 for v in m)
    print(day,dict(kinds),'course+week in 2+ files',len(m),'| same start',q(lambda e:e.start),'same uid',q(lambda e:e.uid),'same title',q(lambda e:norm(e.title)),'same first title part',q(lambda e:re.split(r' - ',norm(e.title))[0]))
    shape=collections.Counter()
    for v in m[:400]:
        ks=sorted({(k.rsplit('/',1)[1],len(re.split(r' - ',e.title))) for _,k,e in v}); shape[tuple(ks)]+=1
    print('   title part counts by export kind',shape.most_common(3), 'title sets nested',sum(1 for v in m if len({frozenset(re.split(r' - ',norm(e.title))) for _,_,e in v})>1))
