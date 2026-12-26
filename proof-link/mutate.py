import sys,shutil,subprocess,os
src,runner=sys.argv[1],sys.argv[2:]
E='ios/WatchEnvelope.swift';C='ios/WatchLinkCore.swift'
M=[
("1 no limit on the text",E,[("let room = maximumTextBytes + 1","let room = 80_000_000"),("(1...maximumTextBytes).contains(size)","size > 0")]),
("1 bytes that are not UTF-8",E,[("String(bytes: text.prefix(size), encoding: .utf8)","String(decoding: text.prefix(size), as: UTF8.self)")]),
("1 every build unpacks",C,[("isTestBuild(), let steps","let steps")]),
("2 the file is the only source",C,[("isAppInstalled ? keptRevision : nil","isAppInstalled ? folder.flatMap(Self.storedRevision) : nil")]),
("2 a restored value is not checked",C,[("      .flatMap(WatchEnvelope.validRevision)\n","")]),
("3 the folder is read when the context is handled",C,[("if folder.path == self.folder?.path { keptRevision = revision }","keptRevision = revision")]),
("3 the folder stays after the deactivation",C,[("    follow(nil)\n","")]),
("4 the clock alone",C,[("max(Int64(now().timeIntervalSince1970 * 1000), lastSentAt + 1)","Int64(now().timeIntervalSince1970 * 1000)")]),
("5 every transfer is cancelled",C,[(".filter { WatchEnvelope.isOurs($0.userInfo) }","")]),
]
bad=0
for name,f,subs in M:
    d='/tmp/mut'
    shutil.rmtree(d,ignore_errors=True); shutil.copytree(src,d)
    s=open(f'{d}/{f}').read()
    for a,b in subs:
        assert s.count(a)==1,(name,a); s=s.replace(a,b)
    open(f'{d}/{f}','w').write(s)
    r=subprocess.run(runner+[d],capture_output=True,text=True); out=(r.stdout+r.stderr).strip()
    caught='(line ' in out and 'passed' not in out
    bad+=not caught
    print(('caught  ' if caught else 'MISSED  ')+name+' -> '+out.splitlines()[-1][:170])
sys.exit(bad)
