import { afterAll, describe, expect, test } from "bun:test";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const root = join(import.meta.dir, "..");
const temps: string[] = [];
afterAll(() => {
  for (const dir of temps) rmSync(dir, { recursive: true, force: true });
});

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "ce-site-test-"));
  temps.push(dir);
  return dir;
}

/** Writes `files` (path → contents) under a fresh temp dir and returns the dir. */
function fixture(files: Record<string, string>): string {
  const dir = tempDir();
  for (const [path, contents] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), contents);
  }
  return dir;
}

function checkLinks(dir: string) {
  const run = Bun.spawnSync(["bun", "scripts/check-links.ts", dir], {
    cwd: root,
  });
  return {
    code: run.exitCode,
    out: run.stdout.toString() + run.stderr.toString(),
  };
}

const page = (body: string) =>
  `<!doctype html><html><body>${body}</body></html>`;

describe("check-links", () => {
  test("reports a missing page", () => {
    const dir = fixture({
      "index.html": page(
        `<a href="/guides/">ok</a><a href="/nope/">missing</a><img src="/img/gone.png">`,
      ),
      "guides/index.html": page("guides"),
    });
    const { code, out } = checkLinks(dir);
    expect(code).not.toBe(0);
    expect(out).toContain("/nope/");
    expect(out).toContain("/img/gone.png");
    expect(out).not.toContain(`"/guides/"`);
  });

  test("reports a missing fragment", () => {
    const dir = fixture({
      "index.html": page(
        `<a href="/a/#here">ok</a><a href="/a/#gone">missing</a><a href="#top">self</a>`,
      ),
      "a/index.html": page(`<h2 id="here">Here</h2>`),
    });
    const { code, out } = checkLinks(dir);
    expect(code).not.toBe(0);
    expect(out).toContain("/a/#gone");
    expect(out).toContain("#top");
    expect(out).not.toContain("/a/#here");
  });

  test("accepts trailing-slash folders", () => {
    const dir = fixture({
      "index.html": page(
        `<a href="/a/">slash</a><a href="/a">bare</a><a href="a/b/">relative</a>`,
      ),
      "a/index.html": page(`<a href="../">up</a><a href="b/#x">down</a>`),
      "a/b/index.html": page(`<p id="x">x</p>`),
    });
    const { code, out } = checkLinks(dir);
    expect(out).toStartWith("ok:");
    expect(code).toBe(0);
  });

  test("ignores external links", () => {
    const dir = fixture({
      "index.html": page(
        `<a href="https://example.com/nope/">a</a><a href="http://example.com">b</a>` +
          `<a href="mailto:x@example.com">c</a><script src="//cdn.example.com/x.js"></script>`,
      ),
    });
    const { code, out } = checkLinks(dir);
    expect(out).toStartWith("ok:");
    expect(code).toBe(0);
  });
});

const SITE_FILES = [
  "hugo.toml",
  "nav.json",
  "layouts",
  "scripts",
  "themes",
  "home",
  "assets",
];

/**
 * Runs scripts/build.sh in a temp copy of the site, so the repo's own src/, content/, public/,
 * static/brand/ and data/ are never touched. Returns the copy's dir with the build's output.
 */
function build(env: Record<string, string>) {
  const site = tempDir();
  for (const name of SITE_FILES) {
    if (existsSync(join(root, name))) {
      cpSync(join(root, name), join(site, name), { recursive: true });
    }
  }
  const pinned = join(root, ".bin/hugo");
  const run = Bun.spawnSync([join(site, "scripts/build.sh")], {
    cwd: site,
    env: {
      ...process.env,
      ...(existsSync(pinned) ? { HUGO: pinned } : {}),
      ...env,
    },
  });
  return {
    code: run.exitCode,
    out: run.stdout.toString() + run.stderr.toString(),
    site,
  };
}

describe("build", () => {
  test(
    "renders v0.1.8: links that leave docs/ point at GitHub at the ref, the rest stay on the site",
    () => {
      const { code, out, site } = build({
        CE_REF: "v0.1.8",
        HUGO_CF_BEACON_TOKEN: "",
      });
      expect(out).not.toContain("ERROR");
      expect(code).toBe(0);

      const home = readFileSync(join(site, "public/index.html"), "utf8");
      expect(home).toContain("Email for Convex, both ways.");
      expect(home).toContain(
        `<meta property="og:image" content="https://convex-email.dev/brand/convex-email-og-light.png">`,
      );
      expect(home).not.toContain("cloudflareinsights");
      // the footer: the release these docs are for, and the commits they were built from
      expect(home).toContain(
        `<a href="https://github.com/sayedhfatimi/convex-email/tree/v0.1.8" target="_blank" rel="noreferrer">Docs for v0.1.8</a>`,
      );
      expect(home).toContain("site <code>unknown</code>"); // a temp copy isn't a checkout
      expect(home).toContain("A Valeon project");

      const desk = readFileSync(
        join(site, "public/guides/support-desk/index.html"),
        "utf8",
      );
      expect(desk).toContain(
        "https://github.com/sayedhfatimi/convex-email/blob/v0.1.8/example/convex/guides/supportDesk.ts",
      );
      expect(desk).toContain(
        "https://github.com/sayedhfatimi/convex-email/blob/v0.1.8/README.md#tenants",
      );
      expect(desk).toContain(
        "<title>Build a support desk – convex-email</title>",
      );
      expect(desk).toContain(
        "https://github.com/sayedhfatimi/convex-email/edit/main/docs/guides/support-desk.md",
      );

      const inbox = readFileSync(
        join(site, "public/guides/team-inbox/index.html"),
        "utf8",
      );
      expect(inbox).toContain(
        `href="/guides/support-desk/#replying-in-the-thread"`,
      );

      const guides = readFileSync(
        join(site, "public/guides/index.html"),
        "utf8",
      );
      expect(guides).toContain(
        "https://github.com/sayedhfatimi/convex-email/edit/main/docs/guides/README.md",
      );

      const changelog = readFileSync(
        join(site, "public/changelog/index.html"),
        "utf8",
      );
      expect(changelog).toContain("<title>Changelog – convex-email</title>");

      const data = JSON.parse(
        readFileSync(join(site, "data/build.json"), "utf8"),
      );
      expect(data).toMatchObject({
        ref: "v0.1.8",
        version: "0.1.8",
        siteCommit: "unknown",
      });
      expect(data.commit).toMatch(/^[0-9a-f]{40}$/);
      expect(data.builtAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    },
    { timeout: 180_000 },
  );

  test(
    "a docs page missing from nav.json fails the build",
    () => {
      const repo = fixtureRepo({
        "docs/guides/support-desk.md": "# Build a support desk\n",
        "docs/not-in-nav.md": "# Not in nav\n",
      });
      const { code, out } = build({ CE_REF: "main", CE_REPO: repo });
      expect(code).not.toBe(0);
      expect(out).toContain("docs/not-in-nav.md");
    },
    { timeout: 60_000 },
  );

  test(
    "HTML comment lines in the docs stay out of the site, except inside code blocks",
    () => {
      const repo = fixtureRepo({
        "docs/guides/support-desk.md": [
          "# Build a support desk",
          "",
          "<!-- sample: condensed -->",
          "```ts",
          "const x = 1;",
          "```",
          "",
          "```html",
          "<!-- kept: inside a code block -->",
          "```",
          "",
        ].join("\n"),
      });
      const { code, out, site } = build({ CE_REF: "main", CE_REPO: repo });
      expect(out).not.toContain("ERROR");
      expect(code).toBe(0);
      const desk = readFileSync(
        join(site, "public/guides/support-desk/index.html"),
        "utf8",
      );
      expect(desk).not.toContain("sample: condensed");
      expect(desk).toContain("kept: inside a code block");
    },
    { timeout: 60_000 },
  );
});

describe("descriptions", () => {
  test(
    "each page's description is its first paragraph's opening sentences as plain text, never its heading or a table",
    () => {
      const long = `${"A sentence that goes on and on ".repeat(10)}until it ends.`;
      const repo = fixtureRepo({
        "docs/delivery-events.md": [
          "# Delivery events",
          "",
          "This page covers [delivery events](sending.md#statuses) and `onEvent`. It is **short**.",
          "",
          "A second paragraph, never in the description.",
          "",
        ].join("\n"),
        "docs/providers/README.md": [
          "# Capabilities",
          "",
          "This page compares what the two providers support.",
          "",
          "| | Resend | Amazon SES |",
          "| --- | --- | --- |",
          "| Inbound | yes | yes |",
          "",
        ].join("\n"),
        "docs/get-started/ses.md": [
          "# Amazon SES set-up",
          "",
          "<!-- sample: condensed -->",
          "1. **Identity.** A list item.",
          "",
          "```ts",
          "const notProse = 1;",
          "```",
          "",
          "After the list, the prose.",
          "",
        ].join("\n"),
        "docs/guides/team-inbox.md": `# Team inbox\n\n${long}\n`,
      });
      const { code, out, site } = build({ CE_REF: "main", CE_REPO: repo });
      expect(out).not.toContain("ERROR");
      expect(code).toBe(0);
      const description = (path: string) =>
        readFileSync(join(site, "public", path, "index.html"), "utf8").match(
          /<meta name="description" content="([^"]*)"/,
        )?.[1];

      expect(description("delivery-events")).toBe(
        "This page covers delivery events and onEvent. It is short.",
      );
      expect(description("delivery-events")).not.toStartWith(
        "Delivery events This",
      );
      expect(description("providers")).toBe(
        "This page compares what the two providers support.",
      );
      expect(description("get-started/ses")).toBe("After the list, the prose.");
      const cut = description("guides/team-inbox") ?? "";
      expect(cut).toEndWith("…");
      expect(cut.length).toBeLessThanOrEqual(200);
      expect(description("changelog")).toBe(
        "Every convex-email release and what changed.",
      );
    },
    { timeout: 60_000 },
  );
});

describe("analytics", () => {
  test(
    "the Cloudflare beacon is on the page only when HUGO_CF_BEACON_TOKEN is set, without integrity=",
    () => {
      const repo = fixtureRepo({
        "docs/guides/support-desk.md": "# Build a support desk\n",
      });
      const { code, out, site } = build({
        CE_REF: "main",
        CE_REPO: repo,
        HUGO_CF_BEACON_TOKEN: "t0ken",
      });
      expect(out).not.toContain("ERROR");
      expect(code).toBe(0);
      const desk = readFileSync(
        join(site, "public/guides/support-desk/index.html"),
        "utf8",
      );
      expect(desk).toContain(
        `<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token": "t0ken"}'></script>`,
      );
      const beacon = desk.match(/<script[^>]*cloudflareinsights[^>]*>/g);
      expect(beacon).toHaveLength(1);
      expect(beacon?.[0]).not.toContain("integrity=");
    },
    { timeout: 60_000 },
  );
});

describe("pages for AI coding assistants", () => {
  test(
    "llms.txt lists every page, llms-full.txt has them all in nav order, and each page has an index.md with absolute links",
    () => {
      const repo = fixtureRepo({
        "docs/delivery-events.md":
          "# Delivery events\n\nWhat happens to events. More text.\n",
        "docs/guides/README.md": "# Guides\n\nWalkthroughs.\n",
        "docs/guides/newsletter.md": [
          "# Newsletter",
          "",
          "People subscribe. Then you send.",
          "",
          "Code is [`newsletter.ts`](../../example/convex/guides/newsletter.ts); see [Unsubscribe](../delivery-events.md#unsubscribe), [all guides](README.md) and [the top](#top).",
          "",
          "```ts",
          "const kept = list[0](../not-a-link.md);",
          "```",
          "",
        ].join("\n"),
      });
      const { code, out, site } = build({ CE_REF: "main", CE_REPO: repo });
      expect(out).not.toContain("ERROR");
      expect(code).toBe(0);
      const pub = (path: string) =>
        readFileSync(join(site, "public", path), "utf8");

      // llms.txt: title, summary, then one entry per page
      const llms = pub("llms.txt");
      const lines = llms.split("\n");
      expect(lines[0]).toBe("# convex-email");
      expect(lines[2]).toStartWith("> Email for Convex, both ways.");
      const entries = lines.filter((line) => line.startsWith("- ["));
      const pages = [
        "delivery-events",
        "guides",
        "guides/newsletter",
        "changelog",
      ];
      expect(entries).toHaveLength(pages.length);
      expect(llms).toContain(
        "- [Newsletter](https://convex-email.dev/guides/newsletter/index.md): People subscribe.",
      );
      expect(llms).toContain("\n## Guides\n");
      // every entry's markdown copy is a built file; the homepage is not listed
      for (const entry of entries) {
        const url = entry.match(
          /\]\(https:\/\/convex-email\.dev\/([^)]*)\)/,
        )?.[1];
        expect(existsSync(join(site, "public", url ?? "missing"))).toBe(true);
      }
      expect(existsSync(join(site, "public/index.md"))).toBe(false);

      // llms-full.txt: every title, in nav order, no homepage shortcodes
      const full = pub("llms-full.txt");
      const at = ["Delivery events", "Guides", "Newsletter", "Changelog"].map(
        (t) => full.indexOf(`\ntitle: "${t}"\nurl: https://convex-email.dev/`),
      );
      expect(at.every((i) => i > 0)).toBe(true);
      expect(at).toEqual([...at].sort((a, b) => a - b));
      expect(full).not.toContain("{{<");
      expect(full).not.toContain("hextra/");

      // the markdown copy: absolute links, code blocks untouched, docs links point at pages
      const md = pub("guides/newsletter/index.md");
      expect(md).toStartWith("# Newsletter\n");
      expect(md.replace(/```[\s\S]*?```/g, "")).not.toMatch(
        /\]\((?!https?:\/\/)[^)#][^)]*\)/,
      );
      expect(md).toContain(
        "](https://github.com/sayedhfatimi/convex-email/blob/main/example/convex/guides/newsletter.ts)",
      );
      expect(md).toContain(
        "](https://convex-email.dev/delivery-events/#unsubscribe)",
      );
      expect(md).toContain("](https://convex-email.dev/guides/)");
      expect(md).toContain(
        "](https://convex-email.dev/guides/newsletter/#top)",
      );
      expect(md).toContain("list[0](../not-a-link.md)");
      expect(full).toContain(
        "](https://convex-email.dev/delivery-events/#unsubscribe)",
      );

      // no feed (the fixture has no pages for the homepage's links, so check-links is not run here)
      expect(existsSync(join(site, "public/index.xml"))).toBe(false);
    },
    { timeout: 60_000 },
  );
});

/** A one-commit git repo (branch `main`) shaped like convex-email, plus `files`. */
function fixtureRepo(files: Record<string, string>): string {
  const repo = fixture({
    "package.json": `{ "version": "9.9.9" }\n`,
    "CHANGELOG.md": "# Changelog\n",
    ...files,
  });
  const git = (...args: string[]) =>
    Bun.spawnSync(
      ["git", "-c", "user.name=t", "-c", "user.email=t@example.com", ...args],
      { cwd: repo },
    );
  git("init", "--quiet", "--initial-branch=main");
  git("add", ".");
  git("commit", "--quiet", "-m", "fixture");
  return repo;
}
