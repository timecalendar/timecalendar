"""How titles change while uid and slot stay: is it only spacing/case, and does the first part of the title survive?"""
import sys,re,collections
from multiprocessing import Pool
from icslib import *
from transitions import norm
name,repo,raw=sys.argv[1:4]; EV=int(sys.argv[4]) if len(sys.argv)>4 else 1
R='/tmp/cloud-sync-spikes/event-identity/data/'+repo; _c=None
def work(a):
    global _c
    if _c is None: _c=Cat(R)
    st=collections.Counter(); prev=None; last=None; courses=collections.defaultdict(set)
    for d,b in a[1]:
        if not b or b==last: continue
        last=b; by={e.uid:e for e in parse(_c.get(b)) if not e.uid.startswith('Ferie')}
        if prev:
            for u,e in prev.items():
                n=by.get(u)
                if n and n.start==e.start and n.title!=e.title:
                    st['title text changed']+=1
                    if norm(n.title)==norm(e.title): st['only spacing or case']+=1
                    s=lambda t:re.split(r' - |\\n| – | — ',norm(t))[0]
                    if s(n.title)==s(e.title): st['first segment kept']+=1
        for e in by.values(): st['segments',min(6,len(re.split(r' - ',e.title)))]+=1
        prev=by
    return st
if __name__=='__main__':
    t=collections.Counter()
    with Pool(4) as p:
        for s in p.imap_unordered(work,list(history(raw).items())[::EV],chunksize=2): t+=s
    print(name,dict(t))
