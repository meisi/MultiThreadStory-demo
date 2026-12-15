import {
  PILOT_CASES,
  DEMO_SEQUENCE_IDS,
  getCaseById,
  buildComparisonPlan,
  compareBranches,
  computeSemanticControl,
} from './branch-compare-model.js';
import { analyzeTwineM1 } from './twine-m1-model.js';

const $ = id => document.getElementById(id);

let currentCase = PILOT_CASES[0];
let currentResult = null;
let lastOptions = null;

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function populateCases() {
  const sel = $('bc-case-select');
  sel.innerHTML = PILOT_CASES.map(c => `<option value="${esc(c.id)}">${esc(c.title)}</option>`).join('');
  sel.value = currentCase.id;
}

function updateDemoStepperHighlight() {
  for (const btn of document.querySelectorAll('[data-demo-step]')) {
    btn.classList.toggle('active', btn.dataset.demoStep === currentCase.id);
  }
}

function syncSelectorsFromCase(preserveHypothesis = false) {
  $('bc-case-desc').textContent = currentCase.description;
  updateDemoStepperHighlight();

  const m1 = analyzeTwineM1(currentCase.source);
  const choiceSel = $('bc-choice-select');
  choiceSel.innerHTML = m1.choicePoints
    .map(cp => `<option value="${esc(cp.passage)}">${esc(cp.passage)} (${esc(cp.role)})</option>`)
    .join('');

  const desiredChoice = (preserveHypothesis && lastOptions?.choicePassage)
    ? lastOptions.choicePassage
    : currentCase.defaultHypothesis.choicePassage;
  if ([...choiceSel.options].some(o => o.value === desiredChoice)) {
    choiceSel.value = desiredChoice;
  }

  populateOptionsForChoice(preserveHypothesis);
}

function populateOptionsForChoice(preserveHypothesis = false) {
  const plan0 = buildComparisonPlan(currentCase.source, { choicePassage: $('bc-choice-select').value });
  const m1 = analyzeTwineM1(currentCase.source);
  const cpPassage = $('bc-choice-select').value;
  const targets = [...new Set(m1.graph.edges.filter(([u]) => u === cpPassage).map(([, v]) => v))];

  const optASel = $('bc-opt-a');
  const optBSel = $('bc-opt-b');
  const html = targets.map(t => `<option value="${esc(t)}">${esc(t)}</option>`).join('');
  optASel.innerHTML = html;
  optBSel.innerHTML = html;

  const defA = (preserveHypothesis && lastOptions?.optionA) || currentCase.defaultHypothesis.optionA || targets[0];
  const defB = (preserveHypothesis && lastOptions?.optionB) || currentCase.defaultHypothesis.optionB || targets[1] || targets[0];
  if (targets.includes(defA)) optASel.value = defA;
  if (targets.includes(defB)) optBSel.value = defB;

  if (!preserveHypothesis) {
    $('bc-var-input').value = currentCase.defaultHypothesis.variable || plan0.variable || '';
    $('bc-k-input').value = String(currentCase.defaultHypothesis.maxStepsK ?? 25);
    $('bc-aspect').value = currentCase.defaultHypothesis.targetAspect || 'variable_condition_option';
  }
  refreshPreview();
}

function currentOptions() {
  return {
    choicePassage: $('bc-choice-select').value,
    optionA: $('bc-opt-a').value,
    optionB: $('bc-opt-b').value,
    variable: $('bc-var-input').value.trim().replace(/^\$/, ''),
    maxStepsK: Number($('bc-k-input').value || 25),
    targetAspect: $('bc-aspect').value,
  };
}

function refreshPreview() {
  const opts = currentOptions();
  lastOptions = opts;
  const plan = buildComparisonPlan(currentCase.source, opts);
  if (!plan.valid) {
    $('bc-hypothesis-box').textContent = plan.error;
    $('bc-preview-box').textContent = '';
    return;
  }
  $('bc-hypothesis-box').textContent = plan.hypothesisSentence;
  $('bc-preview-box').textContent = plan.previewSentence;
}

function showEvidence(passageName, highlightLine = null, highlightSnippet = null) {
  if (!currentResult) return;
  const p = currentResult.passages[passageName];
  if (!p) return;
  for (const btn of $('bc-ev-passages').querySelectorAll('button')) {
    btn.classList.toggle('bc-btn-active', btn.dataset.passage === passageName);
  }
  const targetLine = highlightLine ? Number(highlightLine) : null;
  const numbered = p.source.split('\n').map((lineText, idx) => {
    const ln = idx + 1;
    const isHit = (targetLine && ln === targetLine) || (!targetLine && highlightSnippet && lineText.includes(highlightSnippet.split('\n')[0]));
    const body = `<span class="bc-line-num">${String(ln).padStart(2, ' ')} |</span>${esc(lineText)}`;
    return isHit ? `<span class="bc-line-hi">${body}</span>` : body;
  }).join('\n');

  $('bc-ev-detail').innerHTML = `
    <div style="margin-bottom:4px;">
      <strong>段落：<code>${esc(p.name)}</code></strong>
      ${targetLine ? `<span class="bc-badge text_only" style="margin-left:6px;">定位第 ${targetLine} 行</span>` : ''}
    </div>
    <div class="muted" style="font-size:0.81rem;">原始段落与宏脚本（带行号，仅静态核查不执行）：</div>
    <pre>${numbered}</pre>
    <div class="muted" style="font-size:0.81rem;margin-top:7px;">去宏静态提取文本（未经条件分支渲染）：</div>
    <p style="margin:3px 0 0;font-size:0.85rem;background:#faf9f7;padding:7px 9px;border-radius:6px;border:1px solid #e5e1d8;">${esc(p.plainText || '(无可见文本)')}</p>
  `;
}

function renderVerdictCard(title, j) {
  const evBtns = (j.evidence || []).map(ev =>
    `<button type="button" class="bc-ev-btn" data-ev-passage="${esc(ev.passage)}" data-ev-line="${esc(ev.line || '')}" data-ev-snippet="${esc(ev.snippet || '')}">证据：${esc(ev.passage)}${ev.line ? ` L${ev.line}` : ''}</button>`
  ).join('');
  return `
    <div class="bc-verdict">
      <div style="font-size:0.83rem;font-weight:600;margin-bottom:4px;">${esc(title)}</div>
      <span class="bc-badge ${esc(j.verdict)}">${esc(j.label)}</span>
      <p style="margin:3px 0 5px;font-size:0.82rem;line-height:1.42;">${esc(j.explanation)}</p>
      <div>${evBtns}</div>
    </div>
  `;
}

function renderComparison(res) {
  currentResult = res;
  if (!res.ok) {
    $('bc-status').textContent = res.error;
    return;
  }
  $('bc-status').textContent = `已完成比较：${currentCase.shortLabel}（K ≤ ${res.plan.maxStepsK} 步）`;

  const sum = res.judgments.changes_reachable_outcome;
  const banner = $('bc-summary-banner');
  banner.className = `bc-summary-banner ${sum.verdict}`;
  banner.textContent = `综合结论：${sum.label}`;

  $('bc-verdicts').innerHTML = [
    renderVerdictCard('1 · 汇合后状态差异', res.judgments.differs_at_merge),
    renderVerdictCard(`2 · 范围 K≤${res.plan.maxStepsK} 内读取`, res.judgments.read_after_merge),
    renderVerdictCard('3a · 条件文字是否不同', res.judgments.changes_visible_text),
    renderVerdictCard('3b · 导航选项是否不同', res.judgments.changes_navigation_options),
  ].join('');

  const { choice, pathA, pathB, merge, postMerge } = res.alignment;
  const writesFmt = (ws) => ws.length
    ? ws.map(w => `<code>${esc(w.snippet)}</code> <button type="button" class="bc-ev-btn" data-ev-passage="${esc(w.passage)}" data-ev-line="${esc(w.line || '')}" data-ev-snippet="${esc(w.snippet)}">${esc(w.passage)} L${w.line}</button>`).join('<br>')
    : '<span class="muted">无写入</span>';

  const overwritesFmt = merge.overwrites.length
    ? merge.overwrites.map(w => `<div style="color:#991b1b;"><strong>覆盖重置 (${esc(w.passage)} 第 ${w.line} 行)：</strong><br><code>${esc(w.snippet)}</code> <button type="button" class="bc-ev-btn" data-ev-passage="${esc(w.passage)}" data-ev-line="${esc(w.line)}" data-ev-snippet="${esc(w.snippet)}">定位行</button></div>`).join('')
    : '<div class="muted">汇合处无覆盖重置</div>';

  const dynFmt = merge.dynamicEvidence.length
    ? merge.dynamicEvidence.map(d => `<div style="color:#92400e;"><strong>动态脚本 (L${d.line})：</strong><code>${esc(d.snippet)}</code> <button type="button" class="bc-ev-btn" data-ev-passage="${esc(d.passage)}" data-ev-line="${esc(d.line)}" data-ev-snippet="${esc(d.snippet)}">${esc(d.passage)} L${d.line}</button></div>`).join('')
    : '';

  const condFmt = postMerge.conditionEvaluations.length
    ? postMerge.conditionEvaluations.map(ce => {
        if (!ce.determinable) {
          return `<div class="bc-path-box"><strong>${esc(ce.passage)} L${ce.line}</strong> · <code>&lt;&lt;if ${esc(ce.condition)}&gt;&gt;</code><br><span class="muted">无法静态求值 (${esc(ce.reason)})</span></div>`;
        }
        const linksA = ce.branchA?.links?.map(l => `[[${l.label}->${l.target}]]`).join(', ') || '无导航链接';
        const linksB = ce.branchB?.links?.map(l => `[[${l.label}->${l.target}]]`).join(', ') || '无导航链接';
        return `
          <div class="bc-path-box">
            <strong>${esc(ce.passage)} L${ce.line}</strong>（距汇合 ${ce.distance} 步）· <code>&lt;&lt;if ${esc(ce.condition)}&gt;&gt;</code>
            <button type="button" class="bc-ev-btn" data-ev-passage="${esc(ce.passage)}" data-ev-line="${esc(ce.line)}" data-ev-snippet="${esc(ce.snippet || '')}">定位条件</button>
            <div style="margin-top:4px;"><strong>路径 A</strong> ($${esc(res.plan.variable)}=${esc(JSON.stringify(ce.valA))}) → ${esc(ce.branchA?.kind || 'none')}<br><span class="muted">导航：</span>${esc(linksA)}</div>
            <div style="margin-top:4px;"><strong>路径 B</strong> ($${esc(res.plan.variable)}=${esc(JSON.stringify(ce.valB))}) → ${esc(ce.branchB?.kind || 'none')}<br><span class="muted">导航：</span>${esc(linksB)}</div>
          </div>
        `;
      }).join('')
    : `<div class="muted">${postMerge.hitFrontierBeyondBound ? `在 K=${postMerge.maxStepsK} 步内未触及条件读取（存在边界外段落）` : `在 K=${postMerge.maxStepsK} 步内未检测到针对 $${esc(res.plan.variable)} 的条件读取`}</div>`;

  $('bc-align-stages').innerHTML = `
    <div class="bc-stage">
      <h4>1. 选择点</h4>
      <div class="bc-path-box">
        <strong>${esc(choice.passage)}</strong>
        <button type="button" class="bc-ev-btn" data-ev-passage="${esc(choice.passage)}" data-ev-line="1">原文</button>
        <div class="muted" style="margin-top:4px;">A: ${esc(choice.optionA?.label || choice.optionA?.target)}</div>
        <div class="muted">B: ${esc(choice.optionB?.label || choice.optionB?.target)}</div>
      </div>
    </div>
    <div class="bc-stage">
      <h4>2. 路径写入</h4>
      <div class="bc-path-box bc-path-a">
        <strong>路径 A (${esc(pathA.target)})</strong><br>${writesFmt(pathA.writes)}
      </div>
      <div class="bc-path-box bc-path-b">
        <strong>路径 B (${esc(pathB.target)})</strong><br>${writesFmt(pathB.writes)}
      </div>
    </div>
    <div class="bc-stage">
      <h4>3. 汇合与覆盖</h4>
      <div class="bc-path-box bc-merge-box">
        <strong>${esc(merge.passage || '（无汇合点）')}</strong>
        ${merge.passage ? `<button type="button" class="bc-ev-btn" data-ev-passage="${esc(merge.passage)}" data-ev-line="1">原文</button>` : ''}
        <div style="margin-top:4px;">${overwritesFmt}${dynFmt}</div>
        <div class="muted" style="margin-top:4px;">汇合后：A=${esc(JSON.stringify(pathA.postMergeValue.value))} / B=${esc(JSON.stringify(pathB.postMergeValue.value))}</div>
      </div>
    </div>
    <div class="bc-stage">
      <h4>4. 后续条件与结果</h4>
      ${condFmt}
    </div>
  `;

  $('bc-m1-gap-note').textContent = `对比旧 M1 标签：role=${res.m1Summary.role}, consequence=${res.m1Summary.consequenceLabel}, coverage=${res.m1Summary.coverage}。${res.m1Summary.note}`;

  $('bc-ev-passages').innerHTML = Object.keys(res.passages).map(p =>
    `<button type="button" class="bc-ev-btn" data-passage="${esc(p)}" data-ev-passage="${esc(p)}">${esc(p)}</button>`
  ).join('');

  // Auto-open the most informative evidence line (overwrite for reset, else first condition read)
  const firstEv = (merge.overwrites.length ? merge.overwrites[0] : null)
    || res.judgments.changes_reachable_outcome.evidence?.[0]
    || res.judgments.differs_at_merge.evidence?.[0]
    || { passage: choice.passage, line: 1, snippet: null };
  showEvidence(firstEv.passage, firstEv.line || null, firstEv.snippet || null);
}

function renderThreeVersionComparison() {
  const opts = DEMO_SEQUENCE_IDS.includes(currentCase.id)
    ? currentOptions()
    : getCaseById('persistent_original').defaultHypothesis;

  const rows = DEMO_SEQUENCE_IDS.map(id => {
    const c = getCaseById(id);
    const r = compareBranches(c.source, opts);
    const ov = r.alignment.merge.overwrites[0];
    const activeMark = c.id === currentCase.id ? ' style="background:#f0fdfa;"' : '';
    return `
      <tr${activeMark}>
        <td><strong>${esc(c.shortLabel)}</strong></td>
        <td><span class="bc-badge ${esc(r.judgments.differs_at_merge.verdict)}">${esc(r.judgments.differs_at_merge.label)}</span></td>
        <td><span class="bc-badge ${esc(r.judgments.read_after_merge.verdict)}">${esc(r.judgments.read_after_merge.label)}</span></td>
        <td><span class="bc-badge ${esc(r.judgments.changes_visible_text.verdict)}">${esc(r.judgments.changes_visible_text.label)}</span></td>
        <td><span class="bc-badge ${esc(r.judgments.changes_navigation_options.verdict)}">${esc(r.judgments.changes_navigation_options.label)}</span></td>
        <td>${ov ? `<code>${esc(ov.passage)} L${ov.line}: ${esc(ov.snippet)}</code>` : '无'}</td>
      </tr>
    `;
  }).join('');
  $('bc-pair-tbody').innerHTML = rows;
}

function runCurrentComparison() {
  refreshPreview();
  const res = compareBranches(currentCase.source, currentOptions());
  renderComparison(res);
  renderThreeVersionComparison();
}

async function runSemanticControl() {
  const sec = $('bc-semantic-section');
  const body = $('bc-semantic-body');
  sec.hidden = false;
  body.textContent = '正在调用本地 Embedding（text-embedding-nomic-embed-text-v1.5）计算提取文本相似度…';
  const origHyp = getCaseById('persistent_original').defaultHypothesis;
  const rOrig = compareBranches(getCaseById('persistent_original').source, origHyp);
  const rCtrl = compareBranches(getCaseById('persistent_reset_control').source, origHyp);
  const sem = await computeSemanticControl(rOrig, rCtrl);
  if (!sem.available) {
    body.innerHTML = `<p class="muted" style="margin:0;">${esc(sem.reason)}</p>`;
    return;
  }
  body.innerHTML = `
    <p style="margin:0 0 6px;"><strong>模型：</strong><code>${esc(sem.model)}</code>（本地端点，仅作辅助语义观察；<strong>未经条件分支渲染</strong>）</p>
    <ul style="margin:0 0 8px;padding-left:20px;">
      <li>路径 A vs 路径 B 专属提取文本相似度（去宏静态提取，未经条件渲染）：<strong>${sem.exclusiveTextSimilarity}</strong></li>
      <li>原版 vs 汇合重置版 <strong>共享段落提取文本相似度（去宏静态提取，未经条件渲染）</strong>：<strong>${sem.sharedPassageExtractedTextSimilarity}</strong></li>
    </ul>
    <p style="margin:0;background:#f4f7f5;padding:8px 10px;border-radius:6px;">${esc(sem.observation)}</p>
  `;
}

document.addEventListener('click', (e) => {
  const stepBtn = e.target.closest('[data-demo-step]');
  if (stepBtn) {
    const targetId = stepBtn.dataset.demoStep;
    const preserve = DEMO_SEQUENCE_IDS.includes(currentCase.id);
    currentCase = getCaseById(targetId);
    $('bc-case-select').value = currentCase.id;
    syncSelectorsFromCase(preserve);
    runCurrentComparison();
    return;
  }
  const evBtn = e.target.closest('[data-ev-passage]');
  if (evBtn) {
    showEvidence(evBtn.dataset.evPassage, evBtn.dataset.evLine || null, evBtn.dataset.evSnippet || null);
  }
});

$('bc-case-select').addEventListener('change', () => {
  currentCase = getCaseById($('bc-case-select').value);
  syncSelectorsFromCase(false);
  runCurrentComparison();
});

for (const id of ['bc-choice-select', 'bc-opt-a', 'bc-opt-b', 'bc-var-input', 'bc-k-input', 'bc-aspect']) {
  $(id).addEventListener('change', () => {
    if (id === 'bc-choice-select') populateOptionsForChoice(false);
    else refreshPreview();
  });
  $(id).addEventListener('input', refreshPreview);
}

$('bc-run-btn').addEventListener('click', runCurrentComparison);
$('bc-semantic-btn').addEventListener('click', runSemanticControl);

populateCases();
syncSelectorsFromCase(false);
runCurrentComparison();
