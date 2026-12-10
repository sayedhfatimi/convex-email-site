import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { checkReference } from "./check-reference";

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
  "static",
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
        "<title>convex-email: Email for Convex, both ways</title>",
      );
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

      // what deploy.yml compares with the live site, and the Workers headers file
      expect(readFileSync(join(site, "public/version.txt"), "utf8")).toBe(
        "0.1.8\n",
      );
      const headers = readFileSync(join(site, "public/_headers"), "utf8");
      expect(headers).toContain(
        "/*.md\n  Content-Type: text/plain; charset=utf-8\n",
      );
      expect(headers).toContain(
        "/llms*.txt\n  Content-Type: text/plain; charset=utf-8\n",
      );
      expect(headers).not.toContain("X-Robots-Tag");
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

describe("reference layout", () => {
  let built: ReturnType<typeof build>;
  beforeAll(() => {
    built = build({ CE_REF: "v0.1.11", HUGO_CF_BEACON_TOKEN: "" });
  }, 180_000);
  const pub = (path: string) =>
    readFileSync(join(built.site, "public", path), "utf8");

  test("reference pages render as parameter lists (v0.1.11)", () => {
    expect(built.out).not.toContain("ERROR");
    expect(built.code).toBe(0);
    expect(checkReference(join(built.site, "public"))).toEqual([]);

    const sending = pub("reference/sending/index.html");
    expect(sending).toMatch(/<main id="content" class="[^"]*\bce-ref\b/);
    // Hextra's attribute order: the search index splits pages on `<hN data-hextra-search-id="…"`
    expect(sending).toContain(
      `<h2 data-hextra-search-id="send" class="ce-entry">`,
    );
    expect(sending).toContain(
      `<code class="ce-name">msg</code><span class="ce-type"><a href="/reference/types/#sendinput">SendInput</a></span><span class="ce-qual ce-required">required</span>`,
    );
    const stream = sending.match(
      /<code class="ce-name">stream<\/code>[\s\S]*?<\/span><\/span>/,
    )?.[0];
    expect(stream).toContain(
      `<span class="ce-default">default <code>&quot;transactional&quot;</code></span>`,
    );
    expect(stream).toContain(`<span class="ce-qual">optional</span>`);
    expect(sending).not.toContain(
      "Defaults to <code>&quot;transactional&quot;</code>",
    );
    const tenant = sending.match(
      /<code class="ce-name">tenant<\/code>[\s\S]*?<\/li>/,
    )?.[0];
    expect(tenant).toContain("Defaults to the <a");
    expect(sending).toContain(`<p class="ce-label" data-label="Parameters">`);
    expect(sending).toContain(
      `<p class="ce-label" data-label="Returns">Returns</p><p>`,
    );
    expect(sending).toContain(
      `<li class="ce-row ce-def"><span class="ce-row-head"><code>a message needs html or text</code></span>`,
    );

    const client = pub("reference/email-client/index.html");
    const url = client.match(
      /<code class="ce-name">url<\/code>[\s\S]*?<\/span><\/span>/,
    )?.[0];
    expect(url).toContain(
      `<span class="ce-qual ce-required">required inside the object</span>`,
    );
    const burst = client.match(
      /<code class="ce-name">burst<\/code>[\s\S]*?<\/span><\/span>/,
    )?.[0];
    expect(burst).toContain(`<span class="ce-default">default 1</span>`);
    expect(burst).not.toContain("ce-qual");

    const http = pub("reference/http-handlers/index.html");
    const opts = http.match(
      /<code class="ce-name">opts<\/code>[\s\S]*?<\/span><\/span>/,
    )?.[0];
    expect(opts).toContain(
      `<span class="ce-type">{ tenantPathPrefix?: string }</span>`,
    );
    expect(opts).toContain(
      `<span class="ce-default">default <code>{}</code></span>`,
    );
    expect(http).toContain(
      `<li class="ce-row ce-def"><span class="ce-row-head"><code>200</code> <code>ok</code></span>`,
    );

    expect(pub("reference/types/index.html")).toContain(
      "<li><code>from</code> (<code>string</code>), <code>to</code>",
    );

    for (const path of ["sending/index.html", "guides/newsletter/index.html"]) {
      const html = pub(path);
      for (const name of ["ce-ref", "ce-entry", "ce-label", "ce-row"])
        expect(html).not.toContain(name);
    }

    // the landing page keeps its package-export list as written: no rows
    expect(pub("reference/index.html")).not.toContain("ce-row");

    // each entry's search fragment stops at its own end, never running on into the next
    // entry's name (what happens when the heading marker is missed)
    const index = readdirSync(join(built.site, "public")).find((name) =>
      /search-data.*\.json$/.test(name),
    );
    const search: Record<string, { data: Record<string, string> }> = JSON.parse(
      pub(index ?? "missing-search-index.json"),
    );
    expect(search["/reference/sending/"]?.data["send#send"]).toEndWith(
      "SendInput.",
    );
    const runOn: string[] = [];
    for (const [url, { data }] of Object.entries(search)) {
      if (!url.startsWith("/reference/")) continue;
      const titles = Object.keys(data).map((key) => key.split("#")[1]);
      for (const [key, text] of Object.entries(data))
        if (titles.some((title) => title && text.endsWith(`\n${title}`)))
          runOn.push(`${url} ${key}`);
    }
    expect(runOn).toEqual([]);

    const md = pub("reference/sending/index.md");
    expect(md).toContain("**Parameters:**");
    expect(md).not.toContain("ce-");
  });

  /** The sidebar's `<ul>` whose class list has `cls`, nested lists and all. */
  function sidebarList(html: string, cls: string): string {
    const open = new RegExp(`<ul class="[^"]*(?:^|\\s)${cls}(?:\\s|")`).exec(
      html,
    );
    if (!open) return "";
    const tags = /<ul[\s>]|<\/ul>/g;
    tags.lastIndex = open.index + 1;
    let depth = 1;
    for (let tag = tags.exec(html); tag; tag = tags.exec(html)) {
      depth += tag[0] === "</ul>" ? -1 : 1;
      if (depth === 0) return html.slice(open.index, tag.index + 5);
    }
    return "";
  }
  /** The opening `<a …>` tag that links to `href`. */
  const anchor = (html: string, href: string) =>
    new RegExp(`<a\\s[^>]*href="${href}"[^>]*>`).exec(html)?.[0] ?? "";

  test("the reference has its own sidebar; the docs sidebar links to it once (v0.1.11)", () => {
    const sending = pub("reference/sending/index.html");
    const desktop = sidebarList(sending, "hx:max-md:hidden");
    expect(desktop).toMatch(/^<ul class="[^"]*\bce-ref-side\b/);
    expect(desktop).toMatch(
      /href="\/get-started\/"[^>]*>\s*<span[^>]*>‹ Docs</,
    );
    expect(desktop).toContain("API reference");
    expect(sending).toContain("ce-ref-back");
    expect(desktop).toMatch(
      /href="\/reference\/"[^>]*>\s*<span[^>]*>Overview</,
    );
    const pages = [
      "email-client",
      "mounting",
      "sending",
      "inbound",
      "suppressions-and-unsubscribes",
      "http-handlers",
      "hooks",
      "housekeeping",
      "types",
      "testing",
    ].map((name) => desktop.indexOf(`href="/reference/${name}/"`));
    expect(pages.every((at) => at > 0)).toBe(true);
    expect(pages).toEqual([...pages].sort((a, b) => a - b));
    expect(desktop).toMatch(/href="#send"[^>]*>\s*<code>send<\/code>/);
    expect(desktop).toMatch(
      /href="#attachmenturl"[^>]*>\s*<code>attachmentUrl<\/code>/,
    );
    expect(desktop).toMatch(/<ul class="ce-ref-entries">/);
    expect(anchor(desktop, "#send")).toContain("ce-ref-entry");
    expect(desktop).not.toContain(`href="/guides/"`);
    expect(anchor(desktop, "/reference/sending/")).toContain(
      "hextra-sidebar-active-item",
    );
    expect(anchor(desktop, "/reference/mounting/")).not.toContain(
      "hextra-sidebar-active-item",
    );

    // a level-3 entry (`### \`suppressions.list\``, anchor #suppressionslist) is a sub-entry
    const suppressions = sidebarList(
      pub("reference/suppressions-and-unsubscribes/index.html"),
      "hx:max-md:hidden",
    );
    expect(anchor(suppressions, "#suppressionslist")).toContain(
      "ce-ref-entry-sub",
    );
    expect(anchor(suppressions, "#suppressions")).not.toContain(
      "ce-ref-entry-sub",
    );

    const mobile = sidebarList(sending, "hx:md:hidden");
    expect(mobile).toMatch(/^<ul class="[^"]*\bce-ref-side\b/);
    for (const link of [
      "/get-started/",
      "/guides/",
      "/reference/",
      "/changelog/",
    ])
      expect(mobile).toContain(`href="${link}"`);
    expect(mobile).toMatch(/href="#send"[^>]*>\s*<code>send<\/code>/);

    const docs = sidebarList(pub("sending/index.html"), "hx:max-md:hidden");
    expect(docs).not.toContain("ce-ref-side");
    expect(docs.split(`href="/reference/"`)).toHaveLength(2);
    expect(docs).not.toContain(`href="/reference/sending/"`);
    const at = docs.indexOf(`href="/reference/"`);
    const item = docs.slice(
      docs.lastIndexOf("<li", at),
      docs.indexOf("</li>", at),
    );
    expect(item).not.toContain("hextra-sidebar-collapsible-button");
    expect(docs).toContain(`href="/guides/newsletter/"`);
  });

  test(
    "a decimal default stays whole; an unclosed paren never makes a row",
    () => {
      const repo = fixtureRepo({
        "docs/reference/README.md": "# API reference\n\nThe exports.\n",
        "docs/reference/sending.md": [
          "# Sending",
          "",
          "## `send`",
          "",
          "**Parameters:**",
          "",
          "- `factor` (`number`), default 1.5. How much to back off.",
          "- `ratio` (number), optional. Defaults to 0.25. The share kept.",
          "",
          "## `retry`",
          "",
          "**Notes:**",
          "",
          "- `mode` (see below",
          "",
          "Prose after the list ends here).",
          "",
        ].join("\n"),
      });
      const { code, out, site } = build({ CE_REF: "main", CE_REPO: repo });
      expect(out).not.toContain("ERROR");
      expect(code).toBe(0);
      const sending = readFileSync(
        join(site, "public/reference/sending/index.html"),
        "utf8",
      );
      expect(sending).toContain(
        `<code class="ce-name">factor</code><span class="ce-type">number</span><span class="ce-default">default 1.5</span></span>How much to back off.`,
      );
      expect(sending).toContain(
        `<code class="ce-name">ratio</code><span class="ce-type">number</span><span class="ce-default">default 0.25</span><span class="ce-qual">optional</span></span>The share kept.`,
      );
      expect(sending).toContain("<li><code>mode</code> (see below</li>");
      expect(sending).not.toContain(`<code class="ce-name">mode</code>`);
    },
    { timeout: 60_000 },
  );

  test(
    "an entry name with < is escaped once in the reference sidebar",
    () => {
      const repo = fixtureRepo({
        "docs/reference/README.md": "# API reference\n\nThe exports.\n",
        "docs/reference/types.md": [
          "# Types",
          "",
          "## `Result<T>`",
          "",
          "A result.",
          "",
          "### `Page<Item & Meta>`",
          "",
          "A page.",
          "",
        ].join("\n"),
      });
      const { code, out, site } = build({ CE_REF: "main", CE_REPO: repo });
      expect(out).not.toContain("ERROR");
      expect(code).toBe(0);
      expect(checkReference(join(site, "public"))).toEqual([]);
      const types = readFileSync(
        join(site, "public/reference/types/index.html"),
        "utf8",
      );
      const desktop = sidebarList(types, "hx:max-md:hidden");
      for (const [name, html] of [
        ["Result<T>", "Result&lt;T&gt;"],
        ["Page<Item & Meta>", "Page&lt;Item &amp; Meta&gt;"],
      ]) {
        const id = new RegExp(
          `<h[23] data-hextra-search-id="([^"]+)" class="ce-entry"><code>${html}</code>`,
        ).exec(types)?.[1];
        expect(id).toBeDefined();
        expect(desktop).toMatch(
          new RegExp(`href="#${id}"[^>]*>\\s*<code>${html}</code></a>`),
        );
        expect(desktop).not.toContain(`<code>${name}</code>`);
      }
      expect(desktop).not.toContain("&amp;lt;");
      expect(desktop).not.toContain("&amp;amp;");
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
        "- [Send a newsletter](https://convex-email.dev/guides/newsletter/index.md): People subscribe.",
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
      const at = [
        "Delivery events",
        "Guides",
        "Send a newsletter",
        "Changelog",
      ].map((t) =>
        full.indexOf(`\ntitle: "${t}"\nurl: https://convex-email.dev/`),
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

  test(
    "every page links llms.txt and llms-full.txt (head and footer), and the sitemap lists both",
    () => {
      // AI browsers open only addresses they have seen: a file no page links is one they won't find
      const repo = fixtureRepo({
        "docs/guides/README.md": "# Guides\n\nWalkthroughs.\n",
        "docs/guides/newsletter.md": "# Newsletter\n\nPeople subscribe.\n",
      });
      const { code, out, site } = build({ CE_REF: "main", CE_REPO: repo });
      expect(out).not.toContain("ERROR");
      expect(code).toBe(0);
      const pub = (path: string) =>
        readFileSync(join(site, "public", path), "utf8");

      for (const path of ["index.html", "guides/newsletter/index.html"]) {
        const html = pub(path);
        const head = html.slice(0, html.indexOf("</head>"));
        expect(head).toContain(
          `<link rel="alternate" type="text/plain" href="/llms.txt" title="llms.txt">`,
        );
        const footer = html.slice(html.indexOf(`<div class="ce-footer">`));
        expect(footer).toContain(
          `For AI assistants: <a href="/llms.txt">llms.txt</a> · <a href="/llms-full.txt">llms-full.txt</a>`,
        );
      }

      // the sitemap keeps every page and adds the two files
      const sitemap = pub("sitemap.xml");
      expect(sitemap).toContain("<loc>https://convex-email.dev/llms.txt</loc>");
      expect(sitemap).toContain(
        "<loc>https://convex-email.dev/llms-full.txt</loc>",
      );
      expect(sitemap).toContain(
        "<loc>https://convex-email.dev/guides/newsletter/</loc>",
      );
      expect(sitemap).not.toContain("index.md</loc>");
    },
    { timeout: 60_000 },
  );
});

describe("homepage use cases", () => {
  test(
    "a card links its guide even when the guide is missing, so check-links fails the build",
    () => {
      const repo = fixtureRepo({
        "docs/guides/README.md": "# Guides\n\nWalkthroughs.\n",
      });
      const { code, out, site } = build({ CE_REF: "main", CE_REPO: repo });
      expect(out).not.toContain("ERROR");
      expect(code).toBe(0);

      const home = readFileSync(join(site, "public/index.html"), "utf8");
      expect(home).toContain(`<a href="/guides/audit-trail/">Audit trail</a>`);
      expect(home).toContain(`<a href="/guides/newsletter/">Newsletter</a>`);

      const links = checkLinks(join(site, "public"));
      expect(links.code).not.toBe(0);
      expect(links.out).toContain("/guides/audit-trail/");
    },
    { timeout: 60_000 },
  );
});

/** Runs git in `repo` as a throwaway identity; throws when git fails. */
function git(repo: string, ...args: string[]): string {
  const run = Bun.spawnSync(
    ["git", "-c", "user.name=t", "-c", "user.email=t@example.com", ...args],
    { cwd: repo },
  );
  if (run.exitCode !== 0)
    throw new Error(`git ${args.join(" ")}: ${run.stderr.toString()}`);
  return run.stdout.toString();
}

/** A one-commit git repo (branch `main`) shaped like convex-email, plus `files`. */
function fixtureRepo(files: Record<string, string>, version = "9.9.9"): string {
  const repo = fixture({
    "package.json": `{ "version": "${version}" }\n`,
    "CHANGELOG.md": "# Changelog\n",
    ...files,
  });
  git(repo, "init", "--quiet", "--initial-branch=main");
  git(repo, "add", ".");
  git(repo, "commit", "--quiet", "-m", "fixture");
  return repo;
}

/** Commits `files` on a new branch `name` off main, then returns to main. */
function branchWith(repo: string, name: string, files: Record<string, string>) {
  git(repo, "checkout", "--quiet", "-b", name);
  for (const [path, contents] of Object.entries(files)) {
    mkdirSync(dirname(join(repo, path)), { recursive: true });
    writeFileSync(join(repo, path), contents);
  }
  git(repo, "add", ".");
  git(repo, "commit", "--quiet", "-m", `on ${name}`);
  git(repo, "checkout", "--quiet", "main");
}

describe("production ref", () => {
  test(
    "refs/tags/v<version> builds the tag, never a branch of the same name; the site sees v<version>",
    () => {
      const repo = fixtureRepo(
        {
          "docs/guides/support-desk.md":
            "# Build a support desk\n\nFrom the tag.\n",
        },
        "1.0.0",
      );
      git(repo, "tag", "-a", "v1.0.0", "-m", "v1.0.0");
      branchWith(repo, "v1.0.0", {
        "docs/guides/support-desk.md":
          "# Build a support desk\n\nFrom the branch.\n",
        "package.json": `{ "version": "6.6.6" }\n`,
      });
      const { code, out, site } = build({
        CE_REF: "refs/tags/v1.0.0",
        CE_REPO: repo,
      });
      expect(out).not.toContain("ERROR");
      expect(code).toBe(0);
      const desk = readFileSync(
        join(site, "public/guides/support-desk/index.html"),
        "utf8",
      );
      expect(desk).toContain("From the tag.");
      expect(desk).not.toContain("From the branch.");
      const data = JSON.parse(
        readFileSync(join(site, "data/build.json"), "utf8"),
      );
      expect(data).toMatchObject({ ref: "v1.0.0", version: "1.0.0" });
      expect(readFileSync(join(site, "public/version.txt"), "utf8")).toBe(
        "1.0.0\n",
      );
      expect(desk).toContain(
        `<a href="https://github.com/sayedhfatimi/convex-email/tree/v1.0.0" target="_blank" rel="noreferrer">Docs for v1.0.0</a>`,
      );
    },
    { timeout: 60_000 },
  );

  test(
    "refs/tags/v<version> fails when only a branch of that name exists",
    () => {
      const repo = fixtureRepo({
        "docs/guides/support-desk.md": "# Build a support desk\n",
      });
      branchWith(repo, "v2.0.0", { "x.txt": "x\n" });
      const { code, site } = build({
        CE_REF: "refs/tags/v2.0.0",
        CE_REPO: repo,
      });
      expect(code).not.toBe(0);
      expect(existsSync(join(site, "public"))).toBe(false);
    },
    { timeout: 60_000 },
  );

  test("a CE_REF that isn't a ref name is refused before any fetch", () => {
    for (const ref of ["--upload-pack=touch x", "main:main", "+main", "v1^"]) {
      const { code, out } = build({ CE_REF: ref, CE_REPO: "/nonexistent" });
      expect(code).not.toBe(0);
      expect(out).toContain("is not a branch or tag name");
    }
  });
});

describe("preview builds", () => {
  test(
    "PREVIEW_BASE_URL becomes the base URL everywhere and every response is noindex",
    () => {
      const repo = fixtureRepo({
        "docs/guides/README.md": "# Guides\n\nWalkthroughs.\n",
        "docs/guides/support-desk.md": "# Build a support desk\n\nA desk.\n",
      });
      const base = "https://docs-convex-email-site.example.workers.dev/";
      const { code, out, site } = build({
        CE_REF: "main",
        CE_REPO: repo,
        PREVIEW_BASE_URL: base,
      });
      expect(out).not.toContain("ERROR");
      expect(code).toBe(0);
      const pub = (path: string) =>
        readFileSync(join(site, "public", path), "utf8");
      const desk = pub("guides/support-desk/index.html");
      expect(desk).toContain(
        `<link rel="canonical" href="${base}guides/support-desk/"`,
      );
      expect(desk).toContain(
        `<meta property="og:image" content="${base}brand/convex-email-og-light.png">`,
      );
      expect(desk).not.toContain("https://convex-email.dev/");
      expect(pub("llms.txt")).toContain(`${base}guides/support-desk/index.md`);
      expect(pub("_headers")).toEndWith("/*\n  X-Robots-Tag: noindex\n");
      expect(pub("_headers")).toContain("/*.md\n");
    },
    { timeout: 60_000 },
  );

  test("a PREVIEW_BASE_URL without https:// or the trailing slash is refused", () => {
    for (const url of ["http://x.example/", "https://x.example"]) {
      const { code, out } = build({
        CE_REF: "main",
        CE_REPO: "/nonexistent",
        PREVIEW_BASE_URL: url,
      });
      expect(code).not.toBe(0);
      expect(out).toContain("PREVIEW_BASE_URL");
    }
  });
});

describe("resolve-version", () => {
  /** Runs resolve-version.sh against a registry document on disk and a local repo. */
  function resolve(registry: string | undefined, repo: string) {
    const dir = tempDir();
    const url = `file://${join(dir, "latest.json")}`;
    if (registry !== undefined)
      writeFileSync(join(dir, "latest.json"), registry);
    const run = Bun.spawnSync([join(root, "scripts/resolve-version.sh")], {
      env: { ...process.env, NPM_LATEST_URL: url, CE_REPO: repo },
    });
    return {
      code: run.exitCode,
      stdout: run.stdout.toString(),
      stderr: run.stderr.toString(),
    };
  }

  const tagged = () => {
    const repo = fixtureRepo({}, "1.2.3");
    git(repo, "tag", "-a", "v1.2.3", "-m", "v1.2.3");
    return repo;
  };

  test("prints v<version> when the tag exists", () => {
    const { code, stdout } = resolve(
      `{"name":"@sayedhfatimi/convex-email","version":"1.2.3"}`,
      tagged(),
    );
    expect(code).toBe(0);
    expect(stdout).toBe("v1.2.3\n");
  });

  test("fails with 'no tag' when only a branch has the name, or a longer tag ends with it", () => {
    const repo = fixtureRepo({});
    branchWith(repo, "v1.2.3", { "x.txt": "x\n" });
    git(repo, "tag", "-a", "old/v1.2.3", "-m", "x");
    const { code, stdout, stderr } = resolve(`{"version":"1.2.3"}`, repo);
    expect(code).not.toBe(0);
    expect(stdout).toBe("");
    expect(stderr).toContain("no tag v1.2.3");
  });

  test("fails with 'no tag' when the repo can't be read", () => {
    const { code, stderr } = resolve(
      `{"version":"1.2.3"}`,
      "/nonexistent/repo",
    );
    expect(code).not.toBe(0);
    expect(stderr).toContain("no tag v1.2.3");
  });

  test("fails with 'registry' when the registry can't be read or answers nonsense", () => {
    const repo = tagged();
    for (const doc of [
      undefined,
      "<html>oops</html>",
      `{"error":"x"}`,
      `{"version":"1.2.3; rm -rf /"}`,
    ]) {
      const { code, stdout, stderr } = resolve(doc, repo);
      expect(code).not.toBe(0);
      expect(stdout).toBe("");
      expect(stderr).toContain("registry");
    }
  });
});
