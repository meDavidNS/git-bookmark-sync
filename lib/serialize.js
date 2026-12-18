// The reverse of parse.js: turns a bookmark folder back into the file's text.

import { formatNetscape, looksLikeNetscape } from './netscape.js';
import { parseBookmarks } from './parse.js';

// `nodes` are chrome.bookmarks tree nodes (the children of the managed folder).
export function toTree(nodes) {
  return nodes.map((node) =>
    node.url === undefined
      ? { title: node.title, children: toTree(node.children ?? []) }
      : { title: node.title, url: node.url },
  );
}

// Keeps the format and shape the repository file already has: HTML stays HTML,
// a bare JSON array stays a bare array, and other top-level keys of a JSON
// object are preserved.
export function formatFile(tree, originalText) {
  if (looksLikeNetscape(originalText)) return formatNetscape(tree);
  let original;
  try {
    original = JSON.parse(originalText);
  } catch {
    original = null;
  }
  const data =
    Array.isArray(original) ? tree
    : original && typeof original === 'object' ? { ...original, bookmarks: tree }
    : { bookmarks: tree };
  return `${JSON.stringify(data, null, 2)}\n`;
}

// A folder's content as one comparable string, in the same normalised form as a
// parsed file. Content the parser would reject (a bookmarklet the user added)
// still gets a stable string, so it counts as a local edit.
export function canonical(nodes) {
  const raw = JSON.stringify(toTree(nodes));
  try {
    return JSON.stringify(parseBookmarks(raw));
  } catch {
    return `invalid:${raw}`;
  }
}
