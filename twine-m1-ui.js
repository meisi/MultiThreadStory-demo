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
You meet Maya outside the locked archive.
[[Trust Maya with the key->TrustMaya]]
[[Keep the key yourself->KeepKey]]

:: TrustMaya
<<set $trust to true>>
Maya slips the brass key into her coat pocket and leads the way.
[[Walk to the archive hall->Hall]]

:: KeepKey
<<set $trust to false>>
You keep the brass key in your palm; Maya follows a step behind.
[[Walk to the archive hall->Hall]]

:: Hall
The corridor opens into the archive hall.
[[Read the guest log->GuestLog]]
[[Approach the inner vault->Vault]]

:: GuestLog
Only the night archivist signed in.
[[Return to the hall->Hall]]

:: Vault
<<if $trust>>Maya unlocks the inner drawer and shares the ledger.<<else>>You unlock the door alone; Maya watches from the doorway.<</if>>`,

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
let currentPassages = new Map();
let patternsDoc = null;
let worksDoc = null;
let corpusBaseline = null;
let selectedPassage = null;
let lastChoicePassage = null;
let highlightedPassages = new Set();
let focusedComparisonId = null;

function extractLocalPassages(raw) {
  // Browser-local passage text map for evidence links only (never exported or sent to any model)
  const map = new Map();
  const txt = String(raw || '');
  if (/<tw-passagedata\b/i.test(txt)) {
    const doc = new DOMParser().parseFromString(txt, 'text/html');
    const story = doc.querySelector('tw-storydata');
    const startPid = story?.getAttribute('startnode');
    for (const elNode of doc.querySelectorAll('tw-passagedata')) {
      const name = elNode.getAttribute('name') || '';
      const pid = elNode.getAttribute('pid');
      const body = elNode.textContent || '';
      if (name) map.set(name, body);
      if (startPid && pid === startPid) map.set('start', body);
    }
    return map;
  }
  const chunks = txt.split(/^::\s*/m).slice(1);
  for (const ch of chunks) {
    const nl = ch.indexOf('\n');
    const hdr = (nl === -1 ? ch : ch.slice(0, nl)).trim();
    const body = nl === -1 ? '' : ch.slice(nl + 1).trim();
    const name = hdr.replace(/\s*\[[^\]]*\]\s*$/, '').replace(/\s*\{[^}]*\}\s*$/, '').trim();
    if (!name) continue;
    map.set(name, body);
    if (/\[[^\]]*\bstart\b[^\]]*\]/i.test(hdr) || name.toLowerCase() === 'start') {
      map.set('start', body);
    }
  }
  return map;
}

function getChoiceHighlightSets(analysis, passageId) {
  const cp = analysis.choicePoints.find(c => c.passage === passageId);
  const branchNodes = new Set();
  const mergeNodes = new Set();
  const readNodes = new Set();
  const branchEdges = new Set();
  const readEdges = new Set();
  if (!cp) return { cp: null, branchNodes, mergeNodes, readNodes, branchEdges, readEdges };

  for (const ev of cp.evidenceTrail.sets) {
    for (const s of ev.sets) {
      if (s.optionTarget) branchNodes.add(s.optionTarget);
      if (s.atPassage) branchNodes.add(s.atPassage);
    }
  }
  // Also include immediate outgoing neighbors of the choice as branch starts
  for (const [u, v] of analysis.graph.edges) {
    if (u === cp.passage) {
      branchNodes.add(v);
      branchEdges.add(`${u}->${v}`);
    }
  }
  if (cp.mergePassage) {
    mergeNodes.add(cp.mergePassage);
    branchNodes.delete(cp.mergePassage);
    for (const [u, v] of analysis.graph.edges) {
      if (branchNodes.has(u) && v === cp.mergePassage) branchEdges.add(`${u}->${v}`);
    }
  }
  for (const r of cp.evidenceTrail.reads) {
    if (r.passage) {
      readNodes.add(r.passage);
      if (cp.mergePassage) {
        for (const [u, v] of analysis.graph.edges) {
          if (u === cp.mergePassage && v === r.passage) readEdges.add(`${u}->${v}`);
        }
      }
    }
  }
  return { cp, branchNodes, mergeNodes, readNodes, branchEdges, readEdges };
}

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

  const { branchNodes, mergeNodes, readNodes, branchEdges, readEdges } = getChoiceHighlightSets(analysis, selectedPassage);

  const byDepth = new Map();
  for (const n of nodes) {
    if (!byDepth.has(n.depth)) byDepth.set(n.depth, []);
    byDepth.get(n.depth).push(n);
  }
  const maxDepth = Math.max(...byDepth.keys(), 0);
  const maxRow = Math.max(...[...byDepth.values()].map(a => a.length), 1);
  const w = Math.max(680, (maxDepth + 1) * 165);
  const h = Math.max(270, maxRow * 78 + 56);
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);

  const pos = new Map();
  for (const [d, list] of byDepth) {
    const x = 82 + d * ((w - 164) / Math.max(1, maxDepth));
    list.forEach((n, idx) => {
      const y = (h / (list.length + 1)) * (idx + 1);
      pos.set(n.id, { x, y });
    });
  }

  for (const [u, v] of analysis.graph.edges) {
    const p1 = pos.get(u), p2 = pos.get(v);
    if (!p1 || !p2) continue;
    const key = `${u}->${v}`;
    const isBranch = branchEdges.has(key);
    const isRead = readEdges.has(key);
    const line = document.createElementNS(ns, 'line');
    line.setAttribute('x1', p1.x); line.setAttribute('y1', p1.y);
    line.setAttribute('x2', p2.x); line.setAttribute('y2', p2.y);
    line.setAttribute('stroke', isRead ? '#d97706' : isBranch ? '#0f766e' : '#b9b0a6');
    line.setAttribute('stroke-width', isRead || isBranch ? '3.2' : '1.6');
    if (isRead) line.setAttribute('stroke-dasharray', '6 3');
    svg.append(line);
  }

  for (const n of nodes) {
    const p = pos.get(n.id);
    const g = document.createElementNS(ns, 'g');
    g.style.cursor = 'pointer';
    const circle = document.createElementNS(ns, 'circle');
    circle.setAttribute('cx', p.x); circle.setAttribute('cy', p.y);
    circle.setAttribute('r', n.role ? '15' : '11');
    circle.setAttribute('fill', n.role ? (ROLE_COLORS[n.role] || '#4b5563') : branchNodes.has(n.id) ? '#ccfbf1' : readNodes.has(n.id) ? '#fef3c7' : '#e7e0d8');
    const isSel = n.id === selectedPassage;
    const isMerge = mergeNodes.has(n.id);
    const isRead = readNodes.has(n.id);
    const isBranch = branchNodes.has(n.id);
    const isHi = highlightedPassages.has(n.id);
    circle.setAttribute('stroke', isSel ? '#111827' : isRead ? '#d97706' : isMerge || isBranch ? '#0f766e' : isHi ? '#b45309' : '#ffffff');
    circle.setAttribute('stroke-width', isSel || isMerge || isRead || isBranch || isHi ? '3.5' : '1.5');
    const label = document.createElementNS(ns, 'text');
    label.setAttribute('x', p.x); label.setAttribute('y', p.y + 28);
    label.setAttribute('text-anchor', 'middle'); label.setAttribute('font-size', '11');
    label.setAttribute('font-weight', isSel || isMerge || isRead ? '600' : '400');
    label.textContent = n.id.length > 18 ? `${n.id.slice(0, 16)}…` : n.id;

    if (isMerge || isRead || isSel) {
      const tag = document.createElementNS(ns, 'text');
      tag.setAttribute('x', p.x); tag.setAttribute('y', p.y - 20);
      tag.setAttribute('text-anchor', 'middle'); tag.setAttribute('font-size', '9');
      tag.setAttribute('font-weight', '700');
      tag.setAttribute('fill', isRead ? '#b45309' : isMerge ? '#0f766e' : '#111827');
      tag.textContent = isSel ? 'CHOICE' : isMerge ? 'MERGE' : 'READ';
      g.append(tag);
    }

    const title = document.createElementNS(ns, 'title');
    title.textContent = n.role ? `${n.id} · ${n.role} (${n.consequenceLabel})` : n.id;
    g.append(circle, label, title);
    g.addEventListener('click', () => {
      if (n.role) lastChoicePassage = n.id;
      selectedPassage = n.id;
      renderGraph(analysis);
      renderInspector(analysis, n.id);
    });
    svg.append(g);
  }
}

function jumpToCorpusMetric(metricId) {
  focusedComparisonId = metricId;
  if (currentAnalysis) renderComparison(currentAnalysis);
  const target = document.querySelector(`tr[data-metric-id="${metricId}"]`) || $('m1-wb-compare');
  target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function primaryMetricForChoice(cp) {
  if (!cp) return 'W_persistence_rate';
  if (cp.consequenceLabel === 'state_persists_after_merge') return 'W_persistence_rate';
  if (cp.consequenceLabel === 'state_set_never_read') return 'P5_dead_state_rate';
  if (cp.role === 'converging' && cp.mergeDistance !== null && cp.mergeDistance <= 3 && ['none_detected', 'display_only'].includes(cp.consequenceLabel)) {
    return 'P4_cosmetic_branching';
  }
  if (cp.role === 'exploration_return') return 'W_exploration_rate';
  return 'W_persistence_rate';
}

function makePassageLink(passageId, analysis, parent) {
  const btn = el('button', passageId, parent, 'passage-link');
  btn.type = 'button';
  btn.addEventListener('click', () => {
    selectedPassage = passageId;
    renderGraph(analysis);
    renderInspector(analysis, passageId);
  });
  return btn;
}

function renderInspector(analysis, passageId) {
  const box = $('m1-workbench-inspector');
  box.replaceChildren();
  const cp = analysis.choicePoints.find(c => c.passage === passageId);
  if (!cp) {
    el('h3', `Passage: ${passageId || 'Select a node'}`, box);
    if (lastChoicePassage && lastChoicePassage !== passageId) {
      const backBtn = el('button', `← Back to choice "${lastChoicePassage}"`, box, 'quiet');
      backBtn.type = 'button';
      backBtn.addEventListener('click', () => {
        selectedPassage = lastChoicePassage;
        renderGraph(analysis);
        renderInspector(analysis, lastChoicePassage);
      });
    }
    const localBody = currentPassages.get(passageId);
    if (localBody) {
      el('div', 'LOCAL PASSAGE SOURCE (BROWSER ONLY)', box, 'state-caption');
      el('pre', localBody, box, 'passage-snippet');
    } else {
      el('p', 'This passage is not a multi-option choice point. Click a colored choice node in the graph to inspect its branches and evidence.', box);
    }
    return;
  }
  lastChoicePassage = cp.passage;
  el('h3', `${cp.passage} · ${cp.role}`, box);
  const badge = cp.coverage === 'analyzable'
    ? 'Full static coverage (analyzable)'
    : `Limited locally (${cp.coverageReasons.join(', ')})`;

  const metaP = el('p', `${badge} · Consequence: ${cp.consequenceLabel}`, box);
  if (cp.mergePassage) {
    metaP.append(' · Rejoins at ');
    makePassageLink(cp.mergePassage, analysis, metaP);
  }
  if (cp.persistenceDistance !== null) {
    metaP.append(` · First read: ${cp.persistenceDistance} step(s) after merge (bound: K ≤ 25).`);
  }

  el('h4', 'Evidence trail — variable writes', box);
  if (!cp.evidenceTrail.sets.length) {
    el('p', 'No differentiating variable writes detected across options.', box);
  } else {
    for (const ev of cp.evidenceTrail.sets) {
      for (const s of ev.sets) {
        const row = el('p', `[${s.optionLabel}] sets $${ev.variable} ${s.op} ${s.rhs} at `, box);
        makePassageLink(s.atPassage, analysis, row);
      }
    }
  }

  el('h4', 'Evidence trail — later conditional / history reads', box);
  if (!cp.evidenceTrail.reads.length) {
    el('p', 'No later read detected within 25 steps.', box);
  } else {
    for (const r of cp.evidenceTrail.reads) {
      if (r.kind === 'condition_after_merge') {
        const row = el('p', `Conditional read of $${r.variable} at `, box);
        makePassageLink(r.passage, analysis, row);
        row.append(` (${r.distance} step(s) after merge).`);
      } else if (r.kind === 'history_after_merge') {
        const row = el('p', `History check referencing "${r.target}" at `, box);
        makePassageLink(r.passage, analysis, row);
        row.append(` (${r.distance} step(s) after merge).`);
      } else {
        const row = el('p', 'Conditional read before merge at ', box);
        makePassageLink(r.passage, analysis, row);
        row.append('.');
      }
    }
  }

  const actions = el('div', '', box, 'import-actions');
  const targetMetric = primaryMetricForChoice(cp);
  const cmpBtn = el('button', 'Compare to corpus ↓', actions, 'secondary');
  cmpBtn.id = 'm1-wb-jump-compare';
  cmpBtn.type = 'button';
  cmpBtn.addEventListener('click', () => jumpToCorpusMetric(targetMetric));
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
    tr.dataset.metricId = row.id;
    tr.style.cursor = 'pointer';
    if (row.id === focusedComparisonId) tr.classList.add('compare-row-focused');
    if (row.replicationLabel === 'not_replicated' || row.replicationLabel === 'insufficient_data') {
      tr.style.opacity = '0.68';
    }
    const labelCell = el('td', '', tr);
    el('div', row.label, labelCell, 'compare-metric-title');
    if (row.denominator || row.bound) {
      const metaBits = [];
      if (row.denominator) metaBits.push(`Eligible: ${row.denominator}`);
      if (row.bound) metaBits.push(`Bound: ${row.bound}`);
      el('div', metaBits.join(' · '), labelCell, 'compare-meta');
    }
    if (row.caveat) {
      const det = el('details', '', labelCell, 'scope-caveat');
      det.addEventListener('click', ev => ev.stopPropagation());
      el('summary', 'scope', det);
      el('p', row.caveat, det);
    }
    const valTxt = row.storyValue === null || row.storyValue === undefined ? 'not enough data' : row.storyValue.toFixed(3);
    el('td', valTxt, tr);
    const distCell = el('td', '', tr);
    const eligTxt = `eligible n=${row.corpusN}/${row.corpusTotal} (${row.corpusExcluded} excluded)`;
    if (row.percentile === null) {
      el('span', `not enough data (${eligTxt})`, distCell);
    } else {
      const ord = Math.round(row.percentile);
      el('div', `${ord}th percentile of corpus · ${eligTxt}`, distCell);
      distCell.append(dotPlotSvg(row.storyValue, row.corpusValues));
    }
    const badgeCell = el('td', '', tr);
    const badgeLabel = row.replicationLabel === 'descriptive_only' ? 'descriptive' : row.replicationLabel;
    el('span', badgeLabel, badgeCell, 'tag');
    tr.addEventListener('click', () => {
      focusedComparisonId = row.id;
      highlightedPassages = new Set(row.matchingPassages);
      if (row.matchingPassages.length) selectedPassage = row.matchingPassages[0];
      renderGraph(analysis);
      renderInspector(analysis, selectedPassage);
      renderComparison(analysis);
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

function chooseDefaultPassage(analysis) {
  const persistingConv = analysis.choicePoints.find(
    c => c.role === 'converging' && c.consequenceLabel === 'state_persists_after_merge'
  );
  if (persistingConv) return persistingConv.passage;
  const persistingAny = analysis.choicePoints.find(c => c.consequenceLabel === 'state_persists_after_merge');
  if (persistingAny) return persistingAny.passage;
  const startCp = analysis.choicePoints.find(c => c.passage === analysis.start);
  if (startCp) return startCp.passage;
  return analysis.choicePoints[0]?.passage || analysis.start;
}

function runAnalysis(raw) {
  try {
    currentPassages = extractLocalPassages(raw);
    currentAnalysis = analyzeTwineM1(raw);
    selectedPassage = chooseDefaultPassage(currentAnalysis);
    lastChoicePassage = selectedPassage;
    focusedComparisonId = null;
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
  const params = new URLSearchParams(window.location.search);
  const key = params.get('walkthrough');
  const initialKey = key && WALKTHROUGHS[key] ? key : 'persistent';
  $('m1-wb-source').value = WALKTHROUGHS[initialKey];
  runAnalysis(WALKTHROUGHS[initialKey]);
}
