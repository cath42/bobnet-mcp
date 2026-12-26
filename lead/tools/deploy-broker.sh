#!/bin/bash
# deploy-broker.sh <commit>   deploys the broker from a clean tree of a commit that has landed on v2, and removes that tree whatever happens
set -euo pipefail
cd "$(dirname "$0")/../.."
C=$(git rev-parse --short "$1^{commit}")
git merge-base --is-ancestor "$C" origin/v2 || { echo "$C isn't on origin/v2: land it first"; exit 1; }
D=$(mktemp -d "/tmp/bobnet-deploy-$C.XXXX"); trap 'rm -rf "$D"' EXIT
git archive "$C" | tar -x -C "$D"
cd "$D"; pnpm install --frozen-lockfile 2>&1 | tail -1
cd packages/broker
live() { npx wrangler deployments list 2>&1 | grep '100%' | tail -1; }
echo "before: $(live)"
if ! pnpm run deploy > "$D/deploy.log" 2>&1; then cat "$D/deploy.log"; echo "THE DEPLOY FAILED; live: $(live)"; exit 1; fi
grep -E 'Uploaded|Deployed|Version ID' "$D/deploy.log"
echo "after:  $(live)"; date
