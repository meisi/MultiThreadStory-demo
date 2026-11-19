import { importStory, analyzeMerge, exampleStory } from './import-model.js';
const $ = id => document.getElementById(id);
let story = null;
function element(tag, text, parent) {
  const el = document.createElement(tag); el.textContent = text; parent.append(el); return el;
}
function inspect() {
  if (!story) return;
  const target = $('import-target').value;
  const passage = story.passages.find(p => p.id === target);
  const report = analyzeMerge(story, target);
  const box = $('import-report'); box.replaceChildren();
  element('p', 'All links are explored unconditionally. Only this passage’s requirements are checked; requirements elsewhere do not filter routes.', box);
  element('h3', passage.id, box);
  element('p', passage.text, box);
  element('p', `${report.arrivals.length} incoming route(s). ${Object.keys(passage.requires).length} declared requirement(s).`, box);
  if (report.truncated || report.cycles.length) element('p', 'Partial analysis: cycles are not expanded and exploration stops after 500 visits. Unexamined routes may differ.', box).className = 'import-warning';
  if (!report.arrivals.length) element('p', 'No route to this passage was found within the exploration limits.', box);
  for (const arrival of report.arrivals) {
    const card = element('article', '', box); card.className = 'import-route';
    element('h4', arrival.route.join(' → '), card);
    if (!arrival.checks.length) element('p', 'No requirements declared. Prose consistency has not been checked.', card);
    for (const check of arrival.checks) {
      element('strong', `${check.status.toUpperCase()} · ${check.fact}: requires ${JSON.stringify(check.expected)}`, card);
      if (check.source) {
        const evidence = story.passages.find(p => p.id === check.source);
        element('p', `Incoming value: ${JSON.stringify(check.actual)}. Last declared at ${check.source}: “${evidence.text}”`, card);
      } else element('p', 'No incoming declaration establishes this fact. Author review required.', card);
    }
    const details = element('details', '', card); element('summary', 'Incoming fact declarations', details);
    element('pre', JSON.stringify(arrival.state, null, 2), details);
  }
  $('import-export').disabled = false;
}
function load(source) {
  try {
    const imported = importStory(source);
    story = imported;
    const select = $('import-target'); select.replaceChildren();
    const incoming = new Map(story.passages.map(p => [p.id, 0]));
    for (const p of story.passages) for (const id of p.links) incoming.set(id, incoming.get(id) + 1);
    for (const p of story.passages) { const option = element('option', `${p.id}${incoming.get(p.id) > 1 ? ' · merge' : ''}`, select); option.value = p.id; }
    select.value = story.passages.find(p => incoming.get(p.id) > 1)?.id || story.start;
    select.disabled = false;
    $('import-status').textContent = `${story.title} · ${story.passages.length} passages loaded. Facts and requirements are author declarations.`;
    inspect();
  } catch (error) { $('import-status').textContent = `Import failed: ${error.message} Previous imported story retained.`; }
}
function download(value, filename) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a'); a.href = url; a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
$('import-load').addEventListener('click', () => load($('import-source').value));
$('import-example').addEventListener('click', () => { $('import-source').value = JSON.stringify(exampleStory, null, 2); load($('import-source').value); });
$('import-file').addEventListener('change', async event => {
  const file = event.target.files[0]; if (!file) return;
  if (file.size > 1_000_000) { $('import-status').textContent = 'Import failed: file exceeds 1 MB.'; return; }
  try { const source = await file.text(); $('import-source').value = source; load(source); }
  catch { $('import-status').textContent = 'Unable to read this file.'; }
});
$('import-target').addEventListener('change', inspect);
$('import-export').addEventListener('click', () => { if (story) download(story, 'story.json'); });
$('import-template').addEventListener('click', () => download(exampleStory, 'story-example.json'));
