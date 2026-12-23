import sys,re,collections,datetime
from icslib import *
R='/tmp/cloud-sync-spikes/event-identity/data/heb.git-src'
h=history('/tmp/cloud-sync-spikes/event-identity/heb.raw',lambda p:p.startswith('export-cours/'))
c=Cat(R); U=re.compile(r'^Cours-(\d+)-(\d+)-(.*)-Index-Education$')
rel=collections.defaultdict(collections.Counter); perweek=collections.Counter(); oth=collections.Counter(); names=collections.Counter()
for p,hs in h.items():
    hs=[x for x in hs if x[1]]
    if not hs: continue
    d,b=hs[-1]; t=c.get(b); prod=re.search(r'HYPERPLANNING (\d+)',t); yr=prod[1] if prod else '?'
    for e in parse(t):
        m=U.match(e.uid)
        if not m: oth[re.sub(r'\d+','N',e.uid)[:60]]+=1; continue
        dt=datetime.date(int(e.start[:4]),int(e.start[4:6]),int(e.start[6:8])); mon=dt-datetime.timedelta(dt.weekday())
        acad=dt.year if dt.month>=8 else dt.year-1
        rel[acad][(mon-datetime.timedelta(7*(int(m[2])-1))).isoformat()]+=1
    if any(U.match(e.uid) and U.match(e.uid)[3]!=p.split('/')[-1][:-4] for e in parse(t)): names[(p.split('/')[-1][:-4], U.match(parse(t)[0].uid)[3] if U.match(parse(t)[0].uid) else None)]+=1
for a,v in sorted(rel.items()): print('academic',a,'implied Monday of index 1:',v.most_common(5))
print('other uids',oth.most_common(6)); print('name mismatch examples',list(names)[:8])
