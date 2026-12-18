import { DEFAULT_INTERVAL, MIN_INTERVAL, SOURCE_DEFAULTS, fetchBookmarksFile } from './lib/source.js';
import { parseBookmarks } from './lib/parse.js';
import { canonical } from './lib/serialize.js';
import { reconcile } from './lib/sync.js';

const ALARM = 'git-bookmark-sync';

async function loadConfig() {
  const { config } = await chrome.storage.local.get('config');
  return {
    intervalMinutes: Math.max(MIN_INTERVAL, Number(config?.intervalMinutes) || DEFAULT_INTERVAL),
    sources: (config?.sources ?? []).map((s) => ({ ...SOURCE_DEFAULTS, ...s })),
  };
}

async function schedule() {
  const config = await loadConfig();
  await chrome.alarms.clear(ALARM);
  if (config.sources.length === 0) return;
  await chrome.alarms.create(ALARM, { periodInMinutes: config.intervalMinutes });
}

async function bookmarksBarId() {
  const [root] = await chrome.bookmarks.getTree();
  // folderType is recent; id "1" is the long-standing fallback.
  return root.children.find((n) => n.folderType === 'bookmarks-bar')?.id ?? '1';
}

async function findFolder(id) {
  try {
    const [node] = await chrome.bookmarks.get(id);
    return node && node.url === undefined ? node : null;
  } catch {
    return null; // no such bookmark
  }
}

async function targetParentId(source) {
  if (!source.parentId) return bookmarksBarId();
  const parent = await findFolder(source.parentId);
  if (!parent) throw new Error('The folder chosen to sync into no longer exists — pick another one in Settings');
  return parent.id;
}

// Each source's folder is tracked by id. It is moved only when the configured
// location changes, so a folder the user dragged elsewhere stays where it is.
// Returns { id, created }.
async function managedFolder(source, folders) {
  const parentId = await targetParentId(source);
  let entry = folders[source.id];
  // Before 0.3 only the id was stored; such a folder stays where it is.
  if (typeof entry === 'string') entry = folders[source.id] = { id: entry, placedIn: parentId };
  const node = entry && (await findFolder(entry.id));

  if (!node) {
    const created = await chrome.bookmarks.create({ parentId, title: source.name });
    folders[source.id] = { id: created.id, placedIn: parentId };
    return { id: created.id, created: true };
  }
  if (node.title !== source.name) await chrome.bookmarks.update(node.id, { title: source.name });
  if (entry.placedIn !== parentId) {
    if (node.parentId !== parentId) await chrome.bookmarks.move(node.id, { parentId });
    folders[source.id] = { id: node.id, placedIn: parentId };
  }
  return { id: node.id, created: false };
}

async function localState(folderId) {
  const [folder] = await chrome.bookmarks.getSubTree(folderId);
  return canonical(folder.children ?? []);
}

// `synced[source.id]` remembers what the folder and the file looked like right
// after the last sync. A folder that no longer looks like that was edited by
// the user; it is left alone until the repository catches up (the pull request
// was merged) or the user discards the edits.
async function syncSource(source, folders, synced) {
  const result = { id: source.id, name: source.name, at: Date.now() };
  try {
    const desired = parseBookmarks(await fetchBookmarksFile(source));
    const remote = JSON.stringify(desired);
    const folder = await managedFolder(source, folders);
    const last = synced[source.id];

    if (last && !folder.created) {
      const local = await localState(folder.id);
      if (local !== last.local && local !== remote) {
        return { ...result, state: 'modified', remoteChanged: remote !== last.remote };
      }
    }

    const stats = await reconcile(chrome.bookmarks, folder.id, desired);
    // Re-read instead of assuming: Chrome may store a URL slightly differently.
    synced[source.id] = { local: await localState(folder.id), remote };
    return { ...result, state: 'ok', stats };
  } catch (e) {
    return { ...result, state: 'error', message: e.message };
  }
}

function keepOnly(sources, stored) {
  const kept = {};
  for (const source of sources) if (stored[source.id]) kept[source.id] = stored[source.id];
  return kept;
}

async function syncAll(discardId) {
  const { sources } = await loadConfig();
  const stored = await chrome.storage.local.get(['folders', 'synced']);

  // Removed sources are forgotten; their folders stay as ordinary bookmarks.
  const folders = keepOnly(sources, stored.folders ?? {});
  const synced = keepOnly(sources, stored.synced ?? {});
  if (discardId) delete synced[discardId]; // forget the edits: the repository wins

  const results = [];
  // One source failing must not stop the others.
  for (const source of sources) results.push(await syncSource(source, folders, synced));

  await chrome.storage.local.set({ folders, synced });
  return { at: Date.now(), results };
}

async function showBadge(results) {
  const failed = results.filter((r) => r.state === 'error').length;
  const modified = results.some((r) => r.state === 'modified');
  await chrome.action.setBadgeBackgroundColor({ color: failed ? '#b3261e' : '#b26a00' });
  await chrome.action.setBadgeText({ text: failed ? String(failed) : modified ? '±' : '' });
}

let running = null;

function runSync(discardId) {
  if (running) {
    // A discard must not be swallowed by a sync that is already under way.
    return discardId ? running.then(() => runSync(discardId)) : running;
  }
  running = (async () => {
    try {
      const status = await syncAll(discardId);
      await chrome.storage.local.set({ status });
      await showBadge(status.results);
      return status;
    } finally {
      running = null;
    }
  })();
  return running;
}

// --- noticing edits right away, so the badge and popup are current

async function isInsideManagedFolder(id) {
  const { folders = {} } = await chrome.storage.local.get('folders');
  const managed = new Set(Object.values(folders).map((entry) => entry.id ?? entry));
  for (let current = id; current; ) {
    if (managed.has(current)) return true;
    let node;
    try {
      [node] = await chrome.bookmarks.get(current);
    } catch {
      return false;
    }
    current = node?.parentId;
  }
  return false;
}

let recheck = null;

async function onBookmarkEdit(...ids) {
  if (running) return; // our own writes
  for (const id of ids) {
    if (await isInsideManagedFolder(id)) {
      clearTimeout(recheck);
      recheck = setTimeout(() => runSync(), 1500); // let a burst of edits settle
      return;
    }
  }
}

chrome.bookmarks.onCreated.addListener((_id, node) => onBookmarkEdit(node.parentId));
chrome.bookmarks.onChanged.addListener((id) => onBookmarkEdit(id));
chrome.bookmarks.onRemoved.addListener((_id, info) => onBookmarkEdit(info.parentId));
chrome.bookmarks.onMoved.addListener((_id, info) => onBookmarkEdit(info.parentId, info.oldParentId));

// --- triggers

chrome.runtime.onInstalled.addListener(() => {
  schedule().then(() => runSync());
});
chrome.runtime.onStartup.addListener(() => {
  runSync();
});
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM) runSync();
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.config) schedule();
});
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === 'discard') runSync(message.id).then(sendResponse);
  else if (message?.type === 'sync') runSync().then(sendResponse);
  else return false;
  return true; // async response
});
