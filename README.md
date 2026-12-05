# convex-email.dev (Hugo + Hextra)

The docs site for [convex-email](https://github.com/sayedhfatimi/convex-email): Email for Convex, both ways. This repo holds only the site. Every page is written in the convex-email repo (`docs/`, `CHANGELOG.md`) and copied in at build time from one ref, a tag in production. Pages stay plain, GitHub-readable markdown there; titles, sidebar order and edit links come from `nav.json` here.

Hugo **v0.171.0** (extended) lives in `.bin/` (not committed), installed by `scripts/install-hugo.sh` from the official GitHub release and checked against the SHA-256 pinned there. The **Hextra** theme is pinned at **v0.13.0** (copied into `themes/hextra/`, unmodified). It ships precompiled CSS, so no Node, npm or Dart Sass is needed.

| Path | What it does |
|---|---|
| `hugo.toml` | Site settings: GitHub heading IDs, inline HTML kept (`unsafe`), no `$` maths, HTML + sitemap + robots.txt (no taxonomies or RSS), the home page typed `docs` so the sidebar shows the whole tree, Hextra search, theme toggle and per-page edit links. |
| `nav.json` | Title and weight of every docs page, keyed by its path under `docs/` (`guides/README.md`). A docs page missing here fails the build; an entry whose file doesn't exist at the built ref is skipped. |
| `scripts/build.sh` | `CE_REF=<tag or branch> [CE_REPO=<url or path>] scripts/build.sh`: fetches that ref into `src/`, runs `prepare-content.sh`, builds into `public/`. |
| `scripts/prepare-content.sh` | Fills `content/` from `src/`: `docs/**` (minus `docs/README.md` and `docs/brand/`), `README.md` → `_index.md`, front matter `{title, weight, editURL, repoPath}` from `nav.json`, comment-only lines dropped; the homepage from `home/_index.md` when present; `content/changelog/` from `CHANGELOG.md`. Also `static/brand/` (brand files) and `data/build.json` (`ref`, `version`, `commit`). |
| `scripts/install-hugo.sh` | Installs the pinned Hugo into `.bin/hugo`, checksum-verified; a no-op when it is already there. |
| `scripts/check-links.ts` | `bun scripts/check-links.ts public`: exits non-zero listing every internal `href`/`src` whose file or `#fragment` doesn't exist in the built site. |
| `scripts/check-links.test.ts` | `bun test`: the link checker on small fixtures, plus builds: `v0.1.8` (links leaving `docs/` go to GitHub at the ref), a page missing from `nav.json`, comment lines. |
| `layouts/single.html`, `list.html` | Hextra's docs layout for every page, without its `<h1>`: each page opens with its own `# heading`. |
| `layouts/_partials/utils/title.html` | A page's title: its `title`, else its first `# heading`, else its folder or file name. Used by the sidebar, breadcrumb and search. |
| `layouts/_markup/render-link.html` | Relative links resolved against the page's file in convex-email: `.md` inside `docs/` → its page (`README.md` → its folder); outside `docs/` → the file on GitHub at the built ref. |
| `package.json`, `bun.lock`, `biome.json`, `bunfig.toml` | Dev tooling: wrangler (deploys), Biome, and `bun test` scoped to `scripts/` (`src/` holds convex-email's own tests). |

## Build locally

```bash
CE_REPO=~/Projects/convex-email CE_REF=v0.1.8 scripts/build.sh   # or leave CE_REPO unset to fetch from GitHub
bun scripts/check-links.ts public
hugo server --port 1313                                            # preview (.bin/hugo, or hugo on PATH)
```
