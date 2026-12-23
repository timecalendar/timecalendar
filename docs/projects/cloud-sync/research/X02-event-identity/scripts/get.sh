#!/usr/bin/env bash
curl -sSL -m 25 -A 'Mozilla/5.0 (research; one-off check)' -o "$1" -w "$1 %{http_code} %{size_download}\n" "$2" 2>&1 | tail -1
