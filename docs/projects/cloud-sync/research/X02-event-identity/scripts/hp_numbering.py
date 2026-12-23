import sys,re,collections; sys.path.insert(0,'.')
from icslib import *
R='/tmp/cloud-sync-spikes/event-identity/data/heb.git-src'
h=history('/tmp/cloud-sync-spikes/event-identity/heb.raw',lambda p:p.startswith('export-cours/'))
print('files',len(h),'snapshots',sum(map(len,h.values())))
c=Cat(R); U=re.compile(r'^Cours-(\d+)-(\d+)-(.*)-Index-Education$')
st=collections.Counter(); first=collections.Counter()
import datetime
for p,hs in h.items():
    hs=[x for x in hs if x[1]]
    if not hs: continue
    ev=parse(c.get(hs[-1][1])); g=collections.defaultdict(list)
    for e in ev:
        m=U.match(e.uid)
        if not m: st['other uid']+=1; continue
        g[m[1]].append((int(m[2]),e.start)); st['name==file' if m[3]==p.split('/')[-1][:-4] else 'name!=file']+=1
    for k,v in g.items():
        v.sort(); s=[x[1] for x in v]; i=[x[0] for x in v]
        st['course']+=1; st['chrono']+= s==sorted(s); st['contiguous from 1']+= i==list(range(1,len(i)+1)); st['multi']+=len(v)>1
        st['multi contiguous']+= len(v)>1 and i==list(range(1,len(i)+1)); first[i[0]]+=1
print(st); print('first index',first.most_common(8))
