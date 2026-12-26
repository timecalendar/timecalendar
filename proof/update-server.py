# Proof only: one signed update of expo-updates, from an `expo export` directory.
import base64, hashlib, http.server, json, os, subprocess, sys, uuid
dist, key, config = sys.argv[1:4]
base = "http://localhost:8099"
meta = json.load(open(f"{dist}/metadata.json"))["fileMetadata"]["ios"]
def asset(path, ext, kind):
    data = open(f"{dist}/{path}", "rb").read()
    return {"hash": base64.urlsafe_b64encode(hashlib.sha256(data).digest()).decode().rstrip("="),
            "key": hashlib.md5(data).hexdigest(), "contentType": kind, "fileExtension": ext, "url": f"{base}/{path}"}
manifest = json.dumps({
    "id": str(uuid.uuid4()), "createdAt": "2030-01-01T00:00:00.000Z", "runtimeVersion": "proof",
    "launchAsset": asset(meta["bundle"], ".bundle", "application/javascript"),
    "assets": [asset(a["path"], "." + a["ext"], "application/octet-stream") for a in meta["assets"]],
    "metadata": {}, "extra": {"expoClient": json.load(open(config))}}).encode()
open("/tmp/manifest", "wb").write(manifest)
sig = base64.b64encode(subprocess.check_output(["openssl", "dgst", "-sha256", "-sign", key, "/tmp/manifest"])).decode()
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a): super().__init__(*a, directory=dist)
    def do_GET(self):
        if self.path != "/manifest": return super().do_GET()
        self.send_response(200)
        for k, v in {"content-type": "application/expo+json", "expo-protocol-version": "1", "expo-sfv-version": "0",
                     "cache-control": "private, max-age=0", "content-length": str(len(manifest)),
                     "expo-signature": f'sig="{sig}", keyid="main", alg="rsa-v1_5-sha256"'}.items(): self.send_header(k, v)
        self.end_headers(); self.wfile.write(manifest)
http.server.ThreadingHTTPServer(("127.0.0.1", 8099), H).serve_forever()
