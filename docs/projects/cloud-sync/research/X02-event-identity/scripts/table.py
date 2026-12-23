import collections
D='/tmp/cloud-sync-spikes/event-identity/'; T=collections.OrderedDict(); 
for i in range(5):
    for l in open(D+f'out.sim.{i}'):
        s,p,f,a,b,x,n=l.rstrip('\n').split('\t'); T.setdefault(s,collections.OrderedDict()).setdefault(p,[]).append((a,b,x,n))
for s,ps in T.items():
    print('##',s,'n=',next(iter(ps.values()))[0][3])
    for p,v in ps.items(): print(p.ljust(37),''.join(a.ljust(12) for a,_,_,_ in v),'| sib',''.join(b.ljust(12) for _,b,_,_ in v), ('extra '+v[0][2]) if p=='Title only' else '')
