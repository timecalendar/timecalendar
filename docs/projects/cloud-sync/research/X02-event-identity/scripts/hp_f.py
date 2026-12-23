import sys,re,collections
from multiprocessing import Pool
from icslib import *
from transitions import norm,week
R='/tmp/cloud-sync-spikes/event-identity/data/heb.git-src'; _c=None
U=re.compile(r'^Cours-(\d+)-(\d+)-(.*)-Index-Education$')
def work(a):
    global _c
    if _c is None:_c=Cat(R)
    path,hs=a; st=collections.Counter(); ex=[]; prev=None; last=None; ids={}
    days=set()
    for d,b in hs:
        if b is None: prev=None; continue
        if b==last: continue
        last=b; evs=[e for e in parse(_c.get(b)) if U.match(e.uid)]; now=d[:10].replace('-','')
        if not evs: st['snapshot without classes']+=1; continue
        by={e.uid:e for e in evs}; K={}
        for e in evs: K.setdefault((norm(e.title),e.start),[]).append(e.uid)
        if len(set(by))<len(evs): st['snapshots with a repeated uid']+=1
        if prev:
            f=0
            for u,e in prev.items():
                if e.start[:8]<=now or u in by: continue
                for v in K.get((norm(e.title),e.start),[]):
                    if v in prev: continue
                    a1,b1=U.match(u).groups(),U.match(v).groups()
                    why='+'.join(n for n,x,y in zip(('course id','week no','resource name'),a1,b1) if x!=y)
                    st['F because '+why]+=1; f+=1
                    if why=='resource name' and len(ex)<2: ex.append((path,d[:10],a1[2],b1[2]))
                    if why=='course id' and len(ex)<2: ex.append((path,d[:10],u,v,e.start))
                    break
            if f: st['refreshes with F']+=1
            if not set(prev)&set(by): st['refresh with classes both sides, no common uid']+=1
            fut=[e for e in prev.values() if e.start[:8]>now]
            if fut: st['refreshes with future classes']+=1; st['refreshes where any future class changed uid/slot/title']+= any(u.uid not in by or (norm(by[u.uid].title),by[u.uid].start)!=(norm(u.title),u.start) for u in fut)
        # year collisions: same uid used for a different slot more than 200 days apart
        for e in evs:
            o=ids.get(e.uid)
            if o is None: ids[e.uid]=e
            elif abs(int(e.start[:4])*365+int(e.start[4:6])*30-int(o.start[:4])*365-int(o.start[4:6])*30)>200: st['uid reused in another school year']+=1; ids[e.uid]=e; (len(ex)<3 and ex.append(('REUSE',path,o,e)))
        st['snap with classes']+=1; prev=by
    st['distinct uid per file']+=len(ids)
    return st,ex
if __name__=='__main__':
    h=history('/tmp/cloud-sync-spikes/event-identity/heb.raw'); t=collections.Counter(); ex=[]
    with Pool(8) as p:
        for s,e in p.imap_unordered(work,list(h.items()),chunksize=4): t+=s; ex+=e
    for k,v in t.most_common(): print(v,k)
    r=[x for x in ex if x[0]=='REUSE']; o=[x for x in ex if x[0]!='REUSE']
    for x in o[:8]+r[:4]: print(' ',x)
