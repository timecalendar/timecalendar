#!/usr/bin/env bash
# What would one shared local Keycloak cost? Embedded database, no Postgres, 127.0.0.1:38181.
set -uo pipefail
IMG="${KC_IMAGE:-quay.io/keycloak/keycloak:26.8.4}"; N=cloud-sync-spike-kc-local; U=http://localhost:38181
now() { date +%s%N; }; since() { local ms=$(( ($(date +%s%N) - $1) / 1000000 )); echo "$((ms / 1000)).$(( (ms % 1000) / 100 ))s"; }
mem() { docker stats --no-stream --format '{{.MemUsage}}' "$1"; }
up() { until curl -sf -o /dev/null $U/realms/master; do sleep 0.3; [ "$(docker inspect -f '{{.State.Running}}' "$1")" = true ] || { echo "$1 died"; docker logs --tail 5 "$1"; return 1; }; done; }
echo "load average: $(cut -d' ' -f1-3 /proc/loadavg)"
echo "image on disk: $(docker image inspect $IMG --format '{{.Size}}' | numfmt --to=si)B; compressed layers: $(docker manifest inspect -v $IMG 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s),m=(Array.isArray(j)?j:[j]).find(x=>x.Descriptor.platform?.architecture==="amd64");console.log(Math.round((m.OCIManifest??m.SchemaV2Manifest).layers.reduce((a,l)=>a+l.size,0)/1e6)+"MB")})' 2>/dev/null)"
t=$(now); docker run -d --name $N --memory 640m -p 127.0.0.1:38181:8080 -e KC_BOOTSTRAP_ADMIN_USERNAME=admin -e KC_BOOTSTRAP_ADMIN_PASSWORD=admin $IMG start-dev >/dev/null
up $N && echo "first start (start-dev, builds itself): $(since $t)"; echo "memory after start: $(mem $N)"
t=$(now); docker restart $N >/dev/null; up $N; echo "restart of the same container: $(since $t)"
KC=$U node "$(dirname "$0")/10b-many-realms.mjs" || docker logs $N 2>&1 | grep -A12 ERROR | head -30
echo "memory with 24 realms: $(mem $N)"; docker rm -f -v $N >/dev/null
# Prebuilt image: the build step happens once.
mkdir -p out/img && printf 'FROM %s\nENV KC_DB=dev-file\nRUN /opt/keycloak/bin/kc.sh build\n' "$IMG" > out/img/Dockerfile
t=$(now); docker build -q -t cloud-sync-spike-kc-prebuilt out/img >/dev/null 2>&1 && echo "one-time image build: $(since $t)"
t=$(now); docker run -d --name $N --memory 512m -e JAVA_OPTS_KC_HEAP="-Xms64m -Xmx256m" -p 127.0.0.1:38181:8080 -e KC_BOOTSTRAP_ADMIN_USERNAME=admin -e KC_BOOTSTRAP_ADMIN_PASSWORD=admin cloud-sync-spike-kc-prebuilt start --optimized --http-enabled=true --hostname-strict=false >/dev/null
up $N && echo "first start, prebuilt image, 256 MB heap: $(since $t)"; sleep 3; echo "memory: $(mem $N)"
docker rm -f -v $N >/dev/null; docker rmi cloud-sync-spike-kc-prebuilt >/dev/null 2>&1; echo done
