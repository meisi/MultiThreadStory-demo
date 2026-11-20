import { checkSpecWarnings, runQuery, validateSpec } from './m2-query.js';
import { createLmStudioProvider, renderExplanation, translateInstruction } from './m2-nl.js';

const $ = id => document.getElementById(id);

let cpsCache = null;
let worksCache = null;
let lastResult = null;

function el(tag, text, parent) {
  const n = document.createElement(tag);
  if (text !== undefined && text !== null) n.textContent = text;
  if (parent) parent.append(n);
  return n;
}

function parseScalar(raw) {
  const v = String(raw ?? '').trim();
  if (v === 'true') return true;
  if (v === 'false') return false;
  if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
  return v;
}

function formatPlainSpec(spec) {
  const unitLabel = spec.unit === 'work' ? 'works (story-level)' : 'choice points';
  const filters = spec.filter || [];
  const filterTxt = filters.length
    ? filters.map(f => `${f.field} ${f.op} ${JSON.stringify(f.value)}`).join(' AND ')
    : 'none (all rows)';
  const gbTxt = spec.group_by ? spec.group_by : 'none (overall)';
  const m = spec.metric || {};
  let metricTxt = m.name || '';
  if (m.name === 'count') metricTxt = 'count of matched rows';
  else if (m.name === 'rate' && m.value !== undefined && m.value !== null) metricTxt = `share where ${m.field} == ${JSON.stringify(m.value)}`;
  else if (m.name === 'rate') metricTxt = `share where ${m.field} is true`;
  else if (m.field) metricTxt = `${m.name} of ${m.field}`;
  return `Interpreted query — Unit: ${unitLabel} | Filters: ${filterTxt} | Group by: ${gbTxt} | Metric: ${metricTxt}`;
}

function showSpecWarnings(spec) {
  const warnEl = $('m2-q-warning');
  if (!warnEl) return;
  const warnings = checkSpecWarnings(spec);
  warnEl.hidden = !warnings.length;
  warnEl.textContent = warnings.join(' ');
}

function buildSpecFromForm() {
  const unit = $('m2-q-unit').value;
  const f1Field = $('m2-q-f1-field').value;
  const f1Op = $('m2-q-f1-op').value;
  const f1ValRaw = $('m2-q-f1-val').value.trim();
  const filter = [];
  if (f1Field && f1ValRaw) {
    const val = f1Op === 'in'
      ? f1ValRaw.split(',').map(s => parseScalar(s)).filter(x => x !== '')
      : parseScalar(f1ValRaw);
    filter.push({ field: f1Field, op: f1Op, value: val });
  }
  const gb = $('m2-q-groupby').value || null;
  const mName = $('m2-q-metric').value;
  const mField = $('m2-q-mfield').value || null;
  const mValRaw = $('m2-q-mval')?.value.trim() || '';
  let metric;
  if (mName === 'count') {
    metric = { name: 'count' };
  } else if (mName === 'rate' && mValRaw) {
    metric = { name: 'rate', field: mField, value: parseScalar(mValRaw) };
  } else {
    metric = { name: mName, field: mField };
  }
  return {
    unit,
    filter,
    group_by: gb,
    metric,
  };
}

function setSelectIfPresent(id, val) {
  const sel = $(id);
  if (!sel) return;
  const target = val === null || val === undefined ? '' : String(val);
  if ([...sel.options].some(o => o.value === target)) sel.value = target;
}

function populateFormFromSpec(spec) {
  setSelectIfPresent('m2-q-unit', spec.unit || 'choice_point');
  const f0 = (spec.filter || [])[0];
  if (f0) {
    setSelectIfPresent('m2-q-f1-field', f0.field);
    setSelectIfPresent('m2-q-f1-op', f0.op);
    if ($('m2-q-f1-val')) {
      $('m2-q-f1-val').value = Array.isArray(f0.value) ? f0.value.join(', ') : String(f0.value);
    }
  } else {
    setSelectIfPresent('m2-q-f1-field', '');
    if ($('m2-q-f1-val')) $('m2-q-f1-val').value = '';
  }
  setSelectIfPresent('m2-q-groupby', spec.group_by ?? '');
  setSelectIfPresent('m2-q-metric', spec.metric?.name || 'count');
  if (spec.metric?.field) setSelectIfPresent('m2-q-mfield', spec.metric.field);
  if ($('m2-q-mval')) {
    $('m2-q-mval').value = spec.metric?.value !== undefined && spec.metric?.value !== null ? String(spec.metric.value) : '';
  }
}

function syncFormToSpec() {
  const spec = buildSpecFromForm();
  $('m2-q-spec').value = JSON.stringify(spec, null, 2);
  showSpecWarnings(spec);
}

async function ensureData() {
  if (cpsCache && worksCache) return;
  const [cpRes, wRes] = await Promise.all([
    fetch('/m2/choice_points.jsonl'),
    fetch('/m2/works.json'),
  ]);
  if (!cpRes.ok || !wRes.ok) throw new Error('M2 data files not available.');
  const cpText = await cpRes.text();
  cpsCache = cpText.split('\n').filter(Boolean).map(l => JSON.parse(l));
  worksCache = (await wRes.json()).works;
}

async function executeSpec() {
  const status = $('m2-q-status');
  const tbody = $('m2-q-tbody');
  try {
    await ensureData();
    const raw = JSON.parse($('m2-q-spec').value);
    const clean = validateSpec(raw);
    showSpecWarnings(clean);
    lastResult = runQuery(clean, cpsCache, worksCache);
    status.textContent = `Matched ${lastResult.total_matched_rows} row(s) across ${lastResult.groups.length} group(s).`;
    if ($('m2-q-summary')) $('m2-q-summary').textContent = renderExplanation(lastResult);
    tbody.replaceChildren();
    for (const g of lastResult.groups) {
      const tr = el('tr', '', tbody);
      el('td', g.group, tr);
      el('td', String(g.n_works), tr);
      el('td', String(g.n_rows), tr);
      el('td', g.estimate === null ? 'n/a' : g.estimate.toFixed(4), tr);
      el('td', g.ci95[0] === null ? 'n/a' : `[${g.ci95[0].toFixed(4)}, ${g.ci95[1].toFixed(4)}]`, tr);
      el('td', g.replication_label, tr);
    }
    $('m2-q-export').disabled = false;
  } catch (err) {
    status.textContent = `Query error: ${err.message}`;
    if ($('m2-q-summary')) $('m2-q-summary').textContent = '';
    tbody.replaceChildren();
    $('m2-q-export').disabled = true;
  }
}

$('m2-nl-translate')?.addEventListener('click', async () => {
  const st = $('m2-nl-status');
  const interp = $('m2-nl-interpreted');
  const useLlm = $('m2-nl-use-llm')?.checked;
  if (!useLlm) {
    if (interp) interp.hidden = true;
    if (st) st.textContent = 'Local Qwen NL translation is off. Use the dropdown builder below, or check "Enable local Qwen NL translation" to connect to a local endpoint.';
    return;
  }
  const endpoint = $('m2-nl-url')?.value.trim() || 'http://localhost:1234/v1/chat/completions';
  const model = $('m2-nl-model')?.value.trim() || 'qwen/qwen3.6-35b-a3b';
  const provider = createLmStudioProvider({ endpoint, model });
  if (st) st.textContent = `Querying local endpoint (${model})…`;
  if (interp) interp.hidden = true;
  const res = await translateInstruction($('m2-nl-input')?.value || '', provider);
  if (res.status !== 'ok') {
    const isUnreachable = /fetch|ECONNREFUSED|network|Failed to fetch|HTTP 404|HTTP 50/i.test(res.reason || '');
    if (st) {
      st.textContent = isUnreachable
        ? `Local endpoint unavailable at ${endpoint}. Use the dropdown builder below instead.`
        : `Refused: ${res.reason}`;
    }
    return;
  }
  const displaySpec = {
    unit: res.spec.unit,
    filter: res.spec.filter,
    group_by: res.spec.group_by,
    metric: res.spec.metric,
  };
  populateFormFromSpec(displaySpec);
  $('m2-q-spec').value = JSON.stringify(displaySpec, null, 2);
  showSpecWarnings(displaySpec);
  if (interp) {
    interp.hidden = false;
    interp.textContent = formatPlainSpec(displaySpec);
  }
  const extraFilterNote = (displaySpec.filter || []).length > 1
    ? ` (${displaySpec.filter.length} filters populated in JSON spec below)`
    : '';
  if (st) st.textContent = `Spec populated from ${model}${extraFilterNote} — review or edit below, then click "Run query" to execute.`;
});

for (const id of ['m2-q-unit', 'm2-q-f1-field', 'm2-q-f1-op', 'm2-q-f1-val', 'm2-q-groupby', 'm2-q-metric', 'm2-q-mfield', 'm2-q-mval']) {
  $(id)?.addEventListener('change', syncFormToSpec);
}
$('m2-q-spec')?.addEventListener('input', () => {
  try { showSpecWarnings(JSON.parse($('m2-q-spec').value)); } catch { /* ignore while typing */ }
});
$('m2-q-run')?.addEventListener('click', executeSpec);
$('m2-q-export')?.addEventListener('click', () => {
  if (!lastResult) return;
  const url = URL.createObjectURL(new Blob([JSON.stringify(lastResult, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url; a.download = 'm2-query-result.json'; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

if ($('m2-q-spec')) {
  syncFormToSpec();
  executeSpec();
}
