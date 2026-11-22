/**
 * Deterministic, whitelist-validated query engine over public/m2/choice_points.jsonl and works.json.
 * Browser-safe ES module (also runnable in Node).
 */

export const CP_FIELD_TYPES = {
  work_id: 'str', engine: 'str', genre: 'str', size_band: 'str',
  era: 'str', author_group: 'str', completion_tier: 'str',
  role: 'str', consequence_class: 'str', coverage: 'str',
  n_options: 'num', depth_from_start: 'num', dist_to_ending: 'num',
  pos_norm: 'num', in_cycle: 'bool', merge_distance: 'num',
  set_to_first_read_dist: 'num', read_within_K: 'bool',
  hub_out_degree: 'num', link_label_tokens: 'num',
};

export const WORK_FIELD_TYPES = {
  work_id: 'str', engine: 'str', genre: 'str', size_band: 'str',
  era: 'str', author_group: 'str', completion_tier: 'str',
  n_nodes: 'num', n_edges: 'num', n_choice_points: 'num',
  dead_state_rate: 'num', exploration_rate: 'num',
  persistence_rate: 'num', analyzable_rate: 'num',
};

export const CP_FIELDS = new Set(Object.keys(CP_FIELD_TYPES));
export const WORK_FIELDS = new Set(Object.keys(WORK_FIELD_TYPES));

export const ALLOWED_OPS = new Set(['eq', 'neq', 'in', 'lt', 'lte', 'gt', 'gte']);
export const ALLOWED_METRICS = new Set(['count', 'mean', 'median', 'rate']);
export const ALLOWED_SPLITS = new Set(['author_group_cv', 'none']);
export const BOOL_FIELDS = new Set(['in_cycle', 'read_within_K']);
export const ENUM_FIELDS = ['role', 'consequence_class', 'coverage', 'engine', 'genre', 'size_band', 'completion_tier', 'era'];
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
export const GROUP_BY_BY_UNIT = {
  choice_point: new Set(['engine', 'genre', 'size_band', 'era', 'completion_tier', 'role', 'consequence_class', 'coverage']),
  work: new Set(['engine', 'genre', 'size_band', 'era', 'completion_tier']),
};

function checkFieldValue(fld, ftype, val, enumValues) {
  if (ftype === 'bool') {
    if (typeof val !== 'boolean') throw new Error(`Field '${fld}' expects a boolean value (true/false), got ${JSON.stringify(val)}.`);
  } else if (ftype === 'num') {
    if (typeof val !== 'number' || Number.isNaN(val)) throw new Error(`Field '${fld}' expects a numeric value, got ${JSON.stringify(val)}.`);
  } else if (fld in enumValues) {
    if (typeof val !== 'string' || !enumValues[fld].includes(val)) {
      throw new Error(`Invalid enum value for '${fld}': ${JSON.stringify(val)}. Allowed: ${JSON.stringify(enumValues[fld])}`);
    }
  } else if (ftype === 'str') {
    if (typeof val !== 'string') throw new Error(`Field '${fld}' expects a string value, got ${JSON.stringify(val)}.`);
  }
}

function pyJsonVal(v) {
  if (v === null) return 'null';
  if (typeof v === 'boolean' || typeof v === 'number') return String(v);
  if (typeof v === 'string') return JSON.stringify(v);
  if (Array.isArray(v)) return '[' + v.map(pyJsonVal).join(', ') + ']';
  return JSON.stringify(v);
}

export function renderSpecReadback(spec) {
  const clean = validateSpec(spec);
  const unitLbl = clean.unit === 'work' ? 'works' : 'choice points';
  const m = clean.metric;
  let metricPhrase;
  if (m.name === 'count') {
    metricPhrase = `Count ${unitLbl}`;
  } else if (m.name === 'rate') {
    if (m.value !== undefined && m.value !== null) {
      metricPhrase = `Compute the rate of ${m.field} == ${pyJsonVal(m.value)} among ${unitLbl}`;
    } else {
      metricPhrase = `Compute the rate of ${m.field} == true among ${unitLbl}`;
    }
  } else {
    metricPhrase = `Compute the ${m.name} of ${m.field} across ${unitLbl}`;
  }

  const filterPhrase = clean.filter.length
    ? ' where ' + clean.filter.map(f => `${f.field} ${f.op} ${pyJsonVal(f.value)}`).join(' and ')
    : ' (no filters)';
  const gbPhrase = clean.group_by !== null ? `, grouped by ${clean.group_by}` : ' (overall, not grouped)';
  return `${metricPhrase}${filterPhrase}${gbPhrase}.`;
}

export function checkSpecWarnings(spec) {
  const warnings = [];
  const metric = spec?.metric || {};
  if (metric.name === 'rate') {
    const mfield = metric.field;
    const unit = spec.unit || 'choice_point';
    const fieldTypes = unit === 'choice_point' ? CP_FIELD_TYPES : WORK_FIELD_TYPES;
    let target = metric.value;
    if ((target === undefined || target === null) && fieldTypes[mfield] === 'bool') target = true;
    for (const f of spec.filter || []) {
      if (f.field !== mfield) continue;
      const fixesTarget =
        (f.op === 'eq' && f.value === target) ||
        (f.op === 'in' && Array.isArray(f.value) && f.value.length === 1 && f.value[0] === target);
      if (fixesTarget) {
        warnings.push({
          code: 'trivial_rate',
          message: `Filter already fixes '${mfield}' to ${pyJsonVal(target)}; the denominator only contains matching rows, making the rate trivially 100% whenever rows match.`,
        });
      }
    }
  }
  return warnings;
}

export function lintQueryResult(clean, filtered, groups) {
  const flags = [];
  const nRows = filtered.length;
  const nWorks = new Set(filtered.map(r => r.work_id)).size;
  if (nRows === 0) {
    flags.push({ code: 'zero_rows_matched', message: 'Zero rows matched the query filters.' });
  }
  flags.push(...checkSpecWarnings(clean));
  if (clean.group_by !== null && nRows > 0 && groups.length === 1) {
    flags.push({
      code: 'constant_group_by',
      message: `Grouping field '${clean.group_by}' is constant after filtering (only '${groups[0].group}').`,
    });
  }
  if (nRows > 0 && nWorks < 8) {
    flags.push({
      code: 'few_works',
      message: `Fewer than 8 works contribute to this result (${nWorks} work(s)).`,
    });
  }
  if (nRows > 0) {
    if (clean.unit === 'choice_point' && filtered.every(r => r.coverage === 'limited_local')) {
      flags.push({
        code: 'limited_local_only',
        message: 'All matched choice points have limited_local static coverage (0 analyzable rows).',
      });
    } else if (clean.unit === 'work' && filtered.every(r => r.analyzable_rate === 0)) {
      flags.push({
        code: 'limited_local_only',
        message: 'All matched works have analyzable_rate == 0 (limited_local only).',
      });
    }
  }
  return flags;
}

export function validateSpec(spec, enumValues = ENUM_VALUES) {
  if (!spec || typeof spec !== 'object' || Array.isArray(spec)) throw new Error('Query spec must be a JSON object.');
  const unit = spec.unit || 'choice_point';
  if (unit !== 'choice_point' && unit !== 'work') throw new Error(`Invalid unit: ${unit}`);
  const fields = unit === 'choice_point' ? CP_FIELDS : WORK_FIELDS;
  const fieldTypes = unit === 'choice_point' ? CP_FIELD_TYPES : WORK_FIELD_TYPES;

  const filters = spec.filter || [];
  if (!Array.isArray(filters)) throw new Error('filter must be an array.');
  for (const f of filters) {
    if (!f || typeof f !== 'object') throw new Error('Each filter must be an object.');
    if (!fields.has(f.field)) throw new Error(`Disallowed filter field for ${unit}: ${f.field}`);
    if (!ALLOWED_OPS.has(f.op)) throw new Error(`Disallowed filter op: ${f.op}`);
    if (!('value' in f)) throw new Error(`Filter on ${f.field} missing value.`);
    const ftype = fieldTypes[f.field];
    if (f.op === 'in') {
      if (!Array.isArray(f.value) || !f.value.length) throw new Error(`Filter op 'in' on '${f.field}' requires a non-empty list.`);
      for (const elem of f.value) checkFieldValue(f.field, ftype, elem, enumValues);
    } else {
      if (['lt', 'lte', 'gt', 'gte'].includes(f.op) && ftype !== 'num') {
        throw new Error(`Ordering op '${f.op}' is only allowed on numeric fields, not '${f.field}' (${ftype}).`);
      }
      checkFieldValue(f.field, ftype, f.value, enumValues);
    }
  }

  const gb = spec.group_by ?? null;
  if (gb !== null && !GROUP_BY_BY_UNIT[unit].has(gb)) throw new Error(`Disallowed group_by for ${unit}: ${gb}`);

  const metric = spec.metric;
  if (!metric || typeof metric !== 'object') throw new Error('metric must be an object.');
  if (!ALLOWED_METRICS.has(metric.name)) throw new Error(`Disallowed metric name: ${metric.name}`);
  if (metric.name !== 'count' && !fields.has(metric.field)) throw new Error(`Disallowed metric field for ${unit}: ${metric.field}`);
  if ((metric.name === 'mean' || metric.name === 'median') && fieldTypes[metric.field] !== 'num') {
    throw new Error(`Metric '${metric.name}' requires a numeric field, not '${metric.field}' (${fieldTypes[metric.field]}).`);
  }
  if (metric.name === 'rate') {
    if (!BOOL_FIELDS.has(metric.field) && (metric.value === undefined || metric.value === null)) {
      throw new Error(`Metric 'rate' on non-boolean field '${metric.field}' requires 'metric.value' (share of rows equal to value).`);
    }
    if (metric.value !== undefined && metric.value !== null) {
      checkFieldValue(metric.field, fieldTypes[metric.field], metric.value, enumValues);
    }
  }

  const split = spec.split || 'author_group_cv';
  if (!ALLOWED_SPLITS.has(split)) throw new Error(`Disallowed split: ${split}`);
  return { unit, filter: filters, group_by: gb, metric, split };
}

function matchFilter(row, f) {
  const val = row[f.field];
  const target = f.value;
  switch (f.op) {
    case 'eq': return val === target;
    case 'neq': return val !== target;
    case 'in': return Array.isArray(target) && target.includes(val);
    case 'lt': return val !== null && val !== undefined && val < target;
    case 'lte': return val !== null && val !== undefined && val <= target;
    case 'gt': return val !== null && val !== undefined && val > target;
    case 'gte': return val !== null && val !== undefined && val >= target;
    default: return false;
  }
}

function metricValFromRows(rows, metric) {
  if (metric.name === 'count') return rows.length;
  if (metric.name === 'rate') {
    if (!rows.length) return null;
    if (metric.value !== undefined && metric.value !== null) {
      return rows.filter(r => r[metric.field] === metric.value).length / rows.length;
    }
    return rows.filter(r => Boolean(r[metric.field])).length / rows.length;
  }
  const vals = rows.map(r => r[metric.field]).filter(v => v !== null && v !== undefined).map(Number).sort((a, b) => a - b);
  if (!vals.length) return null;
  if (metric.name === 'mean') return vals.reduce((s, x) => s + x, 0) / vals.length;
  if (metric.name === 'median') {
    const m = Math.floor(vals.length / 2);
    return vals.length % 2 === 1 ? vals[m] : 0.5 * (vals[m - 1] + vals[m]);
  }
  return null;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clusterCi(authorVals, nBoot = 2000, seed = 20261117) {
  const n = authorVals.length;
  if (!n) return [null, [null, null]];
  const obs = authorVals.reduce((s, x) => s + x, 0) / n;
  const rng = mulberry32(seed);
  const boots = new Array(nBoot);
  for (let i = 0; i < nBoot; i++) {
    let s = 0;
    for (let j = 0; j < n; j++) s += authorVals[Math.floor(rng() * n)];
    boots[i] = s / n;
  }
  boots.sort((a, b) => a - b);
  const lo = boots[Math.floor(0.025 * (nBoot - 1))];
  const hi = boots[Math.floor(0.975 * (nBoot - 1))];
  return [obs, [lo, hi]];
}

export function runQuery(spec, cps, works) {
  const clean = validateSpec(spec);
  const rows = clean.unit === 'choice_point' ? cps : works;
  const filtered = rows.filter(r => clean.filter.every(f => matchFilter(r, f)));

  const buckets = new Map();
  for (const r of filtered) {
    const k = clean.group_by === null ? 'all' : String(r[clean.group_by] ?? 'unknown');
    if (!buckets.has(k)) buckets.set(k, []);
    buckets.get(k).push(r);
  }

  const groups = [];
  for (const gname of [...buckets.keys()].sort()) {
    const grows = buckets.get(gname);
    const nWorks = new Set(grows.map(r => r.work_id)).size;
    const byAuth = new Map();
    for (const r of grows) {
      if (!byAuth.has(r.author_group)) byAuth.set(r.author_group, []);
      byAuth.get(r.author_group).push(r);
    }
    const authVals = [];
    for (const auth of [...byAuth.keys()].sort()) {
      const v = metricValFromRows(byAuth.get(auth), clean.metric);
      if (v !== null && v !== undefined) authVals.push(v);
    }
    const [est, ci] = clusterCi(authVals);
    groups.push({
      group: gname,
      n_works: nWorks,
      n_rows: grows.length,
      n_author_groups: authVals.length,
      estimate: est,
      ci95: ci,
      replication_label: nWorks < 8 ? 'insufficient_data' : 'descriptive_only',
    });
  }
  const lintWarnings = lintQueryResult(clean, filtered, groups);
  const totalMatchedWorks = new Set(filtered.map(r => r.work_id)).size;
  return {
    spec: clean,
    spec_readback: renderSpecReadback(clean),
    seed: 20261117,
    total_matched_rows: filtered.length,
    total_matched_works: totalMatchedWorks,
    lint_warnings: lintWarnings,
    warnings: lintWarnings.map(w => w.message),
    groups,
  };
}
