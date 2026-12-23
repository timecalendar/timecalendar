"""ADE: what do <session> and <rep> mean, and do they shift when the activity changes?"""
import sys,re,collections
from icslib import *
from transitions import norm,week
def dec(u):
    m=re.match(r'ADE60([0-9a-f]+)$',u)
    if not m: return None
    s=bytes.fromhex(m[1]).decode('utf8','replace').rsplit('-',3)
    return (s[0],int(s[1]),int(s[2]),int(s[3])) if len(s)==4 and s[1].isdigit() and s[2].isdigit() and s[3].isdigit() else None
name,repo,raw=sys.argv[1:4]; c=Cat('/tmp/cloud-sync-spikes/event-identity/data/'+repo); st=collections.Counter(); ex=[]
for path,hs in history(raw).items():
    if path.startswith('test') or 'all.ical' in path: continue
    prev=None; last=None
    for d,b in hs:
        if b is None or b==last: continue
        last=b; now=d[:10].replace('-',''); g=collections.defaultdict(dict); n=0
        for e in parse(c.get(b)):
            k=dec(e.uid)
            if k: g[k[:2]][k[2:]]=e; n+=1
        if not n: st['empty/no ADE snapshot']+=1; continue
        st['snapshots']+=1
        for a,m in g.items():
            if len(m)<2: continue
            s=sorted(m.items()); st['multi activities']+=1
            st[' index order == time order']+= [x[1].start for x in s]==sorted(x.start for x in m.values())
            st[' only rep varies']+= len({k[0] for k in m})==1; st[' only session varies']+= len({k[1] for k in m})==1
        if prev:
            for a in set(prev)&set(g):
                o,w=prev[a],g[a]
                so={k:e.start for k,e in o.items()}; sw={k:e.start for k,e in w.items()}
                if so==sw: continue
                st['activity edits']+=1
                kept=set(so.values())&set(sw.values())
                rem=set(so.values())-set(sw.values()); add=set(sw.values())-set(so.values())
                kind='removed only' if rem and not add else 'added only' if add and not rem else 'moved (same count)' if len(rem)==len(add) else 'mixed'
                if not rem and not add: kind='pure renumbering'
                inv={}
                for k,v in sw.items(): inv.setdefault(v,k)
                shifted=[k for k,v in so.items() if v in kept and inv[v]!=k]
                st['edit: '+kind]+=1
                if shifted:
                    st['edit: '+kind+' -> other sessions renumbered']+=1; st['sessions renumbered']+=len(shifted)
                    wrong=[k for k in shifted if k in sw]; st['sessions whose uid now names ANOTHER session']+=len(wrong)
                    if len(ex)<4: ex.append((d[:10],a,kind,[(k,v[4:13]) for k,v in sorted(so.items())][:7],[(k,v[4:13]) for k,v in sorted(sw.items())][:7]))
        prev=g
print('=====',name)
for k,v in st.items(): print(f'{v:>8} {k}')
for x in ex: print('  ',*x,sep='\n     ')
