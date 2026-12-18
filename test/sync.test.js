import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reconcile } from '../lib/sync.js';
import { parseBookmarks } from '../lib/parse.js';
import { fileRequest, fetchBookmarksFile, editUrl } from '../lib/source.js';
import { toTree, formatFile, canonical } from '../lib/serialize.js';
import { diffTrees } from '../lib/diff.js';
import { parseNetscape, formatNetscape } from '../lib/netscape.js';
import { readFileSync } from 'node:fs';

// In-memory stand-in for chrome.bookmarks that records every write.
function fakeBookmarks() {
  let nextId = 100;
  const nodes = new Map([['root', { id: 'root', title: 'root', children: [] }]]);
  const writes = [];
  const parentOf = (id) => [...nodes.values()].find((n) => n.children?.includes(id));
  const view = (n) => ({ id: n.id, title: n.title, ...(n.children ? {} : { url: n.url }) });
  const drop = (id) => {
    const node = nodes.get(id);
    node.children?.slice().forEach(drop);
    const parent = parentOf(id);
    parent.children.splice(parent.children.indexOf(id), 1);
    nodes.delete(id);
  };
  return {
    writes,
    async getChildren(id) {
      return nodes.get(id).children.map((c) => view(nodes.get(c)));
    },
    async create({ parentId, index, title, url }) {
      const node = { id: String(nextId++), title, ...(url ? { url } : { children: [] }) };
      nodes.set(node.id, node);
      const siblings = nodes.get(parentId).children;
      siblings.splice(index ?? siblings.length, 0, node.id);
      writes.push(`create ${title}`);
      return view(node);
    },
    async update(id, { title }) {
      nodes.get(id).title = title;
      writes.push(`update ${title}`);
    },
    async move(id, { parentId, index }) {
      const from = parentOf(id).children;
      const at = from.indexOf(id);
      assert.ok(parentId !== parentOf(id).id || index < at, 'only moves towards the front are safe');
      from.splice(at, 1);
      nodes.get(parentId).children.splice(index, 0, id);
      writes.push(`move ${nodes.get(id).title}`);
    },
    async remove(id) {
      assert.ok(!nodes.get(id).children, 'remove() fails on folders in Chrome');
      writes.push(`remove ${nodes.get(id).title}`);
      drop(id);
    },
    async removeTree(id) {
      writes.push(`removeTree ${nodes.get(id).title}`);
      drop(id);
    },
    tree(id = 'root') {
      return nodes.get(id).children.map((c) => {
        const n = nodes.get(c);
        return n.children ? { title: n.title, children: this.tree(c) } : { title: n.title, url: n.url };
      });
    },
  };
}

const A = { title: 'A', url: 'https://a.example/' };
const B = { title: 'B', url: 'https://b.example/' };
const C = { title: 'C', url: 'https://c.example/' };
const D = { title: 'D', url: 'https://d.example/' };

test('builds a nested tree from nothing', async () => {
  const api = fakeBookmarks();
  const desired = [A, { title: 'F', children: [B, { title: 'G', children: [C] }] }];
  const stats = await reconcile(api, 'root', desired);
  assert.deepEqual(api.tree(), desired);
  assert.equal(stats.created, 5);
});

test('a second run writes nothing', async () => {
  const api = fakeBookmarks();
  const desired = [A, { title: 'F', children: [B, C] }, D];
  await reconcile(api, 'root', desired);
  api.writes.length = 0;
  const stats = await reconcile(api, 'root', desired);
  assert.deepEqual(api.writes, []);
  assert.deepEqual(stats, { created: 0, updated: 0, moved: 0, removed: 0 });
});

test('reorders, removes, adds and renames in place', async () => {
  const api = fakeBookmarks();
  await reconcile(api, 'root', [A, B, C, { title: 'Old', children: [D] }]);
  api.writes.length = 0;
  const renamed = { title: 'B renamed', url: B.url };
  const desired = [C, renamed, D, A];
  const stats = await reconcile(api, 'root', desired);
  assert.deepEqual(api.tree(), desired);
  assert.deepEqual(stats, { created: 1, updated: 1, moved: 2, removed: 1 });
  assert.ok(api.writes.includes('removeTree Old'));
});

test('reverses a list using only forward moves', async () => {
  const api = fakeBookmarks();
  await reconcile(api, 'root', [A, B, C, D]);
  await reconcile(api, 'root', [D, C, B, A]);
  assert.deepEqual(api.tree(), [D, C, B, A]);
});

test('duplicate entries are kept as duplicates', async () => {
  const api = fakeBookmarks();
  await reconcile(api, 'root', [A, A, B]);
  api.writes.length = 0;
  await reconcile(api, 'root', [A, A, B]);
  assert.deepEqual(api.tree(), [A, A, B]);
  assert.deepEqual(api.writes, []);
});

test('local edits inside the folder are reverted', async () => {
  const api = fakeBookmarks();
  await reconcile(api, 'root', [A, B]);
  await api.create({ parentId: 'root', title: 'Mine', url: 'https://mine.example/' });
  await reconcile(api, 'root', [A, B]);
  assert.deepEqual(api.tree(), [A, B]);
});

test('parseBookmarks accepts both shapes and normalises URLs', () => {
  const list = [{ title: ' A ', url: 'https://a.example' }];
  const expected = [{ title: 'A', url: 'https://a.example/' }];
  assert.deepEqual(parseBookmarks(JSON.stringify(list)), expected);
  assert.deepEqual(parseBookmarks(JSON.stringify({ bookmarks: list })), expected);
});

test('parseBookmarks rejects bad input with a location', () => {
  const parse = (value) => () => parseBookmarks(JSON.stringify(value));
  assert.throws(() => parseBookmarks('{nope'), /not valid JSON/);
  assert.throws(parse({ nope: 1 }), /Expected a JSON array/);
  assert.throws(parse([{ title: 'x' }]), /bookmarks\[0\] \(x\): needs either/);
  assert.throws(parse([{ title: 'f', children: [{ url: 'https://a' }] }]), /children\[0\]: "title"/);
  assert.throws(parse([{ title: 'x', url: 'javascript:alert(1)' }]), /not allowed/);
  assert.throws(parse([{ title: 'x', url: 'nope' }]), /invalid url/);
  assert.throws(parse([{ title: 'x', url: 'https://a', children: [] }]), /cannot have a "url"/);
});

test('fileRequest turns a pasted page URL into the raw file URL', () => {
  assert.deepEqual(fileRequest({ url: ' https://github.com/o/r/blob/main/dir/b.json#L3 ' }), {
    url: 'https://github.com/o/r/raw/main/dir/b.json',
    origins: ['https://github.com/*', 'https://raw.githubusercontent.com/*'],
  });
  assert.deepEqual(fileRequest({ url: 'https://gitlab.example/g/sub/p/-/blob/main/b.json' }), {
    url: 'https://gitlab.example/g/sub/p/-/raw/main/b.json',
    origins: ['https://gitlab.example/*'],
  });
  assert.deepEqual(fileRequest({ url: 'https://raw.githubusercontent.com/o/r/main/b.json' }).origins, [
    'https://raw.githubusercontent.com/*',
  ]);
  assert.throws(() => fileRequest({ url: '' }), /required/);
  assert.throws(() => fileRequest({ url: 'http://x.example/b.json' }), /https/);
  assert.throws(() => fileRequest({ url: 'file:///etc/passwd' }), /https/);
});

test('fetch sends cookies only for sources that opted in, and never a header', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push(init);
    return { ok: true, headers: new Headers({ 'content-type': 'text/plain' }), text: async () => '[]' };
  };
  await fetchBookmarksFile({ url: 'https://x.example/b.json', useSession: false }, fetchImpl);
  await fetchBookmarksFile({ url: 'https://x.example/b.json', useSession: true }, fetchImpl);
  assert.deepEqual(calls.map((c) => c.credentials), ['omit', 'include']);
  assert.ok(calls.every((c) => c.headers === undefined));
});

test('fetch explains a sign-in page and a 404', async () => {
  const respond = (response) => async () => ({ headers: new Headers(), text: async () => '<html><body>Sign in</body></html>', ...response });
  const html = respond({ ok: true, headers: new Headers({ 'content-type': 'text/html; charset=utf-8' }) });
  await assert.rejects(fetchBookmarksFile({ url: 'https://x.example/b.json', useSession: true }, html), /sign in to x.example/);
  const missing = respond({ ok: false, status: 404 });
  await assert.rejects(fetchBookmarksFile({ url: 'https://x.example/b.json' }, missing), /404.*enable "use my browser sign-in"/);
});

test('editUrl points at the host editor only for files in a repository', () => {
  assert.equal(editUrl({ url: 'https://github.com/o/r/blob/main/dir/b.json#L3' }), 'https://github.com/o/r/edit/main/dir/b.json');
  assert.equal(editUrl({ url: 'https://gitlab.example/g/p/-/raw/main/b.json?x=1' }), 'https://gitlab.example/g/p/-/edit/main/b.json');
  assert.equal(editUrl({ url: 'https://files.example/team/bookmarks.json' }), null);
  assert.equal(editUrl({ url: '' }), null);
});

test('a folder serialises back to a file the parser reads as the same tree', () => {
  const nodes = [
    { id: '1', title: 'A', url: 'https://a.example/' },
    { id: '2', title: 'F', children: [{ id: '3', title: 'B', url: 'https://b.example/' }, { id: '4', title: 'Empty' }] },
  ];
  const tree = toTree(nodes);
  assert.deepEqual(tree, [A, { title: 'F', children: [B, { title: 'Empty', children: [] }] }]);
  assert.deepEqual(parseBookmarks(formatFile(tree, '{"bookmarks":[]}')), tree);
});

test('formatFile keeps the shape of the repository file', () => {
  assert.equal(formatFile([A], '[]'), `${JSON.stringify([A], null, 2)}\n`);
  assert.deepEqual(JSON.parse(formatFile([A], '{"owner":"team-x","bookmarks":[]}')), { owner: 'team-x', bookmarks: [A] });
  assert.deepEqual(JSON.parse(formatFile([A], 'not json')), { bookmarks: [A] });
});

const EXPORT = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<!-- This is an automatically generated file. <DL><DT><A HREF="https://comment.example">no</A> -->
<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">
<TITLE>Bookmarks</TITLE>
<H1>Bookmarks</H1>
<DL><p>
    <DT><H3 ADD_DATE="1700000000" LAST_MODIFIED="1700000001" PERSONAL_TOOLBAR_FOLDER="true">Bookmarks bar</H3>
    <DL><p>
        <DT><A HREF="https://a.example/?x=1&amp;y=2" ADD_DATE="1700000000" ICON="data:image/png;base64,AAAA">Tom &amp; Jerry &lt;3 &#233;</A>
        <DT><A HREF="https://icon-only.example/" ADD_DATE="1"></A>
        <DT><H3>Empty</H3>
        <DL><p>
        </DL><p>
        <HR>
        <DT><H3>Nested</H3>
        <DL><p>
            <DT><a href='https://b.example/'>B</a>
        </DL><p>
    </DL><p>
    <DT><A HREF="https://c.example/">C</A>
</DL><p>
`;

test('a browser export is read: folders, entities, icon-only bookmarks, no dates or icons', () => {
  assert.deepEqual(parseBookmarks(EXPORT), [
    {
      title: 'Bookmarks bar',
      children: [
        { title: 'Tom & Jerry <3 é', url: 'https://a.example/?x=1&y=2' },
        { title: '', url: 'https://icon-only.example/' },
        { title: 'Empty', children: [] },
        { title: 'Nested', children: [B] },
      ],
    },
    C,
  ]);
});

test('Netscape output parses back to the same tree and formatFile keeps the format', () => {
  const tree = parseBookmarks(EXPORT);
  const written = formatFile(tree, EXPORT);
  assert.match(written, /^<!DOCTYPE NETSCAPE-Bookmark-file-1>/);
  assert.doesNotMatch(written, /ADD_DATE|ICON/);
  assert.match(written, /HREF="https:\/\/a\.example\/\?x=1&amp;y=2">Tom &amp; Jerry &lt;3 é</);
  assert.deepEqual(parseBookmarks(written), tree);
  assert.equal(formatNetscape(parseNetscape(written)), written);
});

test('the same rules apply to HTML as to JSON', () => {
  const file = (item) => `<!DOCTYPE NETSCAPE-Bookmark-file-1>\n<DL><p>\n${item}\n</DL><p>`;
  assert.throws(() => parseBookmarks(file('<DT><A HREF="javascript:alert(1)">x</A>')), /bookmarks\[0\] \(x\): javascript: URLs are not allowed/);
  assert.throws(() => parseBookmarks(file('<DT><A>no link</A>')), /needs either/);
  assert.throws(() => parseBookmarks('<html><body>Sign in</body></html>'), /Not a bookmarks file/);
});

test('both example files describe the same tree', () => {
  const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
  assert.deepEqual(parseBookmarks(read('bookmarks.example.html')), parseBookmarks(read('bookmarks.example.json')));
});

test('an .html bookmarks file served as text/html is not mistaken for a sign-in page', async () => {
  const fetchImpl = async () => ({ ok: true, headers: new Headers({ 'content-type': 'text/html' }), text: async () => EXPORT });
  assert.equal(await fetchBookmarksFile({ url: 'https://x.example/b.html' }, fetchImpl), EXPORT);
});

test('canonical gives a folder the same form as its parsed file', () => {
  const nodes = [{ id: '1', title: ' A ', url: 'https://a.example/' }, { id: '2', title: 'F', children: [] }];
  assert.equal(canonical(nodes), JSON.stringify(parseBookmarks('[{"title":"A","url":"https://a.example"},{"title":"F","children":[]}]')));
  assert.match(canonical([{ id: '1', title: 'x', url: 'javascript:void(0)' }]), /^invalid:/);
});

test('diffTrees lists additions and removals with their folder path', () => {
  const before = [A, { title: 'F', children: [B, C] }];
  const after = [A, { title: 'F', children: [C, { title: 'B2', url: B.url }, D] }, { title: 'New', children: [] }];
  assert.deepEqual(diffTrees(before, after), {
    added: ['F / B2 — https://b.example/', 'F / D — https://d.example/', 'New /'],
    removed: ['F / B — https://b.example/'],
    reordered: false,
  });
});

test('diffTrees tells a pure reorder from no change, and counts duplicates', () => {
  assert.deepEqual(diffTrees([A, B], [B, A]), { added: [], removed: [], reordered: true });
  assert.deepEqual(diffTrees([A, B], [A, B]), { added: [], removed: [], reordered: false });
  assert.deepEqual(diffTrees([A], [A, A]).added, ['A — https://a.example/']);
});

test('an edit link says where to suggest changes for a file served elsewhere', () => {
  const internal = 'https://bookmarks.intranet.example/aws.json';
  assert.equal(editUrl({ url: internal }), null);
  assert.equal(
    editUrl({ url: internal, editLink: ' https://github.com/o/r/blob/main/bookmarks/aws.json ' }),
    'https://github.com/o/r/edit/main/bookmarks/aws.json',
  );
  // It wins over the file link, and a link in another form is opened as it is.
  assert.equal(
    editUrl({ url: 'https://github.com/a/b/blob/main/x.json', editLink: 'https://gitlab.example/g/p/-/blob/main/x.json' }),
    'https://gitlab.example/g/p/-/edit/main/x.json',
  );
  assert.equal(editUrl({ url: internal, editLink: 'https://wiki.example/how-to-change-bookmarks' }), 'https://wiki.example/how-to-change-bookmarks');
  assert.equal(editUrl({ url: internal, editLink: 'http://github.com/o/r/blob/main/x.json' }), null);
  assert.equal(editUrl({ url: internal, editLink: 'not a link' }), null);
});
