"""Edit made on a future class at snapshot i, checked at the last non-empty snapshot taken before the class day."""
import sys,collections,datetime,math
from multiprocessing import Pool
from icslib import *
from transitions import norm
name,repo,raw=sys.argv[1:4]; EVERY=int(sys.argv[4]) if len(sys.argv)>4 else 1; NED=8
R='/tmp/cloud-sync-spikes/event-identity/data/'+repo
_c=None
def key(e): return (e.start,e.end,e.title,e.loc)
def dt(s): return datetime.date(int(s[:4]),int(s[4:6]),int(s[6:8]))
def carry(prev,cur,ids,nxt,now):
    """port of findEventChanges used as an identity map. prev/cur: uid->Ev"""
    new=[e for u,e in cur.items() if e.start[:8]>=now and u not in prev]; old=[e for u,e in prev.items() if u not in cur and e.start[:8]>=now]
    th=max(5,math.ceil(len(cur)/2)); bad=False
    if len(new)>=th:
        ok={key(e) for e in old}; bad=sum(key(e) in ok for e in new)>th
    out={}
    bk={key(e):u for u,e in prev.items()} if bad else {}
    for u,e in cur.items():
        if bad: i=ids.get(bk.get(key(e)))
        else: i=ids.get(u)
        if i is None: i=nxt; nxt+=1
        out[u]=i
    return out,nxt,bad
def cf(r,by,K,twin):
    k=(norm(r.title),r.start); same=K.get(k,[])
    if r.uid in same: return r.uid
    l=[u for u in same if by[u].loc==r.loc]
    if len(l)==1: return l[0]
    if same and not twin: return same[0] if len(same)==1 else None
    u=by.get(r.uid)
    if u and (norm(u.title)==k[0] or u.start==r.start) and abs((dt(u.start)-dt(r.start)).days)<=120: return r.uid
    return None
def match(known,by,K,nxt):
    """better server matching, one to one: known id -> last seen Ev (gone classes included)"""
    out={}; left={}
    for i,r in known.items():                      # unchanged
        e=by.get(r.uid)
        if e and r.uid not in out and e.start==r.start and norm(e.title)==norm(r.title): out[r.uid]=i
        else: left[i]=r
    for useloc in(True,False):                     # same title + start, unique on both sides
        free=collections.defaultdict(list); want=collections.defaultdict(list)
        q=lambda e:(norm(e.title),e.start,e.loc if useloc else 0)
        ws={(norm(r.title),r.start) for r in left.values()}
        for k in ws:
            for u in K.get(k,[]):
                if u not in out: free[q(by[u])].append(u)
        for i,r in left.items(): want[q(r)].append(i)
        for k,us in free.items():
            if len(us)==1 and len(want.get(k,[]))==1: out[us[0]]=want[k][0]; del left[want[k][0]]
    for i,r in list(left.items()):                 # uid, with one agreeing field
        e=by.get(r.uid)
        if e and r.uid not in out and (norm(e.title)==norm(r.title) or e.start==r.start) and abs((dt(e.start)-dt(r.start)).days)<=120: out[r.uid]=i; del left[i]
    for u,e in by.items():
        if u not in out: out[u]=nxt; nxt+=1
    for u,i in out.items(): known[i]=by[u]
    return out,nxt
def work(a):
    global _c
    if _c is None: _c=Cat(R)
    path,hs=a; st=collections.Counter(); snaps=[]; last=None; ids={}; nxt=0; prev={}; known={}; nb=0
    for d,b in hs:
        if b is None or b==last: continue
        last=b; by={e.uid:e for e in parse(_c.get(b)) if not e.uid.startswith('Ferie') and not re.fullmatch(r'\d+',e.uid)}
        if not by: continue
        now=d[:10].replace('-',''); ids,nxt,bad=carry(prev,by,ids,nxt,now); st['refresh']+=1; st['refresh, bad-iCal branch']+=bad
        K=collections.defaultdict(list)
        for u,e in by.items(): K[(norm(e.title),e.start)].append(u)
        idb,nb=match(known,by,K,nb); snaps.append((now,by,ids,K,idb)); prev=by
    if len(snaps)<2: return st,collections.Counter()
    mv=collections.Counter(); n=len(snaps); idx=sorted({round(i*(n-2)/max(1,NED-1)) for i in range(NED)}) if n>2 else [0]
    for i in idx:
        now,by,id0,K0,b0=snaps[i]
        T=collections.Counter(norm(e.title) for e in by.values() if e.start[:8]>now)
        for u,e in by.items():
            day=e.start[:8]
            if day<=now: continue
            j=max((x for x in range(i+1,n) if snaps[x][0]<=day),default=None)
            if j is None: continue
            _,by2,id2,K,b2=snaps[j]
            if e.start>max(x.start for x in by2.values()) or e.start<min(x.start for x in by2.values()): st['class outside the later export window, skipped']+=1; continue
            st['edits']+=1; k=(norm(e.title),e.start)
            st['title + start shared with another class']+=len(K0[k])>1
            st['title-only: other future classes also hit']+=T[k[0]]-1
            there=len(K.get(k,[])); rev={v:x for x,v in id2.items()}; revb={v:x for x,v in b2.items()}; twin=len(K0[k])>1
            m=K.get(k,[])
            pol={'uid':u if u in by2 else None,'uid+fb':u if u in by2 else (m[0] if len(m)==1 else None),'content':cf(e,by2,K,twin),'server':rev.get(id0[u]),'better':revb.get(b0[u])}
            for p,x in pol.items():
                if x is None: o='4 lost: class still there at same title+start' if there else '5 orphan: no class at that title+start'
                else:
                    y=by2[x]; ky=(norm(y.title),y.start)
                    if ky==k: o='1 on a class with same title+start'
                    elif there: o='3 WRONG: other slot or title, though the original class is still there'
                    elif ky[0]==k[0] or ky[1]==k[1]: o='2 followed a move or a retitle'
                    else: o='2b title and start both differ'
                    if p=='uid' and ky[0]==k[0] and ky!=k and not there: mv[abs((dt(y.start)-dt(e.start)).days)]+=1
                st[p,o]+=1
                if o[0]=='2' and o[1]==' ':
                    old=[w for w in K0.get(ky,[]) if w!=u]
                    if old and ky[0]==k[0]: st[p,'  of 2: that class ALREADY existed at edit time under another uid']+=1
            if pol['content']!=pol['better']: st['content and better differ']+=1; st['content!=better',pol['content'] is None,pol['better'] is None]+=1
            if any(norm(x.title)==k[0] for x in by2.values()): st['title rule still matches something']+=1
    return st,mv
if __name__=='__main__':
    h=list(history(raw).items())[::EVERY]; tot=collections.Counter(); mv=collections.Counter()
    with Pool(8) as p:
        for s,m in p.imap_unordered(work,h,chunksize=2): tot+=s; mv+=m
    print('=====',name,'files',len(h)); 
    for k,v in tot.items():
        if isinstance(k,str): print(f'{v:>9} {k}')
    N=max(1,tot['edits'])
    outs=sorted({k[1] for k in tot if isinstance(k,tuple) and len(k)==2}); print({k:v for k,v in tot.items() if isinstance(k,tuple) and len(k)==3})
    for o in outs: print('  ',o.ljust(72),'  '.join(f"{p} {tot[p,o]} ({100*tot[p,o]/N:.2f}%)" for p in('uid','uid+fb','content','server','better')))
    c=0; s=sum(mv.values()); 
    if s: print('   moved with uid kept, days:', {q:sorted(mv.elements())[min(s-1,int(s*q))] for q in(.5,.9,.99,1)},'n',s)
