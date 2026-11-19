import { analyzeTwineM1, computeCorpusComparison } from './twine-m1-model.js';

const $ = id => document.getElementById(id);

const ROLE_COLORS = {
  exploration_return: '#d97706',
  converging: '#0f766e',
  diverging: '#7c3aed',
  same_target_state: '#2563eb',
  customization: '#6b7280',
  interface_meta: '#9ca3af',
};

const WALKTHROUGHS = {
  persistent: `:: Start [start]
You meet Maya at the locked archive door.
[[Trust Maya with the key->Hall][$trust to true]]
[[Keep the key yourself->Hall][$trust to false]]

:: Hall
You walk down the quiet corridor together.
[[Open the vault->Vault]]

:: Vault
<<if $trust>>Maya unlocks the inner drawer and shares the ledger.<<else>>You open the door alone; Maya watches from the doorway.<</if>>`,

  exploration: `:: Start [start]
You stand in the station foyer.
[[Inspect the timetable->Timetable]]
[[Check the ticket booth->Booth]]
[[Board the night train->Train]]

:: Timetable
The 11:40 express is delayed.
[[Back to foyer->Start]]

:: Booth
Nobody is behind the glass.
[[Back to foyer->Start]]

:: Train
The doors hiss shut.
[[Sit by the window->Window]]
[[Walk to the dining car->Dining]]

:: Window
City lights blur past.

:: Dining
A stranger waves from the corner booth.`,

  deadstate: `:: Start [start]
Rain taps on the café window.
[[Order black coffee->Counter][$mood to "alert"]]
[[Order chamomile tea->Counter][$mood to "calm"]]

:: Counter
You take your cup to a corner table and read the morning paper.
[[Finish chapter->End]]

:: End
The rain stops by noon.`,
};

let currentAnalysis = null;
let currentComparison = [];
let patternsDoc = null;
let worksDoc = null;
let corpusBaseline = null;
let selectedPassage = null;
let highlightedPassages = new Set();

function el(tag, text, parent, cls) {
  const n = document.createElement(tag);
  if (text !== undefined && text !== null) n.textContent = text;
  if (cls) n.className = cls;
  if (parent) parent.append(n);
  return n;
}

function renderGraph(analysis) {
  const svg = $('m1-workbench-svg');
  if (!svg) return;
  const ns = 'http://www.w3.org/2000/svg';
  svg.replaceChildren();
  const nodes = analysis.graph.nodes;
  if (!nodes.length) return;

  const byDepth = new Map();
  for (const n of nodes) {
    if (!byDepth.has(n.depth)) byDepth.set(n.depth, []);
    byDepth.get(n.depth).push(n);
  }
  const maxDepth = Math.max(...byDepth.keys(), 0);
  const maxRow = Math.max(...[...byDepth.values()].map(a => a.length), 1);
  const w = Math.max(680, (maxDepth + 1) * 160);
  const h = Math.max(260, maxRow * 74 + 40);
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);

  const pos = new Map();
  for (const [d, list] of byDepth) {
    const x = 80 + d * ((w - 160) / Math.max(1, maxDepth));
    list.forEach((n, idx) => {
      const y = (h / (list.length + 1)) * (idx + 1);
      pos.set(n.id, { x, y });
    });
  }

  for (const [u, v] of analysis.graph.edges) {
    const p1 = pos.get(u), p2 = pos.get(v);
    if (!p1 || !p2) continue;
    const line = document.createElementNS(ns, 'line');
    line.setAttribute('x1', p1.x); line.setAttribute('y1', p1.y);
    line.setAttribute('x2', p2.x); line.setAttribute('y2', p2.y);
    line.setAttribute('stroke', '#b9b0a6'); line.setAttribute('stroke-width', '1.6');
    svg.append(line);
  }

  for (const n of nodes) {
    const p = pos.get(n.id);
    const g = document.createElementNS(ns, 'g');
    g.style.cursor = 'pointer';
    const circle = document.createElementNS(ns, 'circle');
    circle.setAttribute('cx', p.x); circle.setAttribute('cy', p.y);
    circle.setAttribute('r', n.role ? '14' : '9');
    circle.setAttribute('fill', n.role ? (ROLE_COLORS[n.role] || '#4b5563') : '#e7e0d8');
    const isHi = highlightedPassages.has(n.id);
    circle.setAttribute('stroke', n.id === selectedPassage ? '#111827' : isHi ? '#b45309' : '#ffffff');
    circle.setAttribute('stroke-width', n.id === selectedPassage || isHi ? '3.5' : '1.5');
    const label = document.createElementNS(ns, 'text');
    label.setAttribute('x', p.x); label.setAttribute('y', p.y + 26);
    label.setAttribute('text-anchor', 'middle'); label.setAttribute('font-size', '11');
    label.textContent = n.id.length > 18 ? `${n.id.slice(0, 16)}…` : n.id;
    const title = document.createElementNS(ns, 'title');
    title.textContent = n.role ? `${n.id} · ${n.role} (${n.consequenceLabel})` : n.id;
    g.append(circle, label, title);
    g.addEventListener('click', () => {
      selectedPassage = n.id;
      renderGraph(analysis);
      renderInspector(analysis, n.id);
    });
    svg.append(g);
  }
}

function renderInspector(analysis, passageId) {
  const box = $('m1-workbench-inspector');
  box.replaceChildren();
  const cp = analysis.choicePoints.find(c => c.passage === passageId);
  if (!cp) {
    el('h3', passageId || 'Select a node', box);
    el('p', 'This passage is not a multi-option choice point. Click a colored choice node in the graph or a dead state above.', box);
    return;
  }
  el('h3', `${cp.passage} · ${cp.role}`, box);
  const badge = cp.coverage === 'analyzable'
    ? 'Confidence: full static coverage (analyzable)'
    : `Confidence: limited locally (${cp.coverageReasons.join(', ')})`;
  el('p', `${badge} · Consequence: ${cp.consequenceLabel}${cp.mergePassage ? ` · Merge: ${cp.mergePassage}` : ''}${cp.persistenceDistance !== null ? ` · Persistence distance: ${cp.persistenceDistance} step(s)` : ''}`, box);

  el('h4', 'Evidence trail — state assignments', box);
  if (!cp.evidenceTrail.sets.length) {
    el('p', 'No differentiating variable assignments detected across options.', box);
  } else {
    for (const ev of cp.evidenceTrail.sets) {
      const desc = ev.sets.map(s => `[${s.optionLabel} → ${s.optionTarget}] sets $${ev.variable} ${s.op} ${s.rhs} (at ${s.atPassage})`).join(' | ');
      el('p', desc, box);
    }
  }

  el('h4', 'Evidence trail — downstream reads', box);
  if (!cp.evidenceTrail.reads.length) {
    el('p', 'No downstream condition or history reads detected within K=25.', box);
  } else {
    for (const r of cp.evidenceTrail.reads) {
      if (r.kind === 'condition_after_merge') el('p', `Condition reads $${r.variable} at "${r.passage}" (${r.distance} step(s) after merge).`, box);
      else if (r.kind === 'history_after_merge') el('p', `History check references "${r.target}" at "${r.passage}" (${r.distance} step(s) after merge).`, box);
      else el('p', `Condition reads variable before merge at "${r.passage}".`, box);
    }
  }
}

function dotPlotSvg(storyVal, corpusVals) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 180 28');
  svg.setAttribute('width', '180');
  svg.setAttribute('height', '28');
  if (!corpusVals.length) return svg;
  const sorted = [...corpusVals].sort((a, b) => a - b);
  const min = Math.min(sorted[0], storyVal ?? sorted[0]);
  const max = Math.max(sorted[sorted.length - 1], storyVal ?? sorted[sorted.length - 1]);
  const span = max - min || 1;
  const xOf = v => 10 + ((v - min) / span) * 160;

  const track = document.createElementNS(ns, 'line');
  track.setAttribute('x1', '10'); track.setAttribute('x2', '170');
  track.setAttribute('y1', '14'); track.setAttribute('y2', '14');
  track.setAttribute('stroke', '#d6d3d1'); track.setAttribute('stroke-width', '2');
  svg.append(track);

  const q25 = sorted[Math.floor(sorted.length * 0.25)];
  const q75 = sorted[Math.floor(sorted.length * 0.75)];
  const iqr = document.createElementNS(ns, 'rect');
  iqr.setAttribute('x', xOf(q25)); iqr.setAttribute('y', '9');
  iqr.setAttribute('width', Math.max(2, xOf(q75) - xOf(q25))); iqr.setAttribute('height', '10');
  iqr.setAttribute('fill', '#cbd5e1'); iqr.setAttribute('rx', '2');
  svg.append(iqr);

  if (storyVal !== null && storyVal !== undefined) {
    const dot = document.createElementNS(ns, 'circle');
    dot.setAttribute('cx', xOf(storyVal)); dot.setAttribute('cy', '14');
    dot.setAttribute('r', '5'); dot.setAttribute('fill', '#0f766e');
    dot.setAttribute('stroke', '#ffffff'); dot.setAttribute('stroke-width', '1.5');
    svg.append(dot);
  }
  return svg;
}

function renderComparison(analysis) {
  const warn = $('m1-wb-compare-warn');
  const tbody = $('m1-wb-compare-body');
  if (!tbody) return;
  tbody.replaceChildren();
  const lowConf = analysis.choicePointCount > 0 && analysis.analyzableCount * 2 < analysis.choicePointCount;
  if (warn) {
    warn.hidden = !lowConf;
    if (lowConf) {
      warn.textContent = `Low static coverage: only ${analysis.analyzableCount}/${analysis.choicePointCount} choice points are fully static-analyzable (most are limited_local due to JS/dynamic targets). Treat corpus comparisons with caution.`;
    }
  }
  currentComparison = computeCorpusComparison(analysis, patternsDoc, worksDoc);
  for (const row of currentComparison) {
    const tr = el('tr', '', tbody);
    tr.style.cursor = 'pointer';
    if (row.replicationLabel === 'not_replicated' || row.replicationLabel === 'insufficient_data') {
      tr.style.opacity = '0.62';
    }
    const labelCell = el('td', '', tr);
    el('div', row.label, labelCell);
    if (row.caveat) {
      const det = el('details', '', labelCell, 'scope-caveat');
      det.addEventListener('click', ev => ev.stopPropagation());
      el('summary', 'scope', det);
      el('p', row.caveat, det);
    }
    const valTxt = row.storyValue === null || row.storyValue === undefined ? 'not enough data' : row.storyValue.toFixed(3);
    el('td', valTxt, tr);
    const distCell = el('td', '', tr);
    if (row.percentile === null) {
      el('span', `not enough data (corpus n=${row.corpusN})`, distCell);
    } else {
      const ord = Math.round(row.percentile);
      el('div', `Your story's value is at the ${ord}th percentile of the corpus (n=${row.corpusN}).`, distCell);
      distCell.append(dotPlotSvg(row.storyValue, row.corpusValues));
    }
    const badgeCell = el('td', '', tr);
    const badgeLabel = row.replicationLabel === 'descriptive_only' ? 'descriptive' : row.replicationLabel;
    el('span', badgeLabel, badgeCell, 'tag');
    tr.addEventListener('click', () => {
      highlightedPassages = new Set(row.matchingPassages);
      if (row.matchingPassages.length) selectedPassage = row.matchingPassages[0];
      renderGraph(analysis);
      renderInspector(analysis, selectedPassage);
    });
  }
}

function toMarkdownReport(a) {
  const lines = [
    `# MultiThread M1 Analysis — ${a.title}`,
    `- Format: ${a.format} | Reachable passages: ${a.reachablePassages}`,
    `- Choice points: ${a.choicePointCount} (${a.analyzableCount} fully static-analyzable)`,
    `- Post-merge persistence rate (among converging/return/same-target): ${(a.persistingAmongRejoinOrSame * 100).toFixed(1)}%`,
    '',
    '## Choice Points',
    ...a.choicePoints.map(c => `- **${c.passage}**: role=\`${c.role}\`, consequence=\`${c.consequenceLabel}\`, merge=\`${c.mergePassage || 'none'}\`, K=${c.persistenceDistance ?? 'n/a'}, confidence=\`${c.coverage}\``),
    '',
    '## Dead States (state_set_never_read)',
    ...(a.deadStates.length ? a.deadStates.map(d => `- \`$${d.variable} ${d.op} ${d.rhs}\` set at \`${d.setPassage}\` (choice \`${d.choicePassage}\`)`) : ['- None detected.']),
    '',
    '## Compare to Corpus (descriptive reference)',
    ...currentComparison.map(r => `- **${r.label}**: value=${r.storyValue === null ? 'not enough data' : r.storyValue.toFixed(3)}, percentile=${r.percentile === null ? 'n/a' : `${Math.round(r.percentile)}th`} (n=${r.corpusN}), label=\`${r.replicationLabel}\``),
  ];
  return lines.join('\n');
}

function downloadText(content, filename, mime) {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function runAnalysis(raw) {
  try {
    currentAnalysis = analyzeTwineM1(raw);
    selectedPassage = currentAnalysis.choicePoints[0]?.passage || currentAnalysis.start;
    $('m1-wb-status').textContent = `${currentAnalysis.title} (${currentAnalysis.format}) · ${currentAnalysis.reachablePassages} reachable passages · ${currentAnalysis.choicePointCount} choice point(s) (${currentAnalysis.analyzableCount} analyzable) · ${currentAnalysis.deadStates.length} dead state(s).`;

    const baselineBox = $('m1-wb-baseline');
    baselineBox.replaceChildren();
    if (corpusBaseline) {
      const n = corpusBaseline.choice_point_count || 1;
      const expPct = ((corpusBaseline.role_counts.exploration_return || 0) / n * 100).toFixed(1);
      const convPct = ((corpusBaseline.role_counts.converging || 0) / n * 100).toFixed(1);
      const storyExp = currentAnalysis.choicePointCount
        ? (currentAnalysis.choicePoints.filter(c => c.role === 'exploration_return').length / currentAnalysis.choicePointCount * 100).toFixed(1)
        : '0.0';
      const storyPers = (currentAnalysis.persistingAmongRejoinOrSame * 100).toFixed(1);
      el('p', `Comparison vs. 35-work Twine corpus (${corpusBaseline.choice_point_count} choice points): this story has ${storyExp}% exploration-return (corpus ${expPct}%, converging ${convPct}%) and ${storyPers}% post-merge persistence.`, baselineBox);
    }

    const deadBox = $('m1-wb-dead');
    deadBox.replaceChildren();
    if (!currentAnalysis.deadStates.length) {
      el('span', 'No dead states (state_set_never_read) detected.', deadBox);
    } else {
      el('strong', 'Clickable dead states: ', deadBox);
      for (const ds of currentAnalysis.deadStates) {
        const btn = el('button', `$${ds.variable} @ ${ds.setPassage}`, deadBox, 'quiet');
        btn.addEventListener('click', () => {
          selectedPassage = ds.choicePassage;
          renderGraph(currentAnalysis);
          renderInspector(currentAnalysis, ds.choicePassage);
        });
      }
    }

    $('m1-wb-export-json').disabled = false;
    $('m1-wb-export-md').disabled = false;
    highlightedPassages = new Set();
    renderGraph(currentAnalysis);
    renderInspector(currentAnalysis, selectedPassage);
    renderComparison(currentAnalysis);
  } catch (err) {
    $('m1-wb-status').textContent = `Analysis failed: ${err.message}`;
  }
}

async function loadCorpusData() {
  try {
    const [bRes, wRes, p3Res] = await Promise.all([
      fetch('/m1-choice-consequences.json'),
      fetch('/m2/works.json'),
      fetch('/m2/patterns_v3.json'),
    ]);
    if (bRes.ok) corpusBaseline = await bRes.json();
    if (wRes.ok) worksDoc = await wRes.json();
    if (p3Res.ok) patternsDoc = await p3Res.json();
    else {
      const p2Res = await fetch('/m2/patterns_v2.json');
      if (p2Res.ok) patternsDoc = await p2Res.json();
    }
    if (currentAnalysis) runAnalysis($('m1-wb-source').value);
  } catch { /* ignore offline fetch errors */ }
}
loadCorpusData();

$('m1-wb-run')?.addEventListener('click', () => runAnalysis($('m1-wb-source').value));
$('m1-wb-file')?.addEventListener('change', async ev => {
  const f = ev.target.files[0];
  if (!f) return;
  if (f.size > 2_000_000) { $('m1-wb-status').textContent = 'File exceeds 2 MB limit.'; return; }
  const txt = await f.text();
  $('m1-wb-source').value = txt;
  runAnalysis(txt);
});
for (const key of ['persistent', 'exploration', 'deadstate']) {
  $(`m1-wb-demo-${key}`)?.addEventListener('click', () => {
    $('m1-wb-source').value = WALKTHROUGHS[key];
    runAnalysis(WALKTHROUGHS[key]);
  });
}
$('m1-wb-export-json')?.addEventListener('click', () => currentAnalysis && downloadText(JSON.stringify({ ...currentAnalysis, corpusComparison: currentComparison }, null, 2), 'twine-m1-report.json', 'application/json'));
$('m1-wb-export-md')?.addEventListener('click', () => currentAnalysis && downloadText(toMarkdownReport(currentAnalysis), 'twine-m1-report.md', 'text/markdown'));

if ($('m1-wb-source')) {
  $('m1-wb-source').value = WALKTHROUGHS.persistent;
  runAnalysis(WALKTHROUGHS.persistent);
}
