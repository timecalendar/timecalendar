import sys,re,collections,datetime
from icslib import *
name,repo,raw,rx=sys.argv[1:5]; rx=re.compile(rx); c=Cat('/tmp/cloud-sync-spikes/event-identity/data/'+repo)
for path,hs in history(raw).items():
    hs=[x for x in hs if x[1]]; ev=parse(c.get(hs[-1][1])); g=collections.defaultdict(list)
    for e in ev:
        m=rx.search(e.uid)
        if m: g[m[1]].append((int(m[2]),e.start))
    if not g: continue
    mon=collections.Counter(); 
    for v in g.values():
        for i,s in v:
            d=datetime.date(int(s[:4]),int(s[4:6]),int(s[6:8])); mon[(d-datetime.timedelta(d.weekday()+7*i)).isoformat()]+=1
    print(name,path,'snapshots',len(hs),'events',len(ev),'distinct uid',len({e.uid for e in ev}),'activities',len(g),'implied Monday of index 0:',mon.most_common(3))
