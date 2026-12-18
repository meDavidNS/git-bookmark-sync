// Netscape Bookmark File Format — the HTML every browser's "Export bookmarks"
// writes and imports. There is no DOMParser in a service worker, and the format
// is deliberately sloppy HTML (unclosed <DT> and <p>), so this reads the four
// tags that carry structure and ignores everything else.

const TOKEN = /<DL\b[^>]*>|<\/DL\s*>|<H3\b[^>]*>([\s\S]*?)<\/H3\s*>|<A\b([^>]*)>([\s\S]*?)<\/A\s*>/gi;

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' };

function decode(text) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name) => {
    if (name[0] !== '#') return ENTITIES[name.toLowerCase()] ?? whole;
    const code = name[1].toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
}

const textOf = (html) => decode(html.replace(/<[^>]*>/g, '')).trim();

function attribute(attributes, name) {
  const match = attributes.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
  return match ? decode(match[1] ?? match[2] ?? match[3]) : undefined;
}

export const looksLikeNetscape = (text) => /^\s*</.test(text);

// Returns the raw tree ({ title, url } / { title, children }); validation and
// URL rules are applied by parse.js, the same as for JSON.
export function parseNetscape(text) {
  const root = [];
  const stack = [root];
  let pendingFolder = null; // an <H3> whose <DL> has not opened yet
  let sawList = false;

  const flushEmptyFolder = () => {
    if (pendingFolder === null) return;
    stack.at(-1).push({ title: pendingFolder, children: [] });
    pendingFolder = null;
  };

  for (const match of text.replace(/<!--[\s\S]*?-->/g, '').matchAll(TOKEN)) {
    const tag = match[0].slice(0, 3).toUpperCase();
    if (tag === '<DL') {
      sawList = true;
      if (pendingFolder === null) {
        stack.push(stack.at(-1)); // the outer list, or a list without a heading
      } else {
        const folder = { title: pendingFolder, children: [] };
        pendingFolder = null;
        stack.at(-1).push(folder);
        stack.push(folder.children);
      }
    } else if (tag === '</D') {
      flushEmptyFolder();
      if (stack.length > 1) stack.pop();
    } else if (tag === '<H3') {
      flushEmptyFolder();
      pendingFolder = textOf(match[1]);
    } else {
      flushEmptyFolder();
      stack.at(-1).push({ title: textOf(match[3]), url: attribute(match[2], 'HREF') });
    }
  }
  flushEmptyFolder();

  if (!sawList) throw new Error('Not a bookmarks file: expected JSON or a Netscape bookmark HTML export');
  return root;
}

const escape = (text) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function lines(tree, indent) {
  return tree.flatMap((node) =>
    node.children
      ? [
          `${indent}<DT><H3>${escape(node.title)}</H3>`,
          `${indent}<DL><p>`,
          ...lines(node.children, `${indent}    `),
          `${indent}</DL><p>`,
        ]
      : [`${indent}<DT><A HREF="${escape(node.url)}">${escape(node.title)}</A>`],
  );
}

// Writes only structure, titles and URLs — no dates or icons — so diffs stay readable.
export function formatNetscape(tree) {
  return [
    '<!DOCTYPE NETSCAPE-Bookmark-file-1>',
    '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">',
    '<TITLE>Bookmarks</TITLE>',
    '<H1>Bookmarks</H1>',
    '<DL><p>',
    ...lines(tree, '    '),
    '</DL><p>',
    '',
  ].join('\n');
}
