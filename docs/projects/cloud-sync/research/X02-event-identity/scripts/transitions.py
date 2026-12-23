import sys,re,collections,datetime
from multiprocessing import Pool
from icslib import *
name,repo,raw=(sys.argv[1:4]+["","",""])[:3]
R='/tmp/cloud-sync-spikes/event-identity/data/'+repo
def norm(s): return re.sub(r'\s+',' ',s.replace('\\,',',')).strip().lower()
def week(s): return datetime.date(int(s[:4]),int(s[4:6]),int(s[6:8])).isocalendar()[:2]
_c=None
def work(a):
    global _c
    if _c is None: _c=Cat(R)
    path,hs=a; st=collections.Counter(); prev=None; prevd=None; lastblob=None; gone={}; ex=[]
    for d,b in hs:
        if b is None: prev=None; gone={}; continue
        if b==lastblob: continue
        lastblob=b; ev=parse(_c.get(b)); st['snap']+=1
        ev=[e for e in ev if not e.uid.startswith('Ferie') and not re.fullmatch(r'\d+',e.uid)]
        by={}; K={}
        for e in ev:
            if e.uid in by and by[e.uid]!=e: st['dup uid in one feed']+=1
            by[e.uid]=e; K.setdefault((norm(e.title),e.start),set()).add(e.uid)
        now=d[:10].replace('-','')
        if prev is not None:
            pby,pK=prev
            if not by or not set(by)&set(pby) and len(pby)>=5:
                st['pairs with zero common uid']+=1
            fut=[e for u,e in pby.items() if e.start[:8]>now]
            same=0
            # skip whole-period swaps: they are counted apart
            if by and fut:
                last=max(e.start for e in by.values())
                for u,e in pby.items():
                    if e.start[:8]<=now or e.start>last: continue
                    st['future events compared']+=1
                    k=(norm(e.title),e.start); n=by.get(u)
                    if n is not None:
                        nk=(norm(n.title),n.start)
                        if nk==k:
                            st['A same uid, same title+start']+=1
                            if n.loc!=e.loc: st['A1  room changed']+=1
                            if n.end!=e.end: st['A2  end changed']+=1
                        elif k in K:
                            st['B uid now on ANOTHER class, old one still there under other uid']+=1
                            if len(ex)<3: ex.append((path,d[:10],e,n,sorted(K[k])))
                        elif nk[0]==k[0]:
                            w='same week' if week(e.start)==week(n.start) else 'other week'
                            st['C moved, uid followed ('+w+')']+=1
                        elif nk[1]==k[1]: st['D retitled, same slot, uid followed']+=1
                        else: st['E title AND start changed, same uid']+=1
                    elif k in K:
                        st['F uid changed, class still at same title+start']+=1
                    else:
                        same_slot=[x for x in by.values() if x.start==e.start and x.uid not in pby]
                        cand=[x for x in by.values() if norm(x.title)==k[0] and x.uid not in pby]
                        if len(cand)==1: st['G uid gone, ONE new event with same title elsewhere']+=1
                        elif cand: st['G2 uid gone, several new events with same title']+=1
                        elif len(same_slot)==1: st['H uid gone, one new event at same slot, other title']+=1
                        else: st['I uid gone, nothing similar']+=1
                        gone[u]=(e,d)
            for u in list(gone):
                if u in by and by[u] is not None and gone[u][1]!=d:
                    e,_=gone.pop(u); n=by[u]
                    st['R uid came back: '+('same title+start' if (norm(n.title),n.start)==(norm(e.title),e.start) else 'same title, other start' if norm(n.title)==norm(e.title) else 'other title')]+=1
        prev=(by,K)
    return st,ex
if __name__=='__main__':
    h=history(raw); tot=collections.Counter(); ex=[]
    with Pool(8) as p:
        for s,e in p.imap_unordered(work,list(h.items()),chunksize=4): tot+=s; ex+=e
    print('=====',name); 
    for k,v in sorted(tot.items()): print(f'{v:>10} {k}')
    for x in ex[:6]: print('  ex',x)
