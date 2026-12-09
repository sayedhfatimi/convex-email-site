// Checks the layout of the built API reference pages (`reference/**/index.html`): every entry
// heading (an h2 or h3 that is one code span and nothing else) carries `ce-entry`, no `**Label:**` paragraph is left untransformed, and every item in
// a Parameters list (nested lists included) is a `ce-row` with a name and a type (a definition
// row, `ce-def`, is fine under other labels but not there). A Parameters
// list is the first list after the label, before the next label or heading, inside <main>.
//   bun scripts/check-reference.ts public
// Exits non-zero and lists each problem as `/<page>: <message>`.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

const HEADING = /<(h[23])\b([^>]*)>([\s\S]*?)<\/\1>/g;
const PLAIN_LABEL = /<p>\s*<strong>([^<]*?):\s*<\/strong>\s*<\/p>/g;
const PARAMETERS = /<p\b[^>]*\bdata-label\s*=\s*"Parameters"[^>]*>/g;
const LIST_TOKEN = /<(\/?)(ul|li)\b([^>]*)>/g;
const ROW_END = /<li\b|<\/li>|<ul\b|<\/ul>/;
// what ends a label's section before its list opens: another label or a heading
const SECTION_END = /\bdata-label\s*=|<h[1-6]\b/;

function referencePages(root: string): string[] {
  const dir = join(root, "reference");
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((path) => path.split(/[\\/]/).pop() === "index.html")
    .map((path) => join(dir, path))
    .sort();
}

function decodeEntities(value: string): string {
  return value
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&#43;", "+")
    .replaceAll("&quot;", '"')
    .replaceAll("&amp;", "&");
}

// one line, whitespace collapsed: a problem line printed in a GitHub workflow must never put
// a line of its own (one starting `::` is read as a workflow command) into the log
function text(html: string): string {
  return decodeEntities(html.replace(/<[^>]*>/g, ""))
    .replace(/\s+/g, " ")
    .trim();
}

const hasClass = (attrs: string, name: string): boolean => {
  const classes = attrs.match(/\bclass\s*=\s*"([^"]*)"/)?.[1] ?? "";
  return classes.split(/\s+/).includes(name);
};

function checkPage(html: string): string[] {
  const problems: string[] = [];

  for (const [, , attrs = "", inner = ""] of html.matchAll(HEADING)) {
    if (hasClass(attrs, "ce-entry")) continue;
    // the templates mark a heading that is one code span and nothing else (a prose heading
    // that mentions code is not an entry); Hextra's anchor markup is not part of the title
    const title = inner
      .replace(/<span\b[^>]*><\/span>/g, "")
      .replace(/<a\b[^>]*\bsubheading-anchor\b[^>]*>[\s\S]*?<\/a>/g, "")
      .trim();
    const entry = title.match(/^<code>([^<]+)<\/code>$/);
    if (entry)
      problems.push(`entry heading without ce-entry: ${text(entry[1] ?? "")}`);
  }

  for (const match of html.matchAll(PLAIN_LABEL))
    problems.push(`label not transformed: ${text(match[1] ?? "")}`);

  for (const label of html.matchAll(PARAMETERS)) {
    let depth = 0;
    const from = (label.index ?? 0) + label[0].length;
    // the page's content ends at </main>: the footer's lists are never a Parameters list
    const main = html.indexOf("</main>", from);
    const body = html.slice(from, main < 0 ? undefined : main);
    // a Parameters label with only text (no list of its own) owns no list further down
    const list = body.search(/<ul\b/);
    if (list < 0 || SECTION_END.test(body.slice(0, list))) continue;
    for (const tok of body.matchAll(LIST_TOKEN)) {
      const [, closing, tag, attrs = ""] = tok;
      if (tag === "ul") {
        depth += closing ? -1 : 1;
        if (depth === 0) break;
        continue;
      }
      if (closing || depth === 0) continue;
      const start = from + (tok.index ?? 0) + tok[0].length;
      const rest = html.slice(start, from + body.length);
      const end = rest.search(ROW_END);
      const segment = end < 0 ? rest : rest.slice(0, end);
      if (!hasClass(attrs, "ce-row")) {
        problems.push(`parameter not in a row: ${text(segment).slice(0, 80)}`);
      } else if (hasClass(attrs, "ce-def")) {
        // a parameter whose type was dropped (`` `to`: the address ``) is a definition row
        const term = segment.match(/<code\b[^>]*>([\s\S]*?)<\/code>/)?.[1];
        problems.push(
          `definition row in a Parameters list: ${text(term ?? segment).slice(0, 80)}`,
        );
      } else {
        const name = segment.match(
          /<code\b[^>]*\bce-name[^>]*>([\s\S]*?)<\/code>/,
        )?.[1];
        if (name === undefined)
          problems.push(`row without a name: ${text(segment).slice(0, 80)}`);
        else if (!/\bce-type\b/.test(segment))
          problems.push(`row without a type: ${text(name)}`);
      }
    }
  }
  return problems;
}

export function checkReference(root: string): string[] {
  const pages = referencePages(root);
  if (pages.length === 0) return ["no reference pages"];
  return pages.flatMap((file) => {
    const pagePath = `/${relative(root, file).split("\\").join("/")}`;
    return checkPage(readFileSync(file, "utf8")).map(
      (message) => `${pagePath}: ${message}`,
    );
  });
}

if (import.meta.main) {
  const root = process.argv[2];
  if (!root || !existsSync(root)) {
    console.error("usage: bun scripts/check-reference.ts <built site dir>");
    process.exit(2);
  }
  const problems = checkReference(root);
  for (const line of problems) console.log(line);
  process.exit(problems.length > 0 ? 1 : 0);
}
