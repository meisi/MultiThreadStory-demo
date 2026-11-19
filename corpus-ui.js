import { inspectCorpusStory } from './corpus-model.js';
const $ = id => document.getElementById(id);
let corpus, story, report;
function el(tag, text, parent, className) {
  const node = document.createElement(tag); node.textContent = text; if (className) node.className = className; parent.append(node); return node;
}
function link(text, href, parent) { const a = el('a', text, parent); a.href = href; a.target = '_blank'; a.rel = 'noopener'; return a; }
function showPassage(id, parent, open = false) {
  const p = story.passages.find(p => p.id === id);
  if (!p) return;
  const details = el('details', '', parent); details.open = open;
  el('summary', `${id} · ${p.lines.length} source lines`, details);
  for (const line of p.lines) {
    const row = el('p', '', details);
    el('small', `dialogue.csv row id ${line.row} · ${line.speaker}`, row);
    el('span', line.text, row);
  }
}
function regionView() {
  const box = $('corpus-region'); box.replaceChildren();
  const region = report.regions[Number($('corpus-region-select').value)];
  if (!region) { el('p', 'No branch-and-rejoin candidate found in the extracted graph. This does not establish that the original story has none.', box); return; }
  el('h3', `${region.branch} → ${region.merge}`, box);
  el('p', region.kind === 'Possible reconvergence' ? 'These are two shortest graph witnesses, not proof that every route rejoins here. Conditions, call/return behaviour, and missing fall-through links are not simulated.' : 'Different option texts point to the same passage. This alone does not establish that their meanings or state effects are identical.', box, 'corpus-caveat');
  const ul = el('ul', '', box);
  for (const option of region.options) el('li', `“${option.choice}” → ${option.target} (choices.csv line ${option.sourceRow})`, ul);
  for (const route of region.routes) {
    const card = el('article', '', box, 'corpus-route'); el('h4', route.join(' → '), card);
    for (const id of route) showPassage(id, card, id !== region.branch && id !== region.merge);
    const routeEdges = story.edges.filter(e => route.some((id, i) => id === e.from && route[i + 1] === e.to));
    for (const edge of routeEdges) el('small', `${edge.from} → ${edge.to}: ${edge.type}${edge.condition ? ` [${edge.condition}]` : ''} · edges.csv line ${edge.sourceRow}`, card);
  }
}
function readPassage() {
  const box = $('corpus-reader'); box.replaceChildren();
  const id = $('corpus-passage').value;
  const p = story.passages.find(p => p.id === id); if (!p) return;
  el('h3', id, box);
  for (const line of p.lines) {
    const row = el('p', '', box); el('small', `${line.speaker} · source row id ${line.row}`, row); el('span', line.text, row);
  }
  if (!p.lines.length) el('p', 'No text was extracted for this passage.', box);
  el('h4', 'Extracted outgoing connections', box);
  for (const edge of story.edges.filter(e => e.from === id)) {
    const row = el('p', '', box);
    const button = el('button', edge.to, row); button.disabled = !story.passages.some(p => p.id === edge.to);
    button.addEventListener('click', () => { $('corpus-passage').value = edge.to; readPassage(); });
    el('small', ` ${edge.type}${edge.condition ? ` · ${edge.condition}` : ''}`, row);
  }
  if (!p.links.length) el('p', 'Observed graph sink. This is not a verified ending.', box);
}
function chooseStory() {
  story = corpus.stories.find(s => s.id === $('corpus-story').value);
  report = inspectCorpusStory(story);
  const meta = $('corpus-meta'); meta.replaceChildren();
  el('h3', story.title, meta);
  el('p', `${report.band} extract · ${report.words.toLocaleString()} extracted body words · ${report.nodes} reachable passages · ${report.menus} passages with multiple choice rows · ${report.mergeNodes} nodes with multiple incoming sources`, meta);
  el('p', story.note, meta, 'corpus-caveat');
  const stats = report.pathStats;
  el('p', stats ? `Observed acyclic paths to graph sinks: ${stats.count}. Body words per path: min ${stats.min}, median ${stats.median}, max ${stats.max}. These are static graph paths, not validated playthroughs.` : 'No acyclic path to an observed sink was found.', meta);
  if (report.truncated || report.cycles.length) el('p', `Path lengths are partial: ${report.truncated ? '5,000-visit cap reached. ' : ''}${report.cycles.length ? 'Cyclic routes were skipped.' : ''}`, meta, 'corpus-caveat');
  el('p', `Language: ${story.language}. ${story.omittedNodes} source nodes outside the start-reachable graph omitted. Missing destinations: ${story.missingTargets.join(', ') || 'none detected'}. ${report.choiceWords} words in choice labels are counted separately.`, meta);
  link('View source files and revision', story.source, meta);
  el('p', story.attribution, meta, 'corpus-attribution');
  const select = $('corpus-region-select'); select.replaceChildren();
  for (const [index, region] of report.regions.entries()) { const option = el('option', `${region.branch} → ${region.merge} · ${region.kind}`, select); option.value = index; }
  select.disabled = !report.regions.length;
  const firstRejoin = report.regions.findIndex(r => r.kind === 'Possible reconvergence');
  if (firstRejoin >= 0) select.value = String(firstRejoin);
  regionView();
  const passages = $('corpus-passage'); passages.replaceChildren();
  for (const p of story.passages) { const option = el('option', p.id, passages); option.value = p.id; }
  passages.value = story.start; readPassage();
}
function renderTable() {
  const body = $('corpus-table-body'); body.replaceChildren();
  const band = $('corpus-band').value;
  const rows = corpus.stories.map(story => ({ story, report: inspectCorpusStory(story) })).filter(row => band === 'All' || row.report.band === band).sort((a,b) => a.report.words - b.report.words);
  for (const { story, report } of rows) {
    const tr = el('tr', '', body); const name = el('td', '', tr); const button = el('button', story.title, name);
    button.addEventListener('click', () => { $('corpus-story').value = story.id; chooseStory(); });
    for (const value of [report.band, report.words, report.nodes, report.menus, report.regions.length]) el('td', String(value), tr);
  }
  $('corpus-empty').hidden = rows.length > 0;
}
$('corpus-story').addEventListener('change', chooseStory);
$('corpus-region-select').addEventListener('change', regionView);
$('corpus-passage').addEventListener('change', readPassage);
$('corpus-band').addEventListener('change', renderTable);
$('corpus-download').addEventListener('click', () => {
  const rows = corpus.stories.map(s => ({ id:s.id, title:s.title, source:s.source, revision:s.revision, note:s.note, ...inspectCorpusStory(s) }));
  const blob = new Blob([JSON.stringify({ caveat:'Exploratory short-extract pilot; provisional length bands; topology is not execution semantics.', rows }, null, 2)], {type:'application/json'});
  const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href=url; a.download='short-story-pilot-analysis.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url),1000);
});
try {
  const response = await fetch('/corpus/stories.json'); if (!response.ok) throw new Error('Corpus file unavailable'); corpus = await response.json();
  for (const s of corpus.stories) { const option = el('option', s.title, $('corpus-story')); option.value=s.id; }
  $('corpus-story').disabled = false; $('corpus-band').disabled = false; $('corpus-download').disabled = false;
  $('corpus-status').textContent = `${corpus.stories.length} real story extracts loaded · BRANCHES revision ${corpus.revision.slice(0,7)} · exploratory local research pilot`;
  $('corpus-story').value = 'Chairime';
  chooseStory(); renderTable();
} catch (error) { $('corpus-status').textContent = `Unable to load pilot: ${error.message}`; }
