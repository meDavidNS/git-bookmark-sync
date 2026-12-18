import { SOURCE_DEFAULTS, editUrl, fetchBookmarksFile } from './lib/source.js';
import { parseBookmarks } from './lib/parse.js';
import { diffTrees } from './lib/diff.js';
import { formatFile, toTree } from './lib/serialize.js';

const $ = (id) => document.getElementById(id);

function say(text, kind = '') {
  $('message').textContent = text;
  $('message').className = kind;
}

function showChanges({ added, removed, reordered }) {
  const list = $('changes');
  const item = (sign, label, kind) => {
    const li = document.createElement('li');
    li.textContent = `${sign} ${label}`;
    li.className = kind;
    list.append(li);
  };
  removed.forEach((label) => item('−', label, 'error'));
  added.forEach((label) => item('+', label, 'ok'));
  if (reordered) item('↕', 'Only the order of the bookmarks changed.', '');
}

async function prepare() {
  const id = new URLSearchParams(location.search).get('id');
  const { config, folders = {} } = await chrome.storage.local.get(['config', 'folders']);
  const stored = config?.sources?.find((s) => s.id === id);
  if (!stored) throw new Error('This source no longer exists.');
  const source = { ...SOURCE_DEFAULTS, ...stored };
  $('title').textContent = `Propose changes to “${source.name}”`;

  const target = editUrl(source);
  if (!target) throw new Error('This source is a plain file URL, not a file in a repository, so there is nowhere to propose changes.');

  const folderId = folders[id]?.id ?? folders[id];
  if (!folderId) throw new Error('This source has not been synced yet.');
  const [folder] = await chrome.bookmarks.getSubTree(folderId);

  const remoteText = await fetchBookmarksFile(source);
  const remote = parseBookmarks(remoteText);
  const fileText = formatFile(toTree(folder.children ?? []), remoteText);
  // Also validates: the repository must never receive a file the sync would reject.
  const proposed = parseBookmarks(fileText);

  if (JSON.stringify(proposed) === JSON.stringify(remote)) {
    say('Your folder is identical to the repository — nothing to propose.', 'ok');
    return;
  }

  say('');
  showChanges(diffTrees(remote, proposed));
  $('file').value = fileText;
  $('proposal').hidden = false;
  $('go').addEventListener('click', async () => {
    await navigator.clipboard.writeText(fileText);
    await chrome.tabs.create({ url: target });
    say('Copied. Paste it in the editor tab, commit to a new branch and open the pull request.', 'ok');
  });
}

prepare().catch((e) => say(e.message, 'error'));
