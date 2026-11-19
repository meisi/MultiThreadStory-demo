const plain = value => value && typeof value === 'object' && !Array.isArray(value);
const scalar = value => typeof value === 'string' || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value));
function facts(value, label) {
  if (value === undefined) return {};
  if (!plain(value) || Object.entries(value).some(([key, val]) => !key.trim() || !scalar(val))) throw new Error(`${label} must map fact names to strings, numbers, or booleans.`);
  return { ...value };
}
export function importStory(source) {
  if (source.length > 1_000_000) throw new Error('Story exceeds the 1 MB limit.');
  let raw;
  try { raw = JSON.parse(source); } catch { throw new Error('Import a JSON story. See the downloadable example for the format.'); }
  if (!plain(raw) || !Array.isArray(raw.passages) || !raw.passages.length || raw.passages.length > 100) throw new Error('Provide between 1 and 100 passages.');
  const passages = raw.passages.map(p => {
    if (!plain(p) || typeof p.id !== 'string' || !p.id.trim() || typeof p.text !== 'string' || !Array.isArray(p.links) || p.links.some(id => typeof id !== 'string')) throw new Error('Each passage needs an id, text, and links array of passage ids.');
    if (new Set(p.links).size !== p.links.length) throw new Error(`Duplicate links in ${p.id}.`);
    return { id: p.id, text: p.text, links: [...p.links], facts: facts(p.facts, `${p.id}.facts`), requires: facts(p.requires, `${p.id}.requires`) };
  });
  const ids = new Set(passages.map(p => p.id));
  if (ids.size !== passages.length) throw new Error('Passage ids must be unique.');
  if (typeof raw.start !== 'string' || !ids.has(raw.start)) throw new Error('start must identify an existing passage.');
  for (const p of passages) for (const id of p.links) if (!ids.has(id)) throw new Error(`${p.id} links to missing passage ${id}.`);
  return { title: typeof raw.title === 'string' ? raw.title : 'Imported story', start: raw.start, passages };
}
// Facts are author declarations, not claims inferred from prose. Check requirements
// before applying the destination's effects; retain the latest assignment's source.
export function analyzeMerge(story, target, limit = 500) {
  const nodes = new Map(story.passages.map(p => [p.id, p]));
  if (!nodes.has(target)) throw new Error('Select an existing passage.');
  const arrivals = [], cycles = new Set();
  let explored = 0, truncated = false;
  function visit(id, route, state) {
    if (explored >= limit) { truncated = true; return; }
    explored++;
    if (route.includes(id)) { cycles.add(id); return; }
    const node = nodes.get(id), path = [...route, id];
    if (id === target) {
      const checks = Object.entries(node.requires).map(([fact, expected]) => {
        const evidence = state.get(fact);
        return { fact, expected, actual: evidence?.value, source: evidence?.source, status: !evidence ? 'unknown' : Object.is(evidence.value, expected) ? 'supported' : 'conflict' };
      });
      arrivals.push({ route: path, state: Object.fromEntries(state), checks });
      return;
    }
    const next = new Map(state);
    for (const [fact, value] of Object.entries(node.facts)) next.set(fact, { value, source: id });
    for (const link of node.links) visit(link, path, next);
  }
  visit(story.start, [], new Map());
  return { arrivals, cycles: [...cycles], truncated, explored };
}
export const exampleStory = {
  title: 'The Laboratory', start: 'Crossroads', passages: [
    { id: 'Crossroads', text: 'Maya asks for the brass key.', links: ['GiveKey', 'KeepKey'] },
    { id: 'GiveKey', text: 'You give Maya the brass key.', facts: { keyOwner: 'Maya' }, links: ['Laboratory'] },
    { id: 'KeepKey', text: 'You keep the brass key in your pocket.', facts: { keyOwner: 'You' }, links: ['Laboratory'] },
    { id: 'Laboratory', text: 'You take the brass key from your pocket and unlock the door.', requires: { keyOwner: 'You' }, links: [] }
  ]
};
