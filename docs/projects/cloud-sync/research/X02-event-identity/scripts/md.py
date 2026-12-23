import collections
D='/tmp/cloud-sync-spikes/event-identity/'
P=["UID only","UID, then title + start","Content first, no twin flag","Content first, with twin flag","Server id, today's matching","Server id, better matching","Title only"]
tot=collections.defaultdict(lambda:[0,0,0,0])
for i in range(5):
    T=collections.OrderedDict()
    for l in open(D+f'out.sim.{i}'):
        s,p,f,a,b,x,n=l.rstrip('\n').split('\t'); T.setdefault(s,{})[p]=(a,b)
        if s[0]!='0' and p in P:
            for z,w in((a,1),(b,0)):
                if w: 
                    v=[int(q) for q in z.split('/')]; t=tot[p,f]; t[3]+=1
                    for j in range(3): t[j]+=v[j]
    print('\n### '+f)
    for s,ps in T.items():
        print('|',s,'|',' | '.join(ps[p][0]+('' if ps[p][1]=='100/0/0' else f' [{ps[p][1]}]') for p in P),'|')
print()
fs=list(dict.fromkeys(f for _,f in tot))
for p in P: print(p.ljust(32),' | '.join('/'.join(str(round(tot[p,f][j]/tot[p,f][3])) for j in range(3)) for f in fs))
