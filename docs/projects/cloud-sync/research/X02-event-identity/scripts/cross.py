import sys,collections
from icslib import *
from transitions import norm
R='/tmp/cloud-sync-spikes/event-identity/'
for n,repo,step in(('metis','metis',1),('magloire','magloire',1),('heb','heb.git-src',1)):
    c=Cat(R+'data/'+repo); g=collections.defaultdict(lambda:collections.defaultdict(set)); lastd=collections.defaultdict(list)
    for p,hs in history(R+n+'.raw').items():
        if hs and hs[-1][1]: lastd[hs[-1][0]].append((p,hs[-1][1]))
    # only files whose last version comes from the same commit, so timing differences do not count
    d,files=max(lastd.items(),key=lambda x:len(x[1]))
    for p,b in files:
        for e in parse(c.get(b)): 
            if not e.uid.startswith('Ferie'): g[(norm(e.title),e.start,e.end,e.loc)][p].add(e.uid)
    m=[v for v in g.values() if len(v)>1 and all(len(x)==1 for x in v.values())]
    same=sum(len(set().union(*v.values()))==1 for v in m)
    core=sum(len({'-'.join(u.split('-')[:3]) for x in v.values() for u in x})==1 for v in m)
    print(n,d[:10],'files',len(files),'classes seen in 2+ files',len(m),'same uid everywhere',same,'same first 3 uid parts',core)
