import re,sys,html
for f in sys.argv[2:]:
    t=open(f,encoding='utf8',errors='replace').read(); t=re.sub(r'(?s)<(script|style).*?</\1>','',t); t=html.unescape(re.sub(r'<[^>]+>',' ',t)); print('==',f,re.sub(r'\s+',' ',t)[:int(sys.argv[1])])
