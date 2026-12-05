#!/usr/bin/env bash
# Prints the tag production builds from: v<version> of npm's `latest` for @sayedhfatimi/convex-email,
# after checking that convex-email has that tag. The build then fetches refs/tags/v<version>.
# Exits non-zero, with a message on stderr and nothing on stdout, when:
#   - the registry can't be read, or its answer has no usable version ("registry" in the message);
#   - convex-email has no tag v<version>, or its tags can't be listed ("no tag" in the message).
# Production never falls back to another ref.
#   CE_REPO          where to look for the tag (default: GitHub; a local path works)
#   NPM_LATEST_URL   the registry document to read (default: npm's `latest` for the package)
set -euo pipefail
CE_REPO="${CE_REPO:-https://github.com/sayedhfatimi/convex-email.git}"
NPM_LATEST_URL="${NPM_LATEST_URL:-https://registry.npmjs.org/@sayedhfatimi%2fconvex-email/latest}"
export GIT_TERMINAL_PROMPT=0 # a missing GitHub repo asks for credentials; fail instead

if ! doc=$(curl -fsS --retry 3 --max-time 30 "$NPM_LATEST_URL"); then
  echo "error: could not read the npm registry ($NPM_LATEST_URL)" >&2
  exit 1
fi
version=$(jq -r '.version // empty' <<<"$doc" 2>/dev/null || true)
# semver: major.minor.patch with an optional prerelease; anything else is not a tag we build
if ! [[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?$ ]]; then
  echo "error: the npm registry's answer has no usable version ($NPM_LATEST_URL): '${version:0:80}'" >&2
  exit 1
fi

tag="v$version"
if ! refs=$(git ls-remote --tags "$CE_REPO" "refs/tags/$tag"); then
  echo "error: no tag $tag can be confirmed: listing the tags of $CE_REPO failed (npm latest is $version)" >&2
  exit 1
fi
if ! grep -qE "[[:space:]]refs/tags/${tag//./\\.}$" <<<"$refs"; then
  echo "error: no tag $tag in $CE_REPO (npm latest is $version); production builds only from that tag" >&2
  exit 1
fi
echo "$tag"
