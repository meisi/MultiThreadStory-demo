/**
 * Phase 4b (M2): Pluggable NL-to-spec translator (external provider OFF by default)
 * and template-only result renderer. Never sends story prose; never invents numbers.
 */
import {
  ALLOWED_METRICS,
  ALLOWED_OPS,
  ALLOWED_SPLITS,
  CP_FIELDS,
  CP_FIELD_TYPES,
  ENUM_FIELDS,
  GROUP_BY_BY_UNIT,
  WORK_FIELDS,
  WORK_FIELD_TYPES,
  validateSpec,
} from './m2-query.js';

const UNANSWERABLE_RE = /\b(?:literary\s+quality|best\s+written|good\s+writing|sentiment|emotion|tone|prose|dialogue\s+text|character\s+names?|author\s+age|gender|income|sales|revenue|fix\s+my\s+story|rewrite|generate\s+story|predict\s+winner|causal|why\s+did\s+the\s+author)\b/i;
const AMBIGUOUS_RE = /^(?:show\s+(?:me\s+)?(?:the\s+)?(?:thing|stuff|data|it|something)|analyze|help|compare)\s*\??$/i;

export const DEFAULT_MODEL = 'qwen/qwen3.6-35b-a3b';
export const DEFAULT_MAX_TOKENS = 512;
export const DEFAULT_TIMEOUT = 30;
export const DEFAULT_REASONING_EFFORT = 'none';
export const DEFAULT_STRUCTURED_OUTPUT = false;
export const FEW_SHOT_DEV_IDS = ['q01', 'q03', 'q11', 'q21', 'u01'];

// Categorical enum values read from public/m2/choice_points.jsonl and works.json (verified against Python in tests)
export const ENUM_VALUES = {
  role: ['converging', 'customization', 'diverging', 'exploration_return', 'interface_meta', 'same_target_state'],
  consequence_class: ['display_only', 'history_read_after_merge', 'none_detected', 'state_persists_after_merge', 'state_read_before_merge_only', 'state_read_beyond_bound', 'state_set_never_read', 'structural_divergence'],
  coverage: ['analyzable', 'limited_local'],
  engine: ['chapbook', 'harlowe', 'other', 'sugarcube'],
  genre: ['mixed', 'romance', 'sci-fi', 'suspense'],
  size_band: ['Long', 'Medium', 'Short'],
  completion_tier: ['ending_evidence_no_partial_marker', 'explicit_partial', 'unverified'],
  era: ['2016\u20132020', '2021+', 'pre2016'],
};

// Few-shot examples drawn strictly from test/m2_nl_eval.json (dev set only, without unused split field)
export const FEW_SHOT_EXAMPLES = [
  ['q01', 'count analyzable diverging choice points by genre', { unit: 'choice_point', filter: [{ field: 'coverage', op: 'eq', value: 'analyzable' }, { field: 'role', op: 'eq', value: 'diverging' }], group_by: 'genre', metric: { name: 'count' } }],
  ['q03', 'median read delay for analyzable choice points by genre', { unit: 'choice_point', filter: [{ field: 'coverage', op: 'eq', value: 'analyzable' }], group_by: 'genre', metric: { name: 'median', field: 'set_to_first_read_dist' } }],
  ['q11', 'mean exploration_rate of works by genre', { unit: 'work', filter: [], group_by: 'genre', metric: { name: 'mean', field: 'exploration_rate' } }],
  ['q21', 'rate of read_within_K for analyzable converging choice points by genre', { unit: 'choice_point', filter: [{ field: 'coverage', op: 'eq', value: 'analyzable' }, { field: 'role', op: 'eq', value: 'converging' }], group_by: 'genre', metric: { name: 'rate', field: 'read_within_K' } }],
  ['u01', 'which romance story has the best literary quality?', { refuse: 'literary quality is outside the M2 schema' }],
];

function pyJson(obj) {
  // Match Python json.dumps(..., ensure_ascii=False) spacing (", " and ": ")
  if (obj === null) return 'null';
  if (typeof obj === 'boolean' || typeof obj === 'number') return String(obj);
  if (typeof obj === 'string') return JSON.stringify(obj);
  if (Array.isArray(obj)) return '[' + obj.map(pyJson).join(', ') + ']';
  return '{' + Object.entries(obj).map(([k, v]) => `${JSON.stringify(k)}: ${pyJson(v)}`).join(', ') + '}';
}

export function buildSchemaPrompt(enumValues = ENUM_VALUES, fewShotExamples = FEW_SHOT_EXAMPLES) {
  const cpTyped = Object.keys(CP_FIELD_TYPES).sort().map(k => `${k} (${CP_FIELD_TYPES[k]})`).join(', ');
  const workTyped = Object.keys(WORK_FIELD_TYPES).sort().map(k => `${k} (${WORK_FIELD_TYPES[k]})`).join(', ');
  const boolFields = Object.keys(CP_FIELD_TYPES).filter(k => CP_FIELD_TYPES[k] === 'bool').sort().join(', ');

  const lines = [
    'Translate the user instruction into a JSON query spec for the M2 interactive-fiction dataset.',
    'Exact output JSON structure (omit "split"):',
    '{"unit": "choice_point"|"work", "filter": [{"field": "<field>", "op": "<op>", "value": <val>}], "group_by": "<field>"|null, "metric": {"name": "count"|"mean"|"median"|"rate", "field": "<field>"?, "value": <val>?}}',
    'Structural & semantic rules:',
    '- "filter" MUST ALWAYS be a JSON list of {"field", "op", "value"} objects (use [] when there are no filters). Include every requested filter condition; never drop a second filter.',
    '- "metric" MUST ALWAYS be a JSON object (never a string). Use {"name": "count"} with no field; use {"name": "mean"|"median", "field": "<num_field>"}; use {"name": "rate", "field": "<field>"} or {"name": "rate", "field": "<field>", "value": <val>}.',
    `- For "rate": on boolean fields (${boolFields}), "value" may be omitted (share of true rows). On non-boolean fields (such as string fields), "value" is REQUIRED and computes the share of rows equal to "value" (e.g. {"name": "rate", "field": "role", "value": "diverging"}). Do NOT also filter the denominator on that same field equal to "value" (that makes the rate trivially 100%).`,
    '- Distance fields: "merge_distance" is the distance from branch split to rejoin; "set_to_first_read_dist" is the delay after merge until the first state read.',
    '- For op "in", "value" MUST be a JSON list of allowed values.',
    'Allowed unit: "choice_point" or "work".',
    `choice_point fields: ${cpTyped}.`,
    `work fields: ${workTyped}.`,
    `Allowed filter ops: ${[...ALLOWED_OPS].sort().join(', ')}.`,
    `Allowed metrics: ${[...ALLOWED_METRICS].sort().join(', ')}.`,
    `choice_point group_by: ${[...GROUP_BY_BY_UNIT.choice_point].sort().join(', ')}, or null.`,
    `work group_by: ${[...GROUP_BY_BY_UNIT.work].sort().join(', ')}, or null.`,
    '- "author_group" is NOT an allowed group_by field. If the question asks to group, compare, or rank by author or author group, respond ONLY with {"refuse": "cannot group by author_group"} — do NOT substitute another group_by field.',
    'Allowed categorical enum values (case-sensitive):',
  ];
  for (const fld of ENUM_FIELDS) {
    lines.push(`- ${fld}: ${pyJson(enumValues[fld])}`);
  }
  lines.push('If the question asks about prose, literary quality, sentiment, causal reasons, role motifs/paths, grouping by author/author_group, or anything outside this schema, respond ONLY with {"refuse": "<short reason>"}.');
  lines.push('Otherwise respond ONLY with the JSON spec object.');
  lines.push('Examples:');
  for (const [, instr, out] of fewShotExamples) {
    lines.push(`Instruction: ${instr}`);
    lines.push(`Output: ${pyJson(out)}`);
  }
  return lines.join('\n');
}

export function buildResponseJsonSchema(enumValues = ENUM_VALUES) {
  const unitBranch = (unitName, fieldTypes, groupBySet) => {
    const allFields = Object.keys(fieldTypes).sort();
    const numFields = allFields.filter(k => fieldTypes[k] === 'num');
    const boolFields = allFields.filter(k => fieldTypes[k] === 'bool');
    const nonboolFields = allFields.filter(k => fieldTypes[k] !== 'bool');

    const filterItemBranches = allFields.map(fld => {
      const ft = fieldTypes[fld];
      let valSchema;
      let ops;
      if (fld in enumValues) {
        valSchema = { anyOf: [{ type: 'string', enum: enumValues[fld] }, { type: 'array', items: { type: 'string', enum: enumValues[fld] } }] };
        ops = ['eq', 'neq', 'in'];
      } else if (ft === 'bool') {
        valSchema = { type: 'boolean' };
        ops = ['eq', 'neq'];
      } else if (ft === 'num') {
        valSchema = { anyOf: [{ type: 'number' }, { type: 'array', items: { type: 'number' } }] };
        ops = [...ALLOWED_OPS].sort();
      } else {
        valSchema = { anyOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }] };
        ops = ['eq', 'neq', 'in'];
      }
      return {
        type: 'object',
        properties: {
          field: { type: 'string', enum: [fld] },
          op: { type: 'string', enum: ops },
          value: valSchema,
        },
        required: ['field', 'op', 'value'],
        additionalProperties: false,
      };
    });

    const metricBranches = [
      { type: 'object', properties: { name: { type: 'string', enum: ['count'] } }, required: ['name'], additionalProperties: false },
      { type: 'object', properties: { name: { type: 'string', enum: ['mean', 'median'] }, field: { type: 'string', enum: numFields } }, required: ['name', 'field'], additionalProperties: false },
    ];
    if (boolFields.length) {
      metricBranches.push({ type: 'object', properties: { name: { type: 'string', enum: ['rate'] }, field: { type: 'string', enum: boolFields } }, required: ['name', 'field'], additionalProperties: false });
    }
    for (const fld of nonboolFields) {
      const vSchema = fld in enumValues ? { type: 'string', enum: enumValues[fld] } : (fieldTypes[fld] === 'num' ? { type: 'number' } : { type: 'string' });
      metricBranches.push({ type: 'object', properties: { name: { type: 'string', enum: ['rate'] }, field: { type: 'string', enum: [fld] }, value: vSchema }, required: ['name', 'field', 'value'], additionalProperties: false });
    }

    return {
      type: 'object',
      properties: {
        unit: { type: 'string', enum: [unitName] },
        filter: { type: 'array', items: { oneOf: filterItemBranches } },
        group_by: { anyOf: [{ type: 'string', enum: [...groupBySet].sort() }, { type: 'null' }] },
        metric: { oneOf: metricBranches },
      },
      required: ['unit', 'filter', 'group_by', 'metric'],
      additionalProperties: false,
    };
  };

  return {
    oneOf: [
      { type: 'object', properties: { refuse: { type: 'string', minLength: 1 } }, required: ['refuse'], additionalProperties: false },
      unitBranch('choice_point', CP_FIELD_TYPES, GROUP_BY_BY_UNIT.choice_point),
      unitBranch('work', WORK_FIELD_TYPES, GROUP_BY_BY_UNIT.work),
    ],
  };
}

export const SCHEMA_PROMPT = buildSchemaPrompt();
export const RESPONSE_JSON_SCHEMA = buildResponseJsonSchema();

export function createLmStudioProvider({
  endpoint = 'http://localhost:1234/v1/chat/completions',
  model = DEFAULT_MODEL,
  fetchImpl = globalThis.fetch,
  structuredOutput = DEFAULT_STRUCTURED_OUTPUT,
  reasoningEffort = DEFAULT_REASONING_EFFORT,
  maxTokens = DEFAULT_MAX_TOKENS,
} = {}) {
  return async instructionText => {
    const body = {
      model,
      temperature: 0,
      messages: [
        { role: 'system', content: SCHEMA_PROMPT },
        { role: 'user', content: String(instructionText) },
      ],
    };
    if (maxTokens !== null && maxTokens !== undefined) body.max_tokens = maxTokens;
    if (reasoningEffort !== null && reasoningEffort !== undefined) body.reasoning_effort = reasoningEffort;
    if (structuredOutput) {
      body.response_format = {
        type: 'json_schema',
        json_schema: {
          name: 'm2_query_spec',
          strict: true,
          schema: RESPONSE_JSON_SCHEMA,
        },
      };
    }
    const resp = await fetchImpl(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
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
