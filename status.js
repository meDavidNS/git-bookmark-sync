export function describeResult(result) {
  const when = new Date(result.at).toLocaleString();
  if (result.state === 'modified') {
    return result.remoteChanged
      ? 'You have local changes, and the repository has changed too. Syncing is paused until you propose or discard yours.'
      : 'You have local changes. Syncing is paused until they are merged in the repository, or you discard them.';
  }
  if (result.state === 'error') return `Failed (${when}): ${result.message}`;
  const { created, updated, moved, removed } = result.stats;
  return created + updated + moved + removed === 0
    ? `In sync — checked ${when}.`
    : `Synced ${when}: ${created} added, ${updated} renamed, ${moved} moved, ${removed} removed.`;
}

// Fills `container` with one line per source. `decorate(line, result)` may add controls.
export function renderStatus(container, status, decorate) {
  container.replaceChildren();
  if (!status?.results?.length) {
    container.textContent = 'No sources configured yet.';
    return;
  }
  for (const result of status.results) {
    const line = document.createElement('p');
    const name = document.createElement('strong');
    name.textContent = `${result.name}: `;
    line.append(name, describeResult(result));
    line.className = result.state === 'error' ? 'error' : '';
    container.append(line);
    decorate?.(line, result);
  }
}
