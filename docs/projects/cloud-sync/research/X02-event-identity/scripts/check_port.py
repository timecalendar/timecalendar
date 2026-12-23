import json,math
bad=0;nb=0
for c in json.load(open('/tmp/cloud-sync-spikes/event-identity/pairs.json')):
    a={e[0]:e for e in c['a']}; b={e[0]:e for e in c['b']}; now=c['now']; k=lambda e:tuple(e[1:])
    if len(b)!=len(c['b']): continue
    new=[u for u,e in b.items() if e[2]>=now and u not in a]; old=[u for u,e in a.items() if e[2]>=now and u not in b]
    th=max(5,math.ceil(len(b)/2)); ok={k(a[u]) for u in old}
    if len(new)>=th and sum(k(b[u]) in ok for u in new)>th:
        nb+=1; ka={k(e) for e in a.values()}; kb={k(e) for e in b.values()}
        new=[u for u,e in b.items() if e[2]>=now and k(e) not in ka]; old=[u for u,e in a.items() if e[2]>=now and k(e) not in kb]
    bad+= sorted(new)!=sorted(c['n']) or sorted(old)!=sorted(c['o'])
print('port mismatches',bad,'cases in content branch',nb)
