import { editUrl } from './lib/source.js';
import { renderStatus } from './status.js';

const statusEl = document.getElementById('status');
const syncButton = document.getElementById('sync');

const { status, config } = await chrome.storage.local.get(['status', 'config']);
const sources = config?.sources ?? [];

function button(label, onClick) {
  const el = document.createElement('button');
  el.textContent = label;
  el.className = 'small';
  el.addEventListener('click', onClick);
  return el;
}

// A collection with local edits: share them with the team, or drop them.
function decorate(line, result) {
  if (result.state !== 'modified') return;
  const source = sources.find((s) => s.id === result.id);
  if (source && editUrl(source)) {
    line.append(
      button('Share my changes…', () => {
        chrome.tabs.create({ url: chrome.runtime.getURL(`propose.html?id=${encodeURIComponent(result.id)}`) });
      }),
    );
  }
  line.append(
    button('Undo my changes', async () => {
      show(await chrome.runtime.sendMessage({ type: 'discard', id: result.id }));
    }),
  );
}

function show(next) {
  renderStatus(statusEl, next, decorate);
}

syncButton.addEventListener('click', async () => {
  syncButton.disabled = true;
  statusEl.replaceChildren(Object.assign(document.createElement('p'), { className: 'note', textContent: 'Checking…' }));
  try {
    show(await chrome.runtime.sendMessage({ type: 'sync' }));
  } finally {
    syncButton.disabled = false;
  }
});

document.getElementById('options').addEventListener('click', () => chrome.runtime.openOptionsPage());

syncButton.disabled = sources.length === 0;
show(sources.length > 0 ? status : null);
