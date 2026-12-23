import re, subprocess
from collections import namedtuple
Ev=namedtuple('Ev','uid title start end loc')
FOLD=re.compile(r'\r?\n[ \t]')
def parse(t, keep_dup=False):
    t=FOLD.sub('',t); out=[]
    for b in t.split('BEGIN:VEVENT')[1:]:
        b=b.split('END:VEVENT')[0]; p={}
        for line in b.splitlines():
            k,_,v=line.partition(':')
            k0=k.split(';')[0]
            if k0 in('UID','SUMMARY','DTSTART','DTEND','LOCATION') and k0 not in p: p[k0]=v.strip()
        if 'DTSTART' in p: out.append(Ev(p.get('UID',''),p.get('SUMMARY',''),p['DTSTART'],p.get('DTEND',''),p.get('LOCATION','')))
    return out
class Cat:
    def __init__(s,repo): s.p=subprocess.Popen(['git','-C',repo,'cat-file','--batch'],stdin=subprocess.PIPE,stdout=subprocess.PIPE)
    def get(s,sha):
        s.p.stdin.write((sha+'\n').encode()); s.p.stdin.flush()
        h=s.p.stdout.readline().split(); n=int(h[2]); d=s.p.stdout.read(n); s.p.stdout.read(1)
        return d.decode('utf8','replace')
def history(raw, want=lambda p:True):
    """path -> [(iso date, blob)] oldest first"""
    h={}; d=None
    for l in open(raw,encoding='utf8',errors='replace'):
        l=l.rstrip('\n')
        if l.startswith('C '): d=l.split()[2]
        elif l.startswith(':'):
            m,path=l.split('\t',1); f=m.split()
            if want(path): h.setdefault(path,[]).append((d,None if f[4]=='D' else f[3]))
    return h
