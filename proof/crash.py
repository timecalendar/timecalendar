import json, sys
head, body = open(sys.argv[1]).read().split("\n", 1)
r = json.loads(body)
print("report", r.get("captureTime"), r.get("exception"), r.get("termination"), r.get("asi"))
images = [i.get("name") for i in r["usedImages"]]
def show(frames):
    for f in frames[:45]:
        print("   ", images[f["imageIndex"]], f.get("symbol", hex(f["imageOffset"])), f.get("sourceFile", ""), f.get("sourceLine", ""))
if r.get("lastExceptionBacktrace"):
    print("  exception"); show(r["lastExceptionBacktrace"])
t = r["threads"][r.get("faultingThread", 0)]
print("  thread", t.get("name") or t.get("queue")); show(t["frames"])
