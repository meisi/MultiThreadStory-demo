import { runQuery, validateSpec } from './m2-query.js';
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

function buildSpecFromForm() {
  const unit = $('m2-q-unit').value;
  const f1Field = $('m2-q-f1-field').value;
  const f1Op = $('m2-q-f1-op').value;
  const f1ValRaw = $('m2-q-f1-val').value.trim();
  const filter = [];
  if (f1Field && f1ValRaw) {
    let val = f1ValRaw;
    if (val === 'true') val = true;
    else if (val === 'false') val = false;
    else if (/^-?\d+(\.\d+)?$/.test(val)) val = Number(val);
    filter.push({ field: f1Field, op: f1Op, value: val });
  }
  const gb = $('m2-q-groupby').value || null;
  const mName = $('m2-q-metric').value;
  const mField = $('m2-q-mfield').value || null;
  const metric = mName === 'count' ? { name: 'count' } : { name: mName, field: mField };
  return {
    unit,
    filter,
    group_by: gb,
    metric,
    split: 'author_group_cv',
  };
}

function syncFormToSpec() {
  const spec = buildSpecFromForm();
  $('m2-q-spec').value = JSON.stringify(spec, null, 2);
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
    validateSpec(raw);
    lastResult = runQuery(raw, cpsCache, worksCache);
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
  const useLlm = $('m2-nl-use-llm')?.checked;
  const provider = useLlm
    ? createLmStudioProvider({
        endpoint: $('m2-nl-url')?.value.trim() || 'http://localhost:1234/v1/chat/completions',
        model: $('m2-nl-model')?.value.trim() || 'qwen/qwen3.6-35b-a3b',
      })
    : null;
  const st = $('m2-nl-status');
  if (st && useLlm) st.textContent = 'Querying local LM Studio…';
  const res = await translateInstruction($('m2-nl-input')?.value || '', provider);
  if (res.status !== 'ok') {
    if (st) st.textContent = `Refused: ${res.reason}`;
    return;
  }
  $('m2-q-spec').value = JSON.stringify(res.spec, null, 2);
  if (st) st.textContent = `Spec generated (${useLlm ? 'LM Studio' : 'local rule parser'}) — review/edit below, then click "Run query".`;
});

for (const id of ['m2-q-unit', 'm2-q-f1-field', 'm2-q-f1-op', 'm2-q-f1-val', 'm2-q-groupby', 'm2-q-metric', 'm2-q-mfield']) {
  $(id)?.addEventListener('change', syncFormToSpec);
}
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
