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
export const GROUP_BY_BY_UNIT = {
  choice_point: new Set(['engine', 'genre', 'size_band', 'era', 'completion_tier', 'role', 'consequence_class', 'coverage']),
  work: new Set(['engine', 'genre', 'size_band', 'era', 'completion_tier']),
};

export function validateSpec(spec) {
  if (!spec || typeof spec !== 'object' || Array.isArray(spec)) throw new Error('Query spec must be a JSON object.');
  const unit = spec.unit || 'choice_point';
  if (unit !== 'choice_point' && unit !== 'work') throw new Error(`Invalid unit: ${unit}`);
  const fields = unit === 'choice_point' ? CP_FIELDS : WORK_FIELDS;

  const filters = spec.filter || [];
  if (!Array.isArray(filters)) throw new Error('filter must be an array.');
  for (const f of filters) {
    if (!f || typeof f !== 'object') throw new Error('Each filter must be an object.');
    if (!fields.has(f.field)) throw new Error(`Disallowed filter field for ${unit}: ${f.field}`);
    if (!ALLOWED_OPS.has(f.op)) throw new Error(`Disallowed filter op: ${f.op}`);
    if (!('value' in f)) throw new Error(`Filter on ${f.field} missing value.`);
  }

  const gb = spec.group_by ?? null;
  if (gb !== null && !GROUP_BY_BY_UNIT[unit].has(gb)) throw new Error(`Disallowed group_by for ${unit}: ${gb}`);

  const metric = spec.metric;
  if (!metric || typeof metric !== 'object') throw new Error('metric must be an object.');
  if (!ALLOWED_METRICS.has(metric.name)) throw new Error(`Disallowed metric name: ${metric.name}`);
  if (metric.name !== 'count' && !fields.has(metric.field)) throw new Error(`Disallowed metric field for ${unit}: ${metric.field}`);
  if (metric.name === 'rate' && !BOOL_FIELDS.has(metric.field) && (metric.value === undefined || metric.value === null)) {
    throw new Error(`Metric 'rate' on non-boolean field '${metric.field}' requires 'metric.value' (share of rows equal to value).`);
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
  return { spec: clean, seed: 20261117, total_matched_rows: filtered.length, groups };
}
