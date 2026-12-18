// Parses and validates the bookmarks file from the repository.
//
// Two formats, told apart by content:
//   JSON      [ node, ... ]  or  { "bookmarks": [ node, ... ] }
//             where node is { "title", "url" } or { "title", "children": [ node, ... ] }
//   Netscape  the HTML that browsers export (see netscape.js)
// Both go through the same validation.

import { looksLikeNetscape, parseNetscape } from './netscape.js';

// A repository is a shared, writable source: never let it plant script URLs.
const BLOCKED_SCHEMES = new Set(['javascript:', 'data:', 'vbscript:']);

export function parseBookmarks(text) {
  if (looksLikeNetscape(text)) {
    return parseNetscape(text).map((node, i) => normalize(node, `bookmarks[${i}]`));
  }
  let data;
  try {
    data = JSON.parse(text);
  } catch (e) {
    throw new Error(`Bookmarks file is not valid JSON: ${e.message}`);
  }
  const list = Array.isArray(data) ? data : data?.bookmarks;
  if (!Array.isArray(list)) {
    throw new Error('Expected a JSON array, or an object with a "bookmarks" array');
  }
  return list.map((node, i) => normalize(node, `bookmarks[${i}]`));
}

function normalize(node, where) {
  if (node === null || typeof node !== 'object' || Array.isArray(node)) {
    throw new Error(`${where}: expected an object`);
  }
  // May be empty: icon-only bookmarks on the bookmarks bar are common.
  if (typeof node.title !== 'string') {
    throw new Error(`${where}: "title" is required`);
  }
  const title = node.title.trim();

  if (node.children !== undefined) {
    if (!Array.isArray(node.children)) throw new Error(`${where} (${title}): "children" must be an array`);
    if (node.url !== undefined) throw new Error(`${where} (${title}): a folder cannot have a "url"`);
    return {
      title,
      children: node.children.map((child, i) => normalize(child, `${where}.children[${i}]`)),
    };
  }

  if (typeof node.url !== 'string') {
    throw new Error(`${where} (${title}): needs either "url" or "children"`);
  }
  let url;
  try {
    url = new URL(node.url.trim());
  } catch {
    throw new Error(`${where} (${title}): invalid url "${node.url}"`);
  }
  if (BLOCKED_SCHEMES.has(url.protocol)) {
    throw new Error(`${where} (${title}): ${url.protocol} URLs are not allowed`);
  }
  // .href is the normalised form Chrome stores, so comparisons stay stable.
  return { title, url: url.href };
}
