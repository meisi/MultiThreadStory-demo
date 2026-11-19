export function wordCount(text) {
  const cleaned = text.replace(/\{[^}]*\}/g, ' ').replace(/<[^>]*>/g, ' ').replace(/\\n/g, ' ');
  return (cleaned.match(/[\p{L}\p{N}]+(?:[’'-][\p{L}\p{N}]+)*/gu) || []).length;
}
export function lengthBand(words) { return words <= 2500 ? 'Short' : words <= 10000 ? 'Medium' : 'Long'; }
function witnesses(nodes, start, blocked) {
  const paths = new Map([[start, [start]]]), queue = [start];
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i];
    for (const to of nodes.get(id)?.links || []) {
      if (to === blocked || paths.has(to) || !nodes.has(to)) continue;
      paths.set(to, [...paths.get(id), to]); queue.push(to);
    }
  }
  return paths;
}
export function inspectCorpusStory(story, limit = 5000) {
  const nodes = new Map(story.passages.map(p => [p.id, p]));
  const reachable = witnesses(nodes, story.start, null);
  const passages = story.passages.filter(p => reachable.has(p.id));
  const words = passages.reduce((n, p) => n + wordCount(p.text), 0);
  const choiceWords = story.choices.reduce((n, c) => n + wordCount(c.choice), 0);
  const incoming = new Map(passages.map(p => [p.id, new Set()]));
  for (const p of passages) for (const to of p.links) incoming.get(to)?.add(p.id);
  const menus = passages.map(p => ({ passage: p, choices: story.choices.filter(c => c.node === p.id) })).filter(m => m.choices.length > 1);
  const regions = [];
  for (const { passage, choices } of menus) {
    const targets = [...new Set(choices.map(c => c.target).filter(id => nodes.has(id)))];
    // Preserve different options sharing one destination; passage-only graphs hide them.
    for (const target of targets) {
      const options = choices.filter(c => c.target === target);
      if (options.length > 1) regions.push({ branch: passage.id, merge: target, routes: [[passage.id, target]], options, kind: 'Options share a target', partial: false });
    }
    for (let i = 0; i < targets.length; i++) for (let j = i + 1; j < targets.length; j++) {
      const a = witnesses(nodes, targets[i], passage.id), b = witnesses(nodes, targets[j], passage.id);
      const common = [...a.keys()].filter(id => b.has(id)).sort((x, y) => Math.max(a.get(x).length, b.get(x).length) - Math.max(a.get(y).length, b.get(y).length) || a.get(x).length + b.get(x).length - a.get(y).length - b.get(y).length || x.localeCompare(y));
      if (!common.length) continue;
      const merge = common[0];
      regions.push({ branch: passage.id, merge, routes: [[passage.id, ...a.get(merge)], [passage.id, ...b.get(merge)]], options: choices.filter(c => c.target === targets[i] || c.target === targets[j]), kind: 'Possible reconvergence', partial: true });
    }
  }
  const pathWords = [], cycles = new Set();
  let visits = 0, truncated = false;
  function walk(id, route, count) {
    if (visits >= limit) { truncated = true; return; }
    visits++;
    if (route.has(id)) { cycles.add(id); return; }
    const p = nodes.get(id); if (!p) return;
    const total = count + wordCount(p.text);
    const links = p.links.filter(to => nodes.has(to));
    if (!links.length) { pathWords.push(total); return; }
    const next = new Set(route); next.add(id);
    for (const to of links) walk(to, next, total);
  }
  walk(story.start, new Set(), 0);
  pathWords.sort((a, b) => a - b);
  const n = pathWords.length;
  const pathStats = n ? { min: pathWords[0], median: n % 2 ? pathWords[(n-1)/2] : (pathWords[n/2-1] + pathWords[n/2])/2, max: pathWords[n-1], count: n } : null;
  return { words, choiceWords, band: lengthBand(words), nodes: passages.length, edges: passages.reduce((n, p) => n + p.links.length, 0), menus: menus.length, mergeNodes: [...incoming.values()].filter(s => s.size > 1).length, regions, pathStats, cycles: [...cycles], truncated, visits, sinks: passages.filter(p => !p.links.length).length };
}
