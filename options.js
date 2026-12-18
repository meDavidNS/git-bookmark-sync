import { DEFAULT_INTERVAL, MIN_INTERVAL, SOURCE_DEFAULTS, editUrl, fileRequest } from './lib/source.js';
import { renderStatus } from './status.js';

const $ = (id) => document.getElementById(id);
const list = $('sources');
const message = $('message');

function say(text, kind = '') {
  message.textContent = text;
  message.className = `note ${kind}`;
}

// The interval is a list of friendly choices; keep a saved value that is not on it.
function showInterval(minutes) {
  const select = $('intervalMinutes');
  if (![...select.options].some((o) => Number(o.value) === minutes)) {
    select.add(new Option(`Every ${minutes} minutes`, String(minutes)));
  }
  select.value = String(minutes);
}

// Every existing bookmark folder a source may live in, as { id, label }.
// Managed folders are left out: anything put inside one is deleted on sync.
let folderChoices = [];
let defaultParentId = '1';

async function loadFolderChoices() {
  const [root] = await chrome.bookmarks.getTree();
  const { folders = {} } = await chrome.storage.local.get('folders');
  const managed = new Set(Object.values(folders).map((entry) => entry.id ?? entry));
  defaultParentId = root.children.find((n) => n.folderType === 'bookmarks-bar')?.id ?? '1';

  const walk = (nodes, depth) => {
    for (const node of nodes) {
      if (node.url !== undefined || managed.has(node.id)) continue;
      folderChoices.push({ id: node.id, label: `${'\u00a0\u00a0\u00a0'.repeat(depth)}${node.title || '(untitled)'}` });
      walk(node.children ?? [], depth + 1);
    }
  };
  walk(root.children, 0);
}

function addSource(source) {
  const values = { ...SOURCE_DEFAULTS, ...source };
  const card = $('sourceTemplate').content.firstElementChild.cloneNode(true);
  card.dataset.id = values.id || crypto.randomUUID();
  card.querySelector('.name').value = values.name;
  card.querySelector('.url').value = values.url;
  card.querySelector('.useSession').checked = values.useSession;
  card.querySelector('.editLink').value = values.editLink;

  const parent = card.querySelector('.parentId');
  for (const { id, label } of folderChoices) parent.add(new Option(label, id));
  // Falls back to the bookmarks bar when nothing was chosen or the folder is gone.
  parent.value = folderChoices.some((c) => c.id === values.parentId) ? values.parentId : defaultParentId;

  card.querySelector('.remove').addEventListener('click', () => card.remove());
  list.append(card);
}

function readForm() {
  const sources = [...list.querySelectorAll('.source')].map((card) => ({
    id: card.dataset.id,
    name: card.querySelector('.name').value.trim(),
    url: card.querySelector('.url').value.trim(),
    useSession: card.querySelector('.useSession').checked,
    parentId: card.querySelector('.parentId').value,
    editLink: card.querySelector('.editLink').value.trim(),
  }));
  const intervalMinutes = Math.max(MIN_INTERVAL, Number($('intervalMinutes').value) || DEFAULT_INTERVAL);
  return { sources, intervalMinutes };
}

async function load() {
  await loadFolderChoices();
  const { config } = await chrome.storage.local.get('config');
  showInterval(Number(config?.intervalMinutes) || DEFAULT_INTERVAL);
  const sources = config?.sources ?? [];
  if (sources.length === 0) addSource({});
  else sources.forEach(addSource);
}

$('add').addEventListener('click', () => addSource({}));

$('form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const config = readForm();

  const needed = new Set();
  try {
    for (const source of config.sources) {
      if (source.editLink && !editUrl(source)) {
        throw new Error(`“${source.name}”: the link for suggesting changes must start with https://`);
      }
      for (const origin of fileRequest(source).origins) needed.add(origin);
    }
  } catch (e) {
    say(e.message, 'error');
    return;
  }

  // Must be the first await: the permission prompt needs the click's user gesture.
  if (needed.size > 0) {
    const granted = await chrome.permissions.request({ origins: [...needed] });
    if (!granted) {
      say('Nothing was saved: without that permission the bookmark files cannot be opened.', 'error');
      return;
    }
  }

  // Give back access to hosts no source uses any more.
  const held = (await chrome.permissions.getAll()).origins ?? [];
  const unused = held.filter((origin) => !needed.has(origin));
  if (unused.length > 0) await chrome.permissions.remove({ origins: unused });

  await chrome.storage.local.set({ config });
  say('Saved. Fetching your bookmarks…');
  const status = await chrome.runtime.sendMessage({ type: 'sync' });
  message.className = '';
  renderStatus(message, status);
});

load();
