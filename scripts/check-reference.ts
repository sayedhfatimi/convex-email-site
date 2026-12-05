// Checks the layout of the built API reference pages (`reference/**/index.html`): every entry
// heading carries `ce-entry`, no `**Label:**` paragraph is left untransformed, and every item in
// a Parameters list (nested lists included) is a `ce-row` with a name and a type. A Parameters
// list is the first list after the label, before the next label or heading.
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

function text(html: string): string {
  return decodeEntities(html.replace(/<[^>]*>/g, "")).trim();
}

const hasClass = (attrs: string, name: string): boolean => {
  const classes = attrs.match(/\bclass\s*=\s*"([^"]*)"/)?.[1] ?? "";
  return classes.split(/\s+/).includes(name);
};

function checkPage(html: string): string[] {
  const problems: string[] = [];

  for (const [, , attrs = "", inner = ""] of html.matchAll(HEADING)) {
    if (!/<code\b/.test(inner) || hasClass(attrs, "ce-entry")) continue;
    const name = text(
      inner.match(/<code\b[^>]*>([\s\S]*?)<\/code>/)?.[1] ?? "",
    );
    problems.push(`entry heading without ce-entry: ${name}`);
  }

  for (const match of html.matchAll(PLAIN_LABEL))
    problems.push(`label not transformed: ${text(match[1] ?? "")}`);

  for (const label of html.matchAll(PARAMETERS)) {
    let depth = 0;
    const from = (label.index ?? 0) + label[0].length;
    // a Parameters label with only text (no list of its own) owns no list further down
    const list = html.slice(from).search(/<ul\b/);
    if (list < 0 || SECTION_END.test(html.slice(from, from + list))) continue;
    for (const tok of html.slice(from).matchAll(LIST_TOKEN)) {
      const [, closing, tag, attrs = ""] = tok;
      if (tag === "ul") {
        depth += closing ? -1 : 1;
        if (depth === 0) break;
        continue;
      }
      if (closing || depth === 0) continue;
      const start = from + (tok.index ?? 0) + tok[0].length;
      const rest = html.slice(start);
      const end = rest.search(ROW_END);
      const segment = end < 0 ? rest : rest.slice(0, end);
      if (!hasClass(attrs, "ce-row")) {
        problems.push(`parameter not in a row: ${text(segment).slice(0, 80)}`);
      } else if (!hasClass(attrs, "ce-def")) {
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
