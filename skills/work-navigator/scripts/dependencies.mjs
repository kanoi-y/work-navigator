// Tarjan's algorithm returns one component per group of mutually reachable issues.
export function components(issues) {
  const byId = new Map(issues.map(issue => [issue.id, issue]));
  const stack = [];
  const onStack = new Set();
  const index = new Map();
  const low = new Map();
  const groups = [];
  function visit(id) {
    index.set(id, index.size);
    low.set(id, index.get(id));
    stack.push(id);
    onStack.add(id);
    for (const dependency of byId.get(id).dependsOn) {
      if (!byId.has(dependency)) continue;
      if (!index.has(dependency)) {
        visit(dependency);
        low.set(id, Math.min(low.get(id), low.get(dependency)));
      } else if (onStack.has(dependency)) {
        low.set(id, Math.min(low.get(id), index.get(dependency)));
      }
    }
    if (low.get(id) !== index.get(id)) return;
    const group = [];
    while (stack.length) {
      const member = stack.pop();
      onStack.delete(member);
      group.push(member);
      if (member === id) break;
    }
    groups.push(group.sort());
  }
  for (const id of [...byId.keys()].sort()) if (!index.has(id)) visit(id);
  return groups;
}

export function dependencyLayers(issues) {
  const groups = components(issues);
  const owner = new Map(groups.flatMap((group, index) => group.map(id => [id, index])));
  const byId = new Map(issues.map(issue => [issue.id, issue]));
  const depth = new Map();
  const layers = new Map();
  // Components are returned in prerequisite-first order.
  for (const [index, group] of groups.entries()) {
    const predecessors = group.flatMap(id => byId.get(id).dependsOn)
      .map(id => owner.get(id)).filter(other => other !== undefined && other !== index);
    const layer = Math.max(0, ...predecessors.map(other => depth.get(other) + 1));
    depth.set(index, layer);
    for (const id of group) layers.set(id, layer);
  }
  return layers;
}
