# convex-email.dev (Hugo + Hextra)

The docs site for [convex-email](https://github.com/sayedhfatimi/convex-email): Email for Convex, both ways. This repo holds only the site. Every page is written in the convex-email repo (`docs/`, `CHANGELOG.md`) and copied in at build time from one ref, a tag in production. Pages stay plain, GitHub-readable markdown there; titles, sidebar order and edit links come from `nav.json` here.

Hugo **v0.171.0** (extended) lives in `.bin/` (not committed), installed by `scripts/install-hugo.sh` from the official GitHub release and checked against the SHA-256 pinned there. The **Hextra** theme is pinned at **v0.13.0** (copied into `themes/hextra/`, unmodified). It ships precompiled CSS, so no Node, npm or Dart Sass is needed.

| Path | What it does |
|---|---|
| `hugo.toml` | Site settings: GitHub heading IDs, inline HTML kept (`unsafe`), no `$` maths, HTML + sitemap + robots.txt (no taxonomies or RSS), the home page typed `docs` so the sidebar shows the whole tree, Hextra search, theme toggle and per-page edit links. The navbar shows the brand lockup (light and dark), every page's link preview is `brand/convex-email-og-light.png`, and the theme is imported under `[module]` so its own favicons, manifest and logos stay out of the site. |
| `nav.json` | Title and weight of every docs page, keyed by its path under `docs/` (`guides/README.md`). A docs page missing here fails the build; an entry whose file doesn't exist at the built ref is skipped. |
| `scripts/build.sh` | `CE_REF=<ref> [CE_REPO=<url or path>] [PREVIEW_BASE_URL=https://host/] scripts/build.sh`: fetches that ref into `src/`, runs `prepare-content.sh`, builds into `public/` and writes `public/version.txt` (the bare version from `package.json` at the ref). Production passes `refs/tags/v<version>`, so only that tag can match (never a same-named branch); previews pass a branch or tag name. `PREVIEW_BASE_URL` makes it a preview build: Hugo's `baseURL` is the preview's address and `public/_headers` gains `X-Robots-Tag: noindex` for every path. |
| `scripts/resolve-version.sh` | Prints `v<npm latest>` for `@sayedhfatimi/convex-email` after checking that convex-email has that tag; exits non-zero with a "registry" or "no tag" message otherwise. `NPM_LATEST_URL` and `CE_REPO` override where it looks. |
| `wrangler.jsonc` | The Worker `convex-email-site`: static assets from `public/` only (no script), no workers.dev route, Version URLs on (for previews). |
| `static/_headers` | Workers static-assets headers: the markdown copies and `llms*.txt` as `text/plain; charset=utf-8`. Copied to `public/` by Hugo; wrangler reads it and doesn't serve it. |
| `.github/workflows/deploy.yml` | Production: every 15 minutes (only when the variable `AUTO_DEPLOY` is `true` and `convex-email.dev/version.txt` isn't already npm latest), on pushes to main and by hand. Resolves the tag, builds from it with the analytics beacon, checks `version.txt` and links, runs the reference layout check (a warning in the job summary, never a gate), `wrangler deploy`. |
| `.github/workflows/preview.yml` | By hand with `ref` (a convex-email branch or tag): a preview build, link check, reference layout check, `wrangler versions upload --preview-alias docs`; the alias URL goes in the job summary. Never deploys. |
| `.github/workflows/ci.yml` | Pushes and pull requests: Biome, `bun test`, a build of the tag production would deploy, the link check, the reference layout check, a wrangler dry run. |
| `scripts/prepare-content.sh` | Fills `content/` from `src/`: `docs/**` (minus `docs/README.md` and `docs/brand/`), `README.md` → `_index.md`, front matter `{title, weight, editURL, repoPath}` from `nav.json`, comment-only lines dropped; the homepage from `home/_index.md` when present; `content/changelog/` from `CHANGELOG.md`. Also `static/brand/` (brand files), `assets/brand/icon-512.png` (for the favicons) and `data/build.json` (`ref`, `version`, `commit`, `siteCommit`, `builtAt`). |
| `scripts/install-hugo.sh` | Installs the pinned Hugo into `.bin/hugo`, checksum-verified; a no-op when it is already there. |
| `scripts/check-links.ts` | `bun scripts/check-links.ts public`: exits non-zero listing every internal `href`/`src` whose file or `#fragment` doesn't exist in the built site. |
| `scripts/check-links.test.ts` | `bun test`: the link checker on small fixtures, plus builds: `v0.1.8` (links leaving `docs/` go to GitHub at the ref; the homepage, preview image, footer, `version.txt` and `_headers`), a page missing from `nav.json`, comment lines, the analytics beacon only with its token, `refs/tags/…` against a same-named branch, preview builds, and `resolve-version.sh` against local registry files and repos. The reference layout build tests: `v0.1.11` (parameter rows, labels, entry headings, the search index, the reference sidebar and the docs sidebar's one link, all through `check-reference.ts`) and a fixture reference page (a decimal default stays whole; an unclosed paren never makes a row). |
| `home/_index.md` | The homepage (Hextra's `hextra-home` layout): hero, install line, "Get started" and "Live demo", what it does (Hextra feature cards) and what you can build (`use-case` cards, linking the guides). The only home of the homepage copy; copied to `content/_index.md` at build time. |
| `assets/css/custom.css` | The Valeon palette (from the dev-vault reader) on Hextra's variables, plus the homepage and footer styles and the "API reference" block (entry headings, labels, parameter rows, the reference sidebar; `scripts/check-reference.ts` guards the classes it styles). |
| `layouts/_partials/custom/head-end.html` | Theme colours, the preview image's size and alt text, and the Cloudflare Web Analytics beacon, only when `HUGO_CF_BEACON_TOKEN` is set at build time (Hextra writes the description, canonical, Open Graph and Twitter tags). |
| `layouts/_partials/custom/footer.html` | "Docs for v<version>" (the convex-email tree at the built ref), the build date, the convex-email and site commits, "A Valeon project". From `data/build.json`. |
| `layouts/_partials/head.html` | Hextra's `<head>` with one change: the homepage `<title>` is the page's own title (the tagline in `home/_index.md`), not just the site name. |
| `layouts/_partials/toc.html` | Hextra's table of contents with one change: a page whose only heading is its title gets no empty "On this page" block. |
| `layouts/_partials/favicons.html` | Favicons resized by Hugo from the brand icon (`icon-512.png`). |
| `layouts/_shortcodes/use-case.html` | A homepage card whose title links to a guide and whose text may hold links; falls back to another page, or no link, when the guide isn't in the built ref. |
| `layouts/robots.txt` | `robots.txt` with the sitemap's URL. |
| `layouts/single.html`, `list.html` | Hextra's docs layout for every page, without its `<h1>`: each page opens with its own `# heading`. The content comes from `reference/content.html`, and a reference page's `<main>` carries the `ce-ref` class (the reference styles hang off it). |
| `layouts/_markup/render-heading.html` | Hextra's heading hook with one change: on a reference page, an `##` or `###` heading that is only a code name gets `class="ce-entry"` (after `data-hextra-search-id`, so the search index still splits on it). |
| `layouts/_partials/reference/content.html` | The page HTML for `single.html` and `list.html`. On reference pages it rewrites the built HTML: a `**Label:**` paragraph becomes a `ce-label`, and a parameter list item (`` `name` (type), qualifier. ``) or a definition item (`` `term`: explanation ``) becomes a `ce-row` with name, type, default and qualifier. Anything else is left alone; the markdown copies and `llms*.txt` are unchanged. |
| `layouts/_partials/reference/sidebar.html` | The reference-only sidebar: the navbar links on mobile, "‹ Docs", the reference pages, and under the current page its entry headings. Used by `sidebar.html`. |
| `layouts/_partials/sidebar.html` | A copy of Hextra v0.13.0's sidebar with `convex-email:` changes: reference pages get the reference sidebar (`ce-ref-side`), and the docs sidebar shows the reference section as one plain link. |
| `scripts/check-reference.ts` | `bun scripts/check-reference.ts public`: exits non-zero, one line per problem, listing on the reference pages every h2/h3 that is a single code span (Hextra's anchor markup aside) without `ce-entry`, every `**Label:**` paragraph left untransformed, every item of a Parameters list (inside `<main>`, nested lists included) without `ce-row`, and every row other than a `ce-def` without a name or a type; a built site with no reference pages fails with "no reference pages". |
| `scripts/check-reference.test.ts` | `bun test`: `check-reference.ts` on small HTML fixtures: entry headings (a prose heading that mentions code is not one), untransformed labels, Parameters lists (nested lists, text-only labels, the walk stopping at `</main>`), rows without a name or type, definition rows, one-line output, and a site with no reference pages. |
| `layouts/_partials/utils/title.html` | A page's title: its `title`, else its first `# heading`, else its folder or file name. Used by the sidebar, breadcrumb and search. |
| `layouts/_markup/render-link.html` | Relative links resolved against the page's file in convex-email: `.md` inside `docs/` → its page (`README.md` → its folder); outside `docs/` → the file on GitHub at the built ref. |
| `.claude/launch.json` | `convex-email-site`: serves the built `public/` on http://127.0.0.1:4173 (`python3 -m http.server`). |
| `package.json`, `bun.lock`, `biome.json`, `bunfig.toml` | Dev tooling: wrangler (deploys), Biome, and `bun test` scoped to `scripts/` (`src/` holds convex-email's own tests). |

## Build locally

```bash
CE_REPO=~/Projects/convex-email CE_REF=v0.1.8 scripts/build.sh   # or leave CE_REPO unset to fetch from GitHub
CE_REF="refs/tags/$(scripts/resolve-version.sh)" scripts/build.sh  # what production builds now
bun scripts/check-links.ts public
bun scripts/check-reference.ts public
python3 -m http.server 4173 --directory public                     # preview the built site
hugo server --port 1313                                            # or live-reload (.bin/hugo, or hugo on PATH)
CE_REF=<tag> HUGO_CF_BEACON_TOKEN=<token> scripts/build.sh         # production adds the analytics beacon
```
