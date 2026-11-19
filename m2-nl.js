/**
 * Phase 4b (M2): Pluggable NL-to-spec translator (external provider OFF by default)
 * and template-only result renderer. Never sends story prose; never invents numbers.
 */
import { CP_FIELDS, GROUP_BY_BY_UNIT, WORK_FIELDS, validateSpec } from './m2-query.js';

const UNANSWERABLE_RE = /\b(?:literary\s+quality|best\s+written|good\s+writing|sentiment|emotion|tone|prose|dialogue\s+text|character\s+names?|author\s+age|gender|income|sales|revenue|fix\s+my\s+story|rewrite|generate\s+story|predict\s+winner|causal|why\s+did\s+the\s+author)\b/i;
const AMBIGUOUS_RE = /^(?:show\s+(?:me\s+)?(?:the\s+)?(?:thing|stuff|data|it|something)|analyze|help|compare)\s*\??$/i;

const SCHEMA_PROMPT = [
  'Translate the user instruction into a JSON query spec for the M2 interactive-fiction dataset.',
  'Allowed unit: "choice_point" or "work".',
  `choice_point fields: ${[...CP_FIELDS].join(', ')}.`,
  `work fields: ${[...WORK_FIELDS].join(', ')}.`,
  'Allowed filter ops: eq, neq, in, lt, lte, gt, gte.',
  'Allowed metrics: count (no field), mean, median, rate (with field).',
  `choice_point group_by: ${[...GROUP_BY_BY_UNIT.choice_point].join(', ')}, or null.`,
  `work group_by: ${[...GROUP_BY_BY_UNIT.work].join(', ')}, or null.`,
  'Allowed split: "author_group_cv" or "none".',
  'If the question asks about prose, literary quality, sentiment, causal reasons, role motifs/paths, or anything outside this schema, respond ONLY with {"refuse": "<short reason>"}.',
  'Otherwise respond ONLY with the JSON spec object.',
].join('\n');

export function createLmStudioProvider({ endpoint = 'http://localhost:1234/v1/chat/completions', model = 'qwen/qwen3.6-35b-a3b', fetchImpl = globalThis.fetch } = {}) {
  return async instructionText => {
    const resp = await fetchImpl(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        temperature: 0,
        messages: [
          { role: 'system', content: SCHEMA_PROMPT },
          { role: 'user', content: String(instructionText) },
        ],
      }),
    });
    if (!resp.ok) throw new Error(`LM Studio HTTP ${resp.status}`);
    const data = await resp.json();
    const content = data?.choices?.[0]?.message?.content ?? '';
    const cleaned = content.replace(/^```(?:json)?\s*|\s*```$/g, '').trim();
    return JSON.parse(cleaned);
  };
}

export async function translateInstruction(instruction, provider = null) {
  const text = String(instruction || '').trim();
  if (!text) return { status: 'refused', reason: 'empty_instruction', spec: null };
  if (provider) {
    try {
      // Pluggable external/local provider (only instruction text is ever passed, never story prose)
      const raw = await provider(text);
      if (raw && typeof raw === 'object' && raw.refuse) {
        return { status: 'refused', reason: String(raw.refuse), spec: null };
      }
      const clean = validateSpec(raw);
      return { status: 'ok', reason: null, spec: clean };
    } catch (err) {
      return { status: 'refused', reason: `provider_or_validation_error: ${err.message}`, spec: null };
    }
  }
  return translateInstructionLocal(text);
}

export function translateInstructionLocal(instruction) {
  const text = String(instruction || '').trim();
  if (!text) return { status: 'refused', reason: 'empty_instruction', spec: null };
  if (UNANSWERABLE_RE.test(text)) {
    return {
      status: 'refused',
      reason: 'unanswerable_out_of_schema (prose/quality/causal/external attributes are not in the M2 schema)',
      spec: null,
    };
  }
  if (AMBIGUOUS_RE.test(text)) {
    return { status: 'refused', reason: 'ambiguous_instruction (specify a metric, unit, or grouping)', spec: null };
  }

  const low = text.toLowerCase();
  const isWorkMetric = /\b(?:exploration_rate|persistence_rate|dead_state_rate|analyzable_rate|n_nodes|n_edges|n_choice_points)\b/.test(low);
  const isWorkUnit = isWorkMetric || (/\b(?:works|stories|novels|games)\b/.test(low) && !/\bchoice\s*points?\b/.test(low));
  const unit = isWorkUnit ? 'work' : 'choice_point';

  const filter = [];
  if (/\banalyzable\b/.test(low) && !/\blimited_local\b/.test(low)) filter.push({ field: 'coverage', op: 'eq', value: 'analyzable' });
  else if (/\blimited_local\b/.test(low)) filter.push({ field: 'coverage', op: 'eq', value: 'limited_local' });

  for (const role of ['diverging', 'converging', 'exploration_return', 'same_target_state', 'customization', 'interface_meta']) {
    const re = new RegExp(`\\b${role.replace(/_/g, '[ _-]?')}\\b`);
    if (re.test(low)) { filter.push({ field: 'role', op: 'eq', value: role }); break; }
  }
  for (const cc of ['state_persists_after_merge', 'history_read_after_merge', 'state_read_before_merge_only', 'state_read_beyond_bound', 'display_only', 'state_set_never_read', 'structural_divergence', 'none_detected']) {
    if (low.includes(cc)) { filter.push({ field: 'consequence_class', op: 'eq', value: cc }); break; }
  }
  if ((low.includes('dead state') || low.includes('dead-state')) && !filter.some(f => f.field === 'consequence_class') && unit === 'choice_point') {
    filter.push({ field: 'consequence_class', op: 'eq', value: 'state_set_never_read' });
  }
  for (const gen of ['romance', 'suspense', 'sci-fi', 'mixed']) {
    if (new RegExp(`\\b${gen}\\b`).test(low) && !/\b(?:by|per|across|group(?:ed)?\s+by)\s+genre\b/.test(low)) {
      filter.push({ field: 'genre', op: 'eq', value: gen }); break;
    }
  }
  for (const eng of ['sugarcube', 'harlowe', 'chapbook']) {
    if (new RegExp(`\\b${eng}\\b`).test(low) && !/\b(?:by|per|across|group(?:ed)?\s+by)\s+engine\b/.test(low)) {
      filter.push({ field: 'engine', op: 'eq', value: eng }); break;
    }
  }
  for (const sb of ['Short', 'Medium', 'Long']) {
    if (new RegExp(`\\b${sb.toLowerCase()}\\b`).test(low) && !/\b(?:by|per|across|group(?:ed)?\s+by)\s+size/.test(low)) {
      filter.push({ field: 'size_band', op: 'eq', value: sb }); break;
    }
  }
  if (/\bin_cycle\b|\bin\s+a?\s*cycles?\b|\bcyclic\b/.test(low) && unit === 'choice_point') {
    filter.push({ field: 'in_cycle', op: 'eq', value: true });
  }

  let groupBy = null;
  for (const [alias, field] of [
    ['genre', 'genre'], ['engine', 'engine'], ['size_band', 'size_band'],
    ['size band', 'size_band'], ['size', 'size_band'], ['era', 'era'],
    ['completion_tier', 'completion_tier'], ['completion tier', 'completion_tier'],
    ['role', 'role'], ['consequence_class', 'consequence_class'], ['coverage', 'coverage'],
  ]) {
    if (new RegExp(`\\b(?:by|per|across|group(?:ed)?\\s+by)\\s+${alias}\\b`).test(low) && GROUP_BY_BY_UNIT[unit].has(field)) {
      groupBy = field; break;
    }
  }

  let metricName = 'count';
  if (/\b(?:median|med)\b/.test(low)) metricName = 'median';
  else if (/\b(?:average|avg|mean)\b/.test(low)) metricName = 'mean';
  else if (/\b(?:rate|share|proportion|fraction|percentage)\b/.test(low)) metricName = 'rate';

  let metricField = null;
  if (metricName !== 'count') {
    const allowed = unit === 'choice_point' ? CP_FIELDS : WORK_FIELDS;
    const candidates = [
      ['set_to_first_read_dist', /\b(?:set_to_first_read_dist|read\s+delay|persistence\s+distance|delay)\b/],
      ['merge_distance', /\b(?:merge_distance|merge\s+distance|rejoin\s+distance)\b/],
      ['depth_from_start', /\b(?:depth_from_start|depth)\b/],
      ['dist_to_ending', /\b(?:dist_to_ending|distance\s+to\s+ending)\b/],
      ['pos_norm', /\b(?:pos_norm|normalized\s+position|position)\b/],
      ['n_options', /\b(?:n_options|options|choices)\b/],
      ['hub_out_degree', /\b(?:hub_out_degree|out\s+degree|degree)\b/],
      ['link_label_tokens', /\b(?:link_label_tokens|label\s+tokens)\b/],
      ['read_within_K', /\b(?:read_within_k|within\s+k|persists?)\b/],
      ['in_cycle', /\b(?:in_cycle|cycle)\b/],
      ['exploration_rate', /\b(?:exploration_rate|exploration\s+rate|exploration)\b/],
      ['persistence_rate', /\b(?:persistence_rate|persistence\s+rate|persistence)\b/],
      ['dead_state_rate', /\b(?:dead_state_rate|dead\s+state\s+rate|dead\s+states?)\b/],
      ['analyzable_rate', /\b(?:analyzable_rate|analyzable\s+rate)\b/],
      ['n_choice_points', /\b(?:n_choice_points|choice\s+points?)\b/],
      ['n_nodes', /\b(?:n_nodes|nodes|passages)\b/],
      ['n_edges', /\b(?:n_edges|edges|links)\b/],
    ];
    for (const [fname, re] of candidates) {
      if (allowed.has(fname) && re.test(low)) { metricField = fname; break; }
    }
    if (!metricField) return { status: 'refused', reason: 'ambiguous_metric_field', spec: null };
  }

  const spec = {
    unit,
    filter,
    group_by: groupBy,
    metric: metricName === 'count' ? { name: 'count' } : { name: metricName, field: metricField },
    split: 'author_group_cv',
  };
  try {
    return { status: 'ok', reason: null, spec: validateSpec(spec) };
  } catch (err) {
    return { status: 'refused', reason: err.message, spec: null };
  }
}

export function renderExplanation(result) {
  const lines = [
    `Executed query on unit=${result.spec.unit} (matched ${result.total_matched_rows} rows across ${result.groups.length} group(s)).`,
  ];
  for (const g of result.groups) {
    const estS = g.estimate === null ? 'n/a' : g.estimate.toFixed(4);
    const ciS = g.ci95[0] === null ? 'n/a' : `[${g.ci95[0].toFixed(4)}, ${g.ci95[1].toFixed(4)}]`;
    lines.push(`- ${g.group}: n_works=${g.n_works}, n_rows=${g.n_rows}, estimate=${estS}, 95% CI=${ciS} (${g.replication_label}).`);
  }
  return lines.join('\n');
}
