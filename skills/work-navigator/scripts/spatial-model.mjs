const named = (type, id) => type + ':' + id;
const string = value => typeof value === 'string' && value.trim();

export function safeUrl(value) {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

function artifactModel(metadata, action, task, project, observedAt) {
  const location = metadata.location;
  const external = location?.kind === 'external' ? safeUrl(location.value) : null;
  const local = location?.kind === 'local' && string(location.value) ? location.value : null;
  const comparisons = [
    [metadata.sourceVersion, action.version],
    [metadata.prHeadSha, action.prHeadSha ?? (action.kind === 'review' ? action.version : null)],
    [metadata.commitSha, action.commitSha],
    [metadata.issueUpdatedAt, task.updatedAt],
  ].filter(([saved]) => string(saved));
  const conflict = comparisons.some(([saved, current]) => string(current) && saved !== current);
  const verified = comparisons.length > 0 && comparisons.every(([saved, current]) => saved === current);
  const generated = Date.parse(metadata.generatedAt);
  const freshness = conflict || action.packetStatus === 'stale' ? 'stale'
    : !local && !external ? 'missing'
    : !project.stale && project.coverage !== 'unknown' && action.state !== 'unknown' && verified
      && Number.isFinite(generated) && generated <= Date.parse(observedAt) + 60000 ? 'ready' : 'unknown';
  return {
    id: named('artifact', JSON.stringify([action.id, metadata.id])),
    sourceId: metadata.id,
    parentId: named('action', action.id),
    kind: 'artifact',
    artifactKind: metadata.kind,
    title: metadata.title,
    projectId: project.id,
    taskId: task.id,
    actionId: action.id,
    freshness,
    generatedAt: string(metadata.generatedAt) ? metadata.generatedAt : null,
    sourceVersion: string(metadata.sourceVersion) ? metadata.sourceVersion : null,
    revisions: comparisons.map(([saved]) => saved),
    evidence: (Array.isArray(metadata.evidenceUrls) ? metadata.evidenceUrls : []).map(safeUrl).filter(Boolean),
    local,
    external,
  };
}

export function buildSpatialModel(navigation, { workspaceId } = {}) {
  const { stale, capturedAt } = navigation;
  const projects = navigation.projects ?? [{
    id: navigation.repository, name: navigation.repository, repositories: [navigation.repository],
    goal: navigation.goal, capturedAt, stale, coverage: navigation.coverage, gaps: navigation.gaps,
    doneCount: navigation.doneCount, totalCount: navigation.totalCount,
    candidates: navigation.candidates,
  }];
  const projectById = new Map(projects.map(project => [project.id, project]));
  const milestones = new Map();
  const cycles = new Set(navigation.cycleIssueIds);
  const tasks = navigation.issues.map(issue => {
    const projectId = issue.projectId ?? projects[0].id;
    const milestone = typeof issue.milestone === 'string' ? { id: issue.milestone, title: issue.milestone } : issue.milestone;
    const milestoneId = string(milestone?.id) && string(milestone.title)
      ? named('milestone', JSON.stringify([projectId, milestone.id])) : null;
    if (milestoneId) milestones.set(milestoneId, {
      id: milestoneId, sourceId: milestone.id, kind: 'milestone', title: milestone.title,
      projectId, parentId: named('project', projectId),
    });
    return {
      dependsOn: issue.dependsOn, dependencyStatus: issue.dependencyStatus,
      suggestedDependsOn: issue.suggestedDependsOn, title: issue.title, description: issue.description,
      acceptanceCriteria: issue.acceptanceCriteria, updatedAt: issue.updatedAt,
      id: named('task', issue.id), sourceId: issue.id, kind: 'task', projectId,
      parentId: milestoneId ?? named('project', projectId),
      milestoneId, cycle: cycles.has(issue.id),
      state: stale || navigation.coverage === 'unknown' || issue.archived === true || issue.deleted === true ? 'unknown' : issue.state,
      canStart: !stale && navigation.coverage !== 'unknown' && issue.canStart,
      hidden: issue.archived === true || issue.deleted === true,
      url: safeUrl(issue.url),
    };
  });
  const taskById = new Map(tasks.map(task => [task.sourceId, task]));
  const artifacts = [];
  const actions = navigation.actions.flatMap(action => {
    const task = taskById.get(action.issueId);
    if (!task) return [];
    const project = projectById.get(task.projectId);
    const metadata = Array.isArray(action.artifacts) ? action.artifacts : [];
    const seen = new Set();
    for (const entry of metadata) {
      if (!string(entry?.id) || !string(entry.title) || seen.has(entry.id)) continue;
      seen.add(entry.id);
      artifacts.push(artifactModel(entry, action, task, project, capturedAt));
    }
    if (!seen.size && string(action.packetPath)) {
      const packet = artifactModel({
        id: 'legacy-packet', kind: action.kind, title: '判断資料',
        location: { kind: safeUrl(action.packetPath) ? 'external' : 'local', value: action.packetPath },
      }, action, task, project, capturedAt);
      artifacts.push(packet);
    }
    return [{
      title: action.title, why: action.why, doneWhen: action.doneWhen, issueId: action.issueId,
      version: action.version, completedVersion: action.completedVersion, urgent: action.urgent, packetStatus: action.packetStatus,
      id: named('action', action.id), sourceId: action.id,
      actionKind: action.kind, kind: 'action', projectId: task.projectId, parentId: task.id, taskId: task.id,
      state: stale || navigation.coverage === 'unknown' ? 'unknown' : action.state,
      evidence: action.evidence.map(safeUrl).filter(Boolean),
    }];
  });
  const dependencies = tasks.flatMap(task => {
    const confirmed = [...new Set(task.dependsOn)];
    const suggested = Array.isArray(task.suggestedDependsOn) ? task.suggestedDependsOn : [];
    return [
      ...confirmed.map(id => ({ from: named('task', id), to: task.id, confidence: 'confirmed', sourceId: id })),
      ...[...new Set(suggested)].filter(id => string(id) && !confirmed.includes(id))
        .map(id => ({ from: named('task', id), to: task.id, confidence: 'inferred', sourceId: id })),
    ];
  });
  return {
    id: workspaceId ?? navigation.workspaceId ?? navigation.workspace ?? navigation.repository,
    name: navigation.workspace ?? navigation.repository,
    capturedAt, coverage: navigation.coverage, stale, gaps: navigation.gaps, message: navigation.message,
    activeActionId: navigation.activeActionId ?? null,
    validActiveActionId: navigation.candidates.find(action => action.id === navigation.activeActionId)?.id ?? null,
    recommendedActionId: navigation.now?.id ?? null,
    candidateIds: navigation.candidates.map(action => action.id),
    projects: projects.map(project => ({
      id: named('project', project.id), kind: 'project', sourceId: project.id, parentId: null,
      title: project.name, goal: project.goal, repositories: project.repositories,
      capturedAt: project.capturedAt, coverage: project.coverage, stale: stale || project.stale,
      doneCount: stale ? 0 : project.doneCount, totalCount: project.totalCount,
      candidateCount: project.candidates.length,
    })),
    milestones: [...milestones.values()], tasks, actions, artifacts, dependencies,
  };
}
