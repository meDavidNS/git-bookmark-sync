// Makes a bookmark folder match a desired tree with as few writes as possible.
// `api` is chrome.bookmarks (or a fake with the same promise-based methods).

const isFolder = (node) => node.url === undefined;

export async function reconcile(api, parentId, desired, stats = newStats()) {
  const existing = await api.getChildren(parentId);
  const pool = [...existing];
  const matches = new Array(desired.length).fill(null);

  const take = (i, predicate) => {
    if (matches[i]) return;
    const at = pool.findIndex(predicate);
    if (at >= 0) matches[i] = pool.splice(at, 1)[0];
  };

  // Exact matches first, so a retitled bookmark cannot steal a sibling's node.
  desired.forEach((want, i) =>
    take(i, (have) =>
      isFolder(want)
        ? isFolder(have) && have.title === want.title
        : have.url === want.url && have.title === want.title,
    ),
  );
  // Then same URL with another title: a rename, keep the node.
  desired.forEach((want, i) => {
    if (!isFolder(want)) take(i, (have) => have.url === want.url);
  });

  // Whatever is left is not in the repository any more.
  for (const stale of pool) {
    if (isFolder(stale)) await api.removeTree(stale.id);
    else await api.remove(stale.id);
    stats.removed++;
  }

  // Walk left to right. Positions before i are final, so a matched node is
  // always at i or later and only ever moves towards the front — which avoids
  // the index shift chrome.bookmarks.move applies when moving a node down.
  const kept = new Set(matches.filter(Boolean).map((n) => n.id));
  const order = existing.filter((n) => kept.has(n.id)).map((n) => n.id);

  for (let i = 0; i < desired.length; i++) {
    const want = desired[i];
    let node = matches[i];

    if (!node) {
      node = await api.create({
        parentId,
        index: i,
        title: want.title,
        ...(isFolder(want) ? {} : { url: want.url }),
      });
      order.splice(i, 0, node.id);
      stats.created++;
    } else {
      const at = order.indexOf(node.id);
      if (at !== i) {
        await api.move(node.id, { parentId, index: i });
        order.splice(at, 1);
        order.splice(i, 0, node.id);
        stats.moved++;
      }
      if (node.title !== want.title) {
        await api.update(node.id, { title: want.title });
        stats.updated++;
      }
    }

    if (isFolder(want)) await reconcile(api, node.id, want.children, stats);
  }

  return stats;
}

export function newStats() {
  return { created: 0, updated: 0, moved: 0, removed: 0 };
}
