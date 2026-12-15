/**
 * Optional Narrative-Aspect Comparison Panel (reads public/narrative-aspect-pilot.json).
 * Strictly separated from the verified deterministic branch analyzer.
 */
const $ = id => document.getElementById(id);

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function highlightSpan(text, span, cls) {
  const safeText = esc(text);
  const safeSpan = esc(span);
  if (!safeSpan || !safeText.includes(safeSpan)) return safeText;
  return safeText.replace(safeSpan, `<mark class="${cls}">${safeSpan}</mark>`);
}

function verdictBadge(v) {
  const map = {
    same: ['confirmed', 'Same'],
    different: ['text_only', 'Different'],
    insufficient_evidence: ['insufficient_evidence', 'Insufficient evidence'],
  };
  const [cls, lbl] = map[v] || ['insufficient_evidence', v];
  return `<span class="bc-badge ${cls}">${lbl}</span>`;
}

async function initNarrativePanel() {
  const sel = $('na-case-select');
  const body = $('na-panel-body');
  if (!sel || !body) return;

  let data;
  try {
    const resp = await fetch('narrative-aspect-pilot.json');
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    data = await resp.json();
  } catch (err) {
    body.innerHTML = `<p class="muted">Narrative pilot artifact unavailable (${esc(err.message)}).</p>`;
    return;
  }

  sel.innerHTML = data.cases.map(c =>
    `<option value="${esc(c.id)}">${esc(c.id)} (${esc(c.category)})</option>`
  ).join('');
  sel.value = 'A07_same_event_diff_rel_maya';

  function renderCase(id) {
    const c = data.cases.find(x => x.id === id) || data.cases[0];
    const llm = c.method2_llm_compare;
    const sum = c.method3_summary_embedding;
    const rawCos = c.method1_raw_embedding.cosine;

    // Highlight relationship evidence spans (amber) and event evidence spans (teal)
    let htmlA = highlightSpan(c.rendered_a, llm.events.span_a, 'na-hi-event');
    if (llm.relationships.span_a && llm.relationships.span_a !== llm.events.span_a) {
      htmlA = highlightSpan(c.rendered_a, llm.events.span_a, 'na-hi-event')
        .replace(esc(llm.relationships.span_a), `<mark class="na-hi-rel">${esc(llm.relationships.span_a)}</mark>`);
    }
    let htmlB = highlightSpan(c.rendered_b, llm.events.span_b, 'na-hi-event');
    if (llm.relationships.span_b && llm.relationships.span_b !== llm.events.span_b) {
      htmlB = highlightSpan(c.rendered_b, llm.events.span_b, 'na-hi-event')
        .replace(esc(llm.relationships.span_b), `<mark class="na-hi-rel">${esc(llm.relationships.span_b)}</mark>`);
    }

    body.innerHTML = `
      <div class="na-banner">
        <strong>Verified structural result (separate):</strong>
        Navigation destinations are <strong>${c.same_navigation ? 'identical (same navigation)' : 'different'}</strong>;
        conditional text is <strong>${c.rendered_a === c.rendered_b ? 'identical' : 'different'}</strong>.
        <span class="muted">The narrative interpretation below is experimental (LLM + embedding) and never alters structural verdicts.</span>
      </div>

      <div class="na-side-by-side">
        <div class="na-path-card bc-path-a">
          <div style="font-weight:600;margin-bottom:4px;color:#0f766e;">Path A · Rendered Passage (${esc(c.target_passage)})</div>
          <p style="margin:0;line-height:1.55;">${htmlA}</p>
        </div>
        <div class="na-path-card bc-path-b">
          <div style="font-weight:600;margin-bottom:4px;color:#7c3aed;">Path B · Rendered Passage (${esc(c.target_passage)})</div>
          <p style="margin:0;line-height:1.55;">${htmlB}</p>
        </div>
      </div>

      <div class="na-legend muted" style="font-size:0.82rem;margin:6px 0 10px;">
        Evidence highlights: <mark class="na-hi-event">Event span</mark> &nbsp; <mark class="na-hi-rel">Relationship span</mark>
        &nbsp;·&nbsp; Verbatim span check: Events ${llm.span_checks.events_span_a_exact && llm.span_checks.events_span_b_exact ? 'PASS' : 'FAIL'},
        Relationships ${llm.span_checks.rel_span_a_exact && llm.span_checks.rel_span_b_exact ? 'PASS' : 'FAIL'}
      </div>

      <div class="na-aspects">
        <div class="bc-verdict">
          <div style="font-weight:600;font-size:0.88rem;margin-bottom:4px;">Narrative Aspect · Events</div>
          ${verdictBadge(llm.events.verdict)}
          <span class="muted" style="font-size:0.8rem;margin-left:6px;">Summary cosine: <strong>${sum.event_summary_cosine ?? 'missing'}</strong></span>
          <p style="margin:5px 0 0;font-size:0.84rem;line-height:1.45;">${esc(llm.events.rationale)}</p>
        </div>
        <div class="bc-verdict">
          <div style="font-weight:600;font-size:0.88rem;margin-bottom:4px;">Narrative Aspect · Character Relationships</div>
          ${verdictBadge(llm.relationships.verdict)}
          <span class="muted" style="font-size:0.8rem;margin-left:6px;">Summary cosine: <strong>${sum.relationship_summary_cosine ?? 'missing'}</strong></span>
          <p style="margin:5px 0 0;font-size:0.84rem;line-height:1.45;">${esc(llm.relationships.rationale)}</p>
        </div>
      </div>

      <p class="muted" style="font-size:0.82rem;margin:8px 0 0;">
        Raw-text embedding baseline cosine (unsplit): <strong>${rawCos}</strong> (model: <code>${esc(data.models.embedding_model)}</code>) ·
        LLM: <code>${esc(data.models.llm_model)}</code> (<code>temperature=0, reasoning_effort=none</code>).
      </p>
    `;
  }

  sel.addEventListener('change', () => renderCase(sel.value));
  renderCase(sel.value);
}

initNarrativePanel();
