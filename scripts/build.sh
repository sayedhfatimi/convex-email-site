#!/usr/bin/env bash
# Builds the site from one convex-email ref into public/: clones it fresh into src/, runs
# prepare-content.sh, then Hugo.
#   CE_REF   the ref to build from (required):
#              refs/tags/v<version>  production: exactly that tag; a branch of the same name never
#                                    wins, and a missing tag fails the build
#              <branch or tag>       previews and local builds: fetched by name
#            The rest of the build (footer, GitHub links) sees the short name (v<version>).
#   CE_REPO  where to clone from (default: GitHub; a local path works for local builds)
#   HUGO     hugo binary (default: .bin/hugo, else hugo on PATH)
#   PREVIEW_BASE_URL  only for preview builds: the address the preview is served at. It becomes
#            Hugo's baseURL (canonical and link-preview URLs, llms.txt, the markdown copies), and
#            public/_headers gets an `X-Robots-Tag: noindex` rule for every path.
# Always writes public/version.txt: the version in package.json at the ref, bare (0.1.8).
set -euo pipefail
cd "$(dirname "$0")/.."
: "${CE_REF:?set CE_REF to refs/tags/v<version>, or a convex-email branch or tag}"
CE_REPO="${CE_REPO:-https://github.com/sayedhfatimi/convex-email.git}"
HUGO="${HUGO:-$( [ -x .bin/hugo ] && echo .bin/hugo || echo hugo )}"
PREVIEW_BASE_URL="${PREVIEW_BASE_URL:-}"

# A ref name only: no options (-x), refspecs (a:b, +a) or revision syntax (a^, a~1).
if ! [[ "$CE_REF" =~ ^[A-Za-z0-9][A-Za-z0-9._/-]*$ ]] || ! git check-ref-format --allow-onelevel "$CE_REF"; then
  echo "error: CE_REF '$CE_REF' is not a branch or tag name" >&2
  exit 1
fi
if [ -n "$PREVIEW_BASE_URL" ] && ! [[ "$PREVIEW_BASE_URL" =~ ^https://[A-Za-z0-9.-]+/$ ]]; then
  echo "error: PREVIEW_BASE_URL must look like https://host/ (with the trailing slash)" >&2
  exit 1
fi

rm -rf public src
# A shallow fetch of the one ref; `git clone --branch <annotated tag>` warns. A full ref
# (refs/tags/…) matches only itself on the remote.
git init --quiet src
git -C src fetch --quiet --depth 1 "$CE_REPO" "$CE_REF"
git -C src -c advice.detachedHead=false checkout --quiet FETCH_HEAD
CE_REF="${CE_REF#refs/tags/}"
CE_REF="${CE_REF#refs/heads/}"
export CE_REF
scripts/prepare-content.sh

hugo_args=(build --quiet --cleanDestinationDir --destination public)
[ -n "$PREVIEW_BASE_URL" ] && hugo_args+=(--baseURL "$PREVIEW_BASE_URL")
"$HUGO" "${hugo_args[@]}"

jq -r .version data/build.json > public/version.txt
if [ -n "$PREVIEW_BASE_URL" ]; then
  # a preview must never be indexed; the header covers every file type, unlike a <meta> tag
  printf '\n# preview build: never indexed\n/*\n  X-Robots-Tag: noindex\n' >> public/_headers
fi
echo "built public/ from convex-email $CE_REF${PREVIEW_BASE_URL:+ (preview at $PREVIEW_BASE_URL)}"
