// A reviewer-style summary of what differs between two bookmark trees.

function entries(tree, path = []) {
  return tree.flatMap((node) => {
    const here = [...path, node.title || '(untitled)'];
    return node.children
      ? [{ label: `${here.join(' / ')} /`, key: `folder\n${here.join('\n')}` }, ...entries(node.children, here)]
      : [{ label: `${here.join(' / ')} — ${node.url}`, key: `link\n${here.join('\n')}\n${node.url}` }];
  });
}

// Removes one occurrence per match, so duplicates are counted correctly.
function minus(a, b) {
  const pool = b.map((e) => e.key);
  return a
    .filter((e) => {
      const at = pool.indexOf(e.key);
      if (at < 0) return true;
      pool.splice(at, 1);
      return false;
    })
    .map((e) => e.label);
}

// Returns { added, removed, reordered }. A rename or a move shows as one of each.
export function diffTrees(before, after) {
  const from = entries(before);
  const to = entries(after);
  const added = minus(to, from);
  const removed = minus(from, to);
  const reordered =
    added.length === 0 && removed.length === 0 && JSON.stringify(before) !== JSON.stringify(after);
  return { added, removed, reordered };
}
