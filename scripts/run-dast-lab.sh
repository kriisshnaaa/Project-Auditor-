#!/usr/bin/env bash
# Fixed synthetic fixture only. No target argument, no host network, no secrets.
set -euo pipefail
if (($#)); then echo "This lab accepts no arguments." >&2; exit 2; fi
root="$(cd -- "$(dirname -- "$0")/.." && pwd)"
zap_image='ghcr.io/zaproxy/zaproxy@sha256:781a2bdaea47324e7bab583e2263f21d257b0aee61ed51521a5be45f5f5081ef'
node_image='node:24-bookworm-slim'
lab='' scanner=''
tmp="$(mktemp -d)"
cleanup() {
  if [[ -n "$scanner" ]]; then docker rm -f "$scanner" >/dev/null 2>&1 || true; fi
  if [[ -n "$lab" ]]; then docker rm -f "$lab" >/dev/null 2>&1 || true; fi
  rm -rf -- "$tmp"
}
trap cleanup EXIT
# Pull approved images before creating the offline namespace.
docker pull "$node_image"
docker pull "$zap_image"
lab="$(docker run -d --init --network none --read-only --cap-drop ALL --security-opt=no-new-privileges --pids-limit 64 --memory 256m --cpus 1 --user 1000:1000 \
  --mount "type=bind,src=$root/fixtures/dast-lab/lab.ts,dst=/fixture/lab.ts,readonly" "$node_image" node --experimental-strip-types /fixture/lab.ts)"
[[ "$(docker inspect --format '{{.HostConfig.NetworkMode}}' "$lab")" == none ]]
ready=0
for _ in {1..20}; do
  if docker exec "$lab" node -e 'fetch("http://127.0.0.1:17888/lab/clean/sql?q=apple",{signal:AbortSignal.timeout(1000)}).then(r=>{if(!r.ok)process.exitCode=1}).catch(()=>{process.exitCode=1})'; then ready=1; break; fi
  sleep 1
done
[[ "$ready" == 1 ]] || { echo "Disposable lab did not start." >&2; exit 1; }
scanner="$(docker create --init --network "container:$lab" --cap-drop ALL --security-opt=no-new-privileges --pids-limit 256 --memory 2g --cpus 2 --user 1000:1000 \
  --mount "type=bind,src=$root/fixtures/dast-lab/zap-plan.yaml,dst=/zap/wrk/zap-plan.yaml,readonly" \
  "$zap_image" sh -c 'mkdir -p /tmp/auditor-dast-lab && zap.sh -cmd -silent -autorun /zap/wrk/zap-plan.yaml')"
[[ "$(docker inspect --format '{{.HostConfig.NetworkMode}}' "$scanner")" == "container:$lab" ]]
# Hard host-side limit supplements the fixed plan's internal deadline.
timeout --kill-after=5s 300s docker start -a "$scanner" >"$tmp/zap.log" 2>&1 || { echo "Disposable ZAP run failed or exceeded its deadline." >&2; exit 1; }
[[ "$(docker inspect --format '{{.State.ExitCode}}' "$scanner")" == 0 ]] || { echo "Disposable ZAP returned a failure." >&2; exit 1; }
docker cp "$scanner:/tmp/auditor-dast-lab/zap-lab-report.json" "$tmp/report.json"
# Report contains only synthetic fixture data. Never persist or upload raw evidence.
node --experimental-strip-types --input-type=module - "$tmp/report.json" "$root" <<'JS'
import {readFile,stat} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
const [path,root]=process.argv.slice(2);
if((await stat(path)).size>1024*1024)throw Error('Lab report too large');
const {scoreDastLabReport}=await import(pathToFileURL(root+'/fixtures/dast-lab/lab.ts').href);
const score=scoreDastLabReport(await readFile(path,'utf8'));
console.log(JSON.stringify(score));
if(!score.pass)process.exitCode=1;
JS
