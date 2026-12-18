function when(at) {
  const date = new Date(at);
  const time = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (date.toDateString() === new Date().toDateString()) return `at ${time}`;
  return `on ${date.toLocaleDateString([], { day: 'numeric', month: 'short' })}, ${time}`;
}

export function describeResult(result) {
  if (result.state === 'modified') {
    return result.remoteChanged
      ? 'You changed this folder, and so did your team. It is on hold until you share or undo your changes.'
      : 'You changed this folder. It is on hold until you share or undo your changes.';
  }
  if (result.state === 'error') return `Could not update: ${result.message}`;
  const { created, updated, moved, removed } = result.stats;
  const changes = [
    created && `${created} added`,
    updated && `${updated} renamed`,
    moved && `${moved} moved`,
    removed && `${removed} removed`,
  ].filter(Boolean);
  return changes.length === 0
    ? `Up to date · checked ${when(result.at)}`
    : `Updated ${when(result.at)} · ${changes.join(', ')}`;
}

// Fills `container` with one block per collection. `decorate(actions, result)`
// may add buttons to a block.
export function renderStatus(container, status, decorate) {
  container.replaceChildren();
  if (!status?.results?.length) {
    const empty = document.createElement('p');
    empty.className = 'note';
    empty.textContent = 'No bookmark collections yet. Open Settings to add your first one.';
    container.append(empty);
    return;
  }
  for (const result of status.results) {
    const block = document.createElement('div');
    block.className = `status ${result.state}`;
    const text = document.createElement('div');
    const name = document.createElement('strong');
    name.textContent = result.name;
    const detail = document.createElement('span');
    detail.textContent = describeResult(result);
    text.append(name, detail);
    block.append(text);

    const actions = document.createElement('div');
    actions.className = 'actions';
    decorate?.(actions, result);
    if (actions.childElementCount > 0) block.append(actions);
    container.append(block);
  }
}
