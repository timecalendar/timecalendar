#!/usr/bin/env bash
# Removes only the containers and the network this spike created.
P=cloud-sync-spike-kc
docker rm -f -v $P $P-db $P-mail $P-idp 2>/dev/null
docker network rm $P-net 2>/dev/null
true
