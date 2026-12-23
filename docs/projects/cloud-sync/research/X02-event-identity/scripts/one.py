import sys,re,base64,subprocess,datetime,collections
from icslib import parse
repo,path,rx=sys.argv[1:4]
t=subprocess.run(['gh','api','-H','Accept: application/vnd.github.raw',f'repos/{repo}/contents/{path}'],capture_output=True).stdout.decode('utf8','replace')
ev=parse(t); mon=collections.Counter(); g=collections.defaultdict(list)
for e in ev:
    m=re.search(rx,e.uid)
    if m:
        d=datetime.date(int(e.start[:4]),int(e.start[4:6]),int(e.start[6:8])); g[m[1]].append((int(m[2]),e.start[:8])); mon[(d-datetime.timedelta(d.weekday()+7*int(m[2]))).isoformat()]+=1
print(path,len(ev),'events',len({e.uid for e in ev}),'uids; implied Monday of index 0',mon.most_common(4)); print('   ',[sorted(v)[:5] for v in list(g.values())[:3]])
