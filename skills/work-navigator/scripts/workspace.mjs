import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';
import {calculate} from './navigate.mjs';
import {buildSpatialModel} from './spatial-model.mjs';
import {buildLayout} from './layout.mjs';
import {renderSpatial} from './render.mjs';
import {atomicWrite, completionTransition, importView, readJson, readLayout, withOutputLock} from './workspace-io.mjs';
const fail=m=>{throw Error(m)};
const str=x=>typeof x==='string'&&x.trim().length>0;
const fresh=(v,now)=>typeof v==='string'&&Number.isFinite(Date.parse(v))&&now-Date.parse(v)<=900000&&now-Date.parse(v)>=-60000;
export function calculateWorkspace(s,now=Date.now()){
 if (s.schemaVersion === 1) {
  const issues = s.issues?.map(issue => s.coverage === 'unknown' || issue.archived === true || issue.deleted === true
    ? { ...issue, state: 'unknown' } : issue);
  return { ...calculate({ ...s, issues }, now), actions: s.actions, activeActionId: s.activeActionId ?? null };
 }
 if(s.schemaVersion!==2||!str(s.workspace)||!Array.isArray(s.projects)||!s.projects.length||!Array.isArray(s.gaps)||!s.gaps.every(str)||!['complete','partial','unknown'].includes(s.coverage)||!str(s.capturedAt)||!Number.isFinite(Date.parse(s.capturedAt)))fail('Invalid workspace header');
 const projectIds=new Set(),issueIds=new Set(),actionIds=new Set(),issues=[],actions=[],gaps=[...s.gaps],projects=[];
 for(const p of s.projects){
  if(!str(p.id)||projectIds.has(p.id)||!str(p.name)||!Array.isArray(p.repositories)||!p.repositories.length||!p.repositories.every(r=>str(r)&&/^[^/]+\/[^/]+$/.test(r))||!(p.goal===null||str(p.goal))||!Number.isInteger(p.priority)||p.priority<0||p.priority>3||!['complete','partial','unknown'].includes(p.coverage)||!Array.isArray(p.gaps)||!p.gaps.every(str)||!Array.isArray(p.issues)||!Array.isArray(p.actions))fail('Invalid project: '+p.id);
  projectIds.add(p.id);const stale=!fresh(p.capturedAt,now), unconfirmed=stale||p.coverage==='unknown'||s.coverage==='unknown';if(stale)gaps.push(p.name+'：取得情報が古い／未確認');if(p.coverage!=='complete')gaps.push(p.name+'：取得範囲 '+p.coverage);gaps.push(...p.gaps.map(g=>p.name+'：'+g));
  const own=new Set();for(const i of p.issues){if(!str(i.id)||issueIds.has(i.id)||!p.repositories.some(r=>i.id.startsWith(r+'#')))fail('Duplicate or out-of-scope issue: '+i.id);issueIds.add(i.id);own.add(i.id);issues.push({...i,projectId:p.id,state:unconfirmed||i.archived===true||i.deleted===true?'unknown':i.state});}
  for(const a of p.actions){if(!str(a.id)||actionIds.has(a.id)||!own.has(a.issueId))fail('Duplicate or out-of-scope action: '+a.id);actionIds.add(a.id);actions.push({...a,projectId:p.id,projectPriority:p.priority,state:unconfirmed?'unknown':a.state,packetStatus:stale&&a.packetStatus==='ready'?'stale':a.packetStatus});}
  projects.push({id:p.id,name:p.name,goal:p.goal,repositories:p.repositories,priority:p.priority,coverage:p.coverage,capturedAt:p.capturedAt,stale,gaps:p.gaps});
 }
 const n=calculate({schemaVersion:1,repository:s.workspace,goal:null,capturedAt:s.capturedAt,coverage:s.coverage,gaps,activeActionId:s.activeActionId,issues,actions},now);
 return {...n,schemaVersion:2,workspace:s.workspace,...(str(s.workspaceId)?{workspaceId:s.workspaceId}:{}),activeActionId:s.activeActionId??null,projects:projects.map(p=>{const is=n.issues.filter(i=>i.projectId===p.id),cs=n.candidates.filter(a=>a.projectId===p.id);return {...p,issues:is,actions:actions.filter(a=>a.projectId===p.id),candidates:cs,doneCount:is.filter(i=>i.state==='done').length,totalCount:is.filter(i=>i.state!=='canceled').length,running:is.filter(i=>['running','verifying'].includes(i.state)).length};}),actions};
}

export function renderWorkspace(navigation, options = {}) {
  const model = buildSpatialModel(navigation);
  return renderSpatial(model, buildLayout(model), options);
}

function command(args) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      site: { type: 'boolean' },
      view: { type: 'string', default: 'focus' },
      'import-view': { type: 'string' },
      'preview-reorganize': { type: 'string' },
      completed: { type: 'string' },
    },
  });
  if (positionals.length !== 2) {
    fail('Usage: node workspace.mjs snapshot.json output-directory [--site] [--view focus|workspace|resume|project:ID] [--import-view FILE] [--completed ID] [--preview-reorganize ID]');
  }
  const [input, out] = positionals;
  if (values.site && (values['import-view'] || values['preview-reorganize'] || values.completed || values.view === 'resume')) {
    fail('Sites export does not accept personal view or completion state');
  }
  if (values['preview-reorganize'] && values.completed) fail('A layout proposal cannot record completion');
  const output = path.resolve(out);
  const navigation = calculateWorkspace(readJson(input));
  const model = buildSpatialModel(navigation);
  const view = values.view;
  if (!['focus', 'workspace', 'resume'].includes(view) && !model.projects.some(project => project.id === view)) {
    fail('Unknown initial view: ' + view);
  }

  if (values.site) {
    const html = renderSpatial(model, buildLayout(model), { showLocalPaths: false, view });
    try {
      fs.mkdirSync(output);
    } catch (error) {
      if (error.code === 'EEXIST') fail('Sites export requires a new output directory: ' + output);
      throw error;
    }
    const dist = path.join(output, 'dist');
    fs.mkdirSync(dist);
    atomicWrite(path.join(dist, 'index.html'), html);
    console.log(JSON.stringify({ output: dist, stale: navigation.stale }));
    return;
  }

  if (values['preview-reorganize']) return generateLocal(navigation, model, output, values, view);
  return withOutputLock(output, () => generateLocal(navigation, model, output, values, view));
}

function generateLocal(navigation, model, output, values, view) {
  const warnings = [];
  const saved = readLayout(output, model.id, warnings);
  let layout = saved.value ?? buildLayout(model);
  let imported;
  if (values['import-view']) {
    imported = importView(values['import-view'], structuredClone(layout));
    layout = imported.layout;
  }
  if (values['preview-reorganize']) {
    const proposal = buildLayout(model, layout, { reorganize: 'project:' + values['preview-reorganize'] });
    for (const warning of warnings) console.error(warning);
    console.log(JSON.stringify({ version: 1, workspaceId: model.id, layout: proposal }, null, 2));
    return;
  }
  layout = buildLayout(model, layout);
  let previous;
  const navigationFile = path.join(output, 'navigation.json');
  try {
    previous = readJson(navigationFile);
  } catch (error) {
    if (error.code !== 'ENOENT') warnings.push('前回の navigation.json を読み込めません');
  }
  const transition = values.completed ? completionTransition(previous, model, values.completed) : undefined;
  if (transition && view !== 'focus' && view !== 'resume') fail('Completion requires focus or resume view');
  const stateFile = path.join(output, 'navigation-state.json');
  let preferences;
  try {
    const savedState = readJson(stateFile);
    if (savedState.workspaceId === model.id) preferences = savedState;
  } catch (error) {
    if (error.code !== 'ENOENT') warnings.push('前回の navigation-state.json を読み込めません');
  }
  const camera = imported?.camera ?? preferences?.camera;
  const autoNext = imported?.autoNext ?? preferences?.autoNext;
  const body = renderSpatial(model, layout, { outputDirectory: output, view, transition, camera, autoNext, importedView: Boolean(imported), warnings });
  if (saved.canWrite || imported) {
    if (saved.primaryValid) atomicWrite(path.join(output, 'layout.previous.json'), JSON.stringify(saved.value, null, 2));
    atomicWrite(path.join(output, 'layout.json'), JSON.stringify(layout, null, 2));
  }
  if (imported && (camera || autoNext !== undefined)) {
    atomicWrite(stateFile, JSON.stringify({ workspaceId: model.id, camera, autoNext }, null, 2));
  }
  atomicWrite(path.join(output, 'navigator.html'), body);
  atomicWrite(navigationFile, JSON.stringify(navigation, null, 2));
  for (const warning of warnings) console.error(warning);
  console.log(JSON.stringify({ now: navigation.now?.id ?? null, output, stale: navigation.stale }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    command(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
