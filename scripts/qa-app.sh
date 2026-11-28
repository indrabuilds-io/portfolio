#!/usr/bin/env bash
# U6 QA for one app: waits for its dev server, then checks public pages and signed-in demo pages.
# Usage: bash scripts/qa-app.sh <app> <port>   → .shots/qa/<port>/public.txt + app.txt
app=$1; port=$2; base="http://localhost:$port"
root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"
for i in $(seq 1 60); do [ "$(curl -s -o /dev/null -w '%{http_code}' --max-time 90 $base/)" = "200" ] && break; sleep 3; done
pages=$(cd "apps/$app/app" && find . -name page.tsx | grep -v '\[' | sed 's|/page.tsx||; s|^\.||; s|/([a-z]*)||g' | sort)
public=$(echo "$pages" | grep -v '^/app' | sed 's|^$|/|' | tr '\n' ' ')
signed=$(echo "$pages" | grep '^/app' | tr '\n' ' ')
for p in $public $signed; do curl -s -o /dev/null --max-time 120 "$base$p"; done   # compile every page once first
mkdir -p ".shots/qa/$port"
export MSYS_NO_PATHCONV=1
timeout 1500 node scripts/qa.mjs "$base" $public > ".shots/qa/$port/public.txt" 2>&1
timeout 3600 node scripts/qa.mjs "$base" --demo --crawl $signed > ".shots/qa/$port/app.txt" 2>&1
echo "== $app public"; grep -v "^•" ".shots/qa/$port/public.txt" | sed 's/^.*@[0-9a-z-]*: //' | sort | uniq -c | sort -rn | cut -c1-260 | head -15
echo "== $app signed-in"; grep -v "^•" ".shots/qa/$port/app.txt" | sed 's/^.*@[0-9a-z-]*: //' | sort | uniq -c | sort -rn | cut -c1-260 | head -20
