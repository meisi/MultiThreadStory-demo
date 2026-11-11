export const storyNodes = [
  { id: 'crossroads', x: 45, y: 251, title: 'A key at the crossroads', kicker: '01 · THE CHOICE', excerpt: '“Do you trust me?” Maya asks.', text: 'The laboratory is just beyond the trees. Maya holds out her hand. “Give me the brass key. I can get us inside.” You must decide who will carry it.', state: 'Key holder: you · Maya is with you', kind: 'choice' },
  { id: 'give', x: 345, y: 92, title: 'Give Maya the key', kicker: '02 · TRUST MAYA', excerpt: 'You place the brass key in her hand.', text: 'You place the brass key in Maya’s open hand. She closes her fingers around it and promises to open the laboratory for you.', state: 'Key holder: Maya · Access entrusted to Maya', path: 'maya' },
  { id: 'keep', x: 345, y: 410, title: 'Keep the key', kicker: '02 · KEEP CONTROL', excerpt: 'The key stays in your pocket.', text: 'You slip the brass key back into your pocket. Maya lowers her hand. She will come with you, but the decision to open the door stays yours.', state: 'Key holder: you · Access remains in your control', path: 'player' },
  { id: 'approach-maya', x: 646, y: 92, title: 'Walk beside Maya', kicker: '03 · ON THE PATH', excerpt: 'She leads you toward the laboratory.', text: 'Maya walks beside you through the trees, the key tucked into her coat. Ahead, you can hear a machine humming behind a locked door.', state: 'Key holder: Maya · Door: locked', path: 'maya' },
  { id: 'approach-player', x: 646, y: 410, title: 'Lead the way', kicker: '03 · ON THE PATH', excerpt: 'Maya follows; you carry the key.', text: 'You lead the way through the trees. The brass key presses against your leg through your pocket. Maya waits beside you as the locked laboratory comes into view.', state: 'Key holder: you · Door: locked', path: 'player' },
  { id: 'laboratory', x: 948, y: 251, title: 'The locked laboratory', kicker: '04 · MERGE POINT', excerpt: 'Two histories meet at one door.', text: '', state: 'Two incoming states · Key holder depends on history', kind: 'merge' },
  { id: 'ending-maya', x: 1250, y: 92, title: 'Maya opens the door', kicker: '05 · CONDITIONAL TEXT', excerpt: 'Trust becomes a visible consequence.', path: 'maya', kind: 'outcome' },
  { id: 'ending-player', x: 1250, y: 410, title: 'You open the door', kicker: '05 · CONDITIONAL TEXT', excerpt: 'Control stays with you.', path: 'player', kind: 'outcome' }
];
export const storyEdges = [
  ['crossroads', 'give', 'maya', 'Give the key'], ['crossroads', 'keep', 'player', 'Keep the key'],
  ['give', 'approach-maya', 'maya', 'Continue'], ['keep', 'approach-player', 'player', 'Continue'],
  ['approach-maya', 'laboratory', 'maya', 'Arrive'], ['approach-player', 'laboratory', 'player', 'Arrive'],
  ['laboratory', 'ending-maya', 'maya', 'Maya holds the key'], ['laboratory', 'ending-player', 'player', 'You hold the key']
].map(([from, to, path, label]) => ({ from, to, path, label }));
export function visibleGraph(hasVariants) {
  const nodes = storyNodes.filter(n => hasVariants || n.kind !== 'outcome');
  const ids = new Set(nodes.map(n => n.id));
  return { nodes, edges: storyEdges.filter(e => ids.has(e.from) && ids.has(e.to)) };
}
const NS = 'http://www.w3.org/2000/svg';
function svg(tag, attrs = {}, text) {
  const el = document.createElementNS(NS, tag);
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
  if (text) el.textContent = text;
  return el;
}
export function createStoryMap({ onPath, onInspectMerge }) {
  const $ = id => document.getElementById(id);
  const canvas = $('story-canvas'), layer = $('map-layer');
  let current = 'crossroads', pathFilter = 'all', result = null, passage = '', conflicts = [];
  let camera = { x: -10, y: -5, width: 1240, height: 650 };
  let visited = ['crossroads'];
  const variants = () => Boolean(result && (result.variants.maya || result.variants.player));
  function cameraUpdate() { canvas.setAttribute('viewBox', `${camera.x} ${camera.y} ${camera.width} ${camera.height}`); }
  function fit() {
    const width = variants() ? 1530 : 1230;
    camera = { x: -10, y: -5, width, height: 650 }; cameraUpdate();
    $('map-zoom-value').textContent = 'Fit';
  }
  function zoom(factor) {
    const width = Math.max(550, Math.min(2300, camera.width * factor));
    const height = width * camera.height / camera.width;
    camera.x += (camera.width - width) / 2; camera.y += (camera.height - height) / 2;
    camera.width = width; camera.height = height; cameraUpdate();
    $('map-zoom-value').textContent = Math.round((variants() ? 1530 : 1230) / width * 100) + '%';
  }
  function select(id, travel = false) {
    current = id;
    const node = storyNodes.find(n => n.id === id);
    if (node.path) { pathFilter = node.path; onPath(node.path); }
    if (travel) visited.push(id); else visited = [id];
    draw(); detail();
  }
  function draw() {
    layer.replaceChildren();
    const { nodes, edges } = visibleGraph(variants());
    const laneA = svg('rect', { x: 315, y: 53, width: 596, height: 196, rx: 22, class: 'map-lane lane-maya' });
    const laneB = svg('rect', { x: 315, y: 371, width: 596, height: 196, rx: 22, class: 'map-lane lane-player' });
    layer.append(laneA, laneB);
    layer.append(svg('text', { x: 342, y: 38, class: 'lane-label' }, 'A  /  TRUST MAYA'), svg('text', { x: 342, y: 601, class: 'lane-label' }, 'B  /  KEEP CONTROL'));
    for (const edge of edges) {
      const from = nodes.find(n => n.id === edge.from), to = nodes.find(n => n.id === edge.to);
      const x1 = from.x + 240, y1 = from.y + 62, x2 = to.x, y2 = to.y + 62;
      const dim = pathFilter !== 'all' && pathFilter !== edge.path;
      const conflict = edge.to === 'laboratory' && conflicts.some(c => c.path === edge.path) && !result;
      const active = visited.includes(edge.from) && visited.includes(edge.to);
      const line = svg('path', { d: `M ${x1} ${y1} C ${x1 + 34} ${y1}, ${x2 - 34} ${y2}, ${x2} ${y2}`, class: `story-edge ${edge.path} ${dim ? 'dim' : ''} ${conflict ? 'conflict' : ''} ${active ? 'traveled' : ''}`, 'marker-end': `url(#arrow-${conflict ? 'conflict' : edge.path})` });
      layer.append(line);
      if (edge.from === 'crossroads' || edge.from === 'laboratory') layer.append(svg('text', { x: (x1 + x2) / 2, y: (y1 + y2) / 2 - 12, 'text-anchor': 'middle', class: `edge-label ${dim ? 'dim' : ''}` }, edge.from === 'crossroads' ? edge.path === 'maya' ? 'GIVE' : 'KEEP' : edge.path === 'maya' ? 'MAYA' : 'YOU'));
    }
    if ($('show-dependencies').checked) {
      for (const [id, offset, label, color] of [['give', 0, 'Maya owns key', 'maya'], ['keep', 1, 'You own key', 'player']]) {
        const from = nodes.find(n => n.id === id), to = nodes.find(n => n.id === 'laboratory');
        const y = offset ? 631 : 15;
        layer.append(svg('path', { d: `M ${from.x + 120} ${from.y + (offset ? 124 : 0)} C ${from.x + 120} ${y}, ${to.x + 120} ${y}, ${to.x + 120} ${to.y + (offset ? 124 : 0)}`, class: `dependency-edge ${color}`, 'marker-end': `url(#arrow-${color})` }));
        layer.append(svg('text', { x: 790, y: offset ? 615 : 70, class: 'dependency-label', 'text-anchor': 'middle' }, label + ' → read at merge'));
      }
    }
    for (const node of nodes) {
      const dim = node.path && pathFilter !== 'all' && node.path !== pathFilter;
      const conflict = node.kind === 'merge' && conflicts.length && !result;
      const group = svg('g', { transform: `translate(${node.x}, ${node.y})`, class: `story-node ${node.path || 'shared'} ${node.kind || ''} ${current === node.id ? 'selected' : ''} ${dim ? 'dim' : ''} ${conflict ? 'has-conflict' : ''}`, role: 'button', tabindex: '0', 'aria-label': `${node.title}${conflict ? ', ownership conflict' : ''}`, 'aria-pressed': String(current === node.id), 'data-node': node.id });
      group.append(svg('rect', { width: 240, height: 124, rx: 12, class: 'node-card' }));
      group.append(svg('circle', { cx: 19, cy: 23, r: 4, class: 'node-status' }));
      group.append(svg('text', { x: 32, y: 27, class: 'node-kicker' }, node.kicker));
      let title = node.title, excerpt = node.excerpt;
      if (node.kind === 'merge' && result) {
        title = result.shared ? 'The laboratory · shared' : 'Separate continuations';
        excerpt = variants() ? 'Two histories, two ways through.' : 'Both histories wait outside.';
      }
      group.append(svg('text', { x: 17, y: 55, class: 'node-title' }, title));
      group.append(svg('text', { x: 17, y: 79, class: 'node-excerpt' }, excerpt));
      group.append(svg('line', { x1: 17, y1: 93, x2: 222, y2: 93, class: 'node-divider' }));
      const badge = conflict ? `${conflicts.length} ownership conflict${conflicts.length > 1 ? 's' : ''}` : node.kind === 'merge' ? result ? variants() ? 'Consequence retained' : 'Entry unresolved' : '2 incoming histories' : node.kind === 'choice' ? '2 possible choices' : node.path === 'maya' ? 'Key holder: Maya' : 'Key holder: you';
      group.append(svg('text', { x: 17, y: 111, class: 'node-badge' }, badge));
      group.addEventListener('click', () => select(node.id));
      group.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); select(node.id); layer.querySelector(`[data-node="${node.id}"]`).focus(); } });
      layer.append(group);
    }
    for (const b of document.querySelectorAll('[data-map-path]')) b.setAttribute('aria-pressed', String(b.dataset.mapPath === pathFilter));
    $('map-status').textContent = `${nodes.length} scenes · ${edges.length} connections${result ? ' · repair preview' : ''}`;
  }
  function detail() {
    const node = storyNodes.find(n => n.id === current);
    $('scene-kicker').textContent = node.kicker;
    $('scene-title').textContent = node.title;
    const owner = pathFilter === 'maya' ? 'Maya' : pathFilter === 'player' ? 'you' : 'Maya / you, depending on history';
    let text = node.text;
    if (node.kind === 'merge') text = result ? result.shared || 'These histories remain separate. Follow a continuation to read the corresponding passage.' : passage;
    if (node.kind === 'outcome') text = result?.variants[node.path] || '';
    $('scene-text').textContent = text || 'This passage is empty. Add text in the merge workbench.';
    $('scene-state').textContent = node.state || `Key holder: ${node.path === 'maya' ? 'Maya' : 'you'} · Door: open`;
    if (node.kind === 'merge') $('scene-state').textContent = `Key holder: ${owner} · ${result && !variants() ? 'Door: locked' : 'Check each incoming history'}`;
    const incoming = $('scene-incoming'); incoming.replaceChildren();
    const outgoing = $('scene-outgoing'); outgoing.replaceChildren();
    const edges = visibleGraph(variants()).edges;
    for (const edge of edges.filter(e => e.to === current)) {
      const button = document.createElement('button'); button.className = 'relation-link';
      button.textContent = '← ' + storyNodes.find(n => n.id === edge.from).title;
      button.addEventListener('click', () => select(edge.from)); incoming.append(button);
    }
    if (!incoming.children.length) incoming.textContent = 'The story begins here.';
    for (const edge of edges.filter(e => e.from === current)) {
      const button = document.createElement('button'); button.className = `journey-choice ${edge.path}`;
      const isChoice = current === 'crossroads' || current === 'laboratory';
      button.textContent = (isChoice ? edge.label : 'Continue') + ' →';
      button.addEventListener('click', () => { pathFilter = edge.path; onPath(edge.path); select(edge.to, true); }); outgoing.append(button);
    }
    if (!outgoing.children.length) {
      const note = document.createElement('p'); note.className = 'journey-end';
      note.textContent = node.kind === 'merge' ? result ? 'Both histories stop here. Entry is still unresolved.' : 'This is the proposed merge. Inspect it before continuing.' : 'End of this sample path.';
      outgoing.append(note);
    }
    const notice = $('scene-notice');
    notice.hidden = !(node.kind === 'merge');
    notice.textContent = result ? variants() ? 'The key holder controls access in each continuation.' : 'Ownership is not expressed in the shared passage.' : conflicts.length ? 'This passage assumes a key holder. Compare the incoming histories in the workbench.' : 'No sample ownership pattern matched. Review the incoming histories yourself.';
    $('open-workbench').hidden = node.kind !== 'merge';
    $('journey-progress').textContent = visited.length > 1 ? `${visited.length} scenes followed · ${pathFilter === 'maya' ? 'Trust Maya' : 'Keep control'}` : 'Read a scene, then follow a connection.';
  }
  document.querySelectorAll('[data-map-path]').forEach(button => button.addEventListener('click', () => { pathFilter = button.dataset.mapPath; if (pathFilter !== 'all') onPath(pathFilter); draw(); detail(); }));
  $('show-dependencies').addEventListener('change', draw);
  $('map-zoom-in').addEventListener('click', () => zoom(.8));
  $('map-zoom-out').addEventListener('click', () => zoom(1.25));
  $('map-fit').addEventListener('click', fit);
  $('journey-restart').addEventListener('click', () => { pathFilter = 'all'; select('crossroads'); fit(); });
  $('open-workbench').addEventListener('click', onInspectMerge);
  let drag = null;
  canvas.addEventListener('pointerdown', e => {
    if (e.target.closest('.story-node')) return;
    drag = { x: e.clientX, y: e.clientY, camera: { ...camera } }; canvas.setPointerCapture(e.pointerId); canvas.classList.add('dragging');
  });
  canvas.addEventListener('pointermove', e => {
    if (!drag) return;
    // SVG uses meet scaling, so preserve equal world units in both directions.
    const scale = Math.min(canvas.clientWidth / camera.width, canvas.clientHeight / camera.height);
    camera.x = drag.camera.x - (e.clientX - drag.x) / scale; camera.y = drag.camera.y - (e.clientY - drag.y) / scale; cameraUpdate();
  });
  const endDrag = () => { drag = null; canvas.classList.remove('dragging'); };
  canvas.addEventListener('pointerup', endDrag); canvas.addEventListener('pointercancel', endDrag);
  fit();
  return {
    update(state) {
      const oldVariants = variants(); ({ result, passage, conflicts } = state);
      if (!variants() && current.startsWith('ending-')) current = 'laboratory';
      if (oldVariants !== variants()) fit();
      draw(); detail();
    },
    setPath(path) { pathFilter = path; draw(); detail(); },
    reset() { $('show-dependencies').checked = false; current = 'crossroads'; pathFilter = 'all'; visited = ['crossroads']; fit(); draw(); detail(); }
  };
}
