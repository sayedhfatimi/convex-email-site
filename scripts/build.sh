#!/usr/bin/env bash
# Builds the site from one convex-email ref into public/: clones it fresh into src/, runs
# prepare-content.sh, then Hugo.
#   CE_REF   tag or branch to build from (required; production passes the npm `latest` tag)
#   CE_REPO  where to clone from (default: GitHub; a local path works for local builds)
#   HUGO     hugo binary (default: .bin/hugo, else hugo on PATH)
set -euo pipefail
cd "$(dirname "$0")/.."
: "${CE_REF:?set CE_REF to a convex-email tag or branch}"
CE_REPO="${CE_REPO:-https://github.com/sayedhfatimi/convex-email.git}"
HUGO="${HUGO:-$( [ -x .bin/hugo ] && echo .bin/hugo || echo hugo )}"
export CE_REF

rm -rf public src
# A shallow fetch of the one ref (tag or branch); `git clone --branch <annotated tag>` warns.
git init --quiet src
git -C src fetch --quiet --depth 1 "$CE_REPO" "$CE_REF"
git -C src -c advice.detachedHead=false checkout --quiet FETCH_HEAD
scripts/prepare-content.sh
"$HUGO" build --quiet --cleanDestinationDir --destination public
echo "built public/ from convex-email $CE_REF"
