/**
 * Browser-safe static Twine (Twine2 HTML / Twee3) M1 analyzer.
 * Never executes downloaded game code or <script> tags.
 */

const SPECIAL_PASSAGES = new Set([
  'storyinit', 'storyinterface', 'storycaption', 'storymenu', 'storytitle',
  'storydata', 'storyauthor', 'passageready', 'passagedone', 'passageheader',
  'passagefooter', 'storybanner', 'storydisplaytitle', 'storysubtitle',
  'storysettings', 'storyshare', 'storyincludes',
]);

const SKIP_TAGS = new Set(['script', 'stylesheet', 'widget', 'twee2-ignore', 'twine.image']);

const META_RE = /^(?:about|credits?|help|instructions?|settings?|options?|restart|start\s+over|main\s+menu|inventory|stats|status|achievements?|(?:content|trigger)\s+warnings?|acknowledgements?|author\s+notes?|save|load|journal|glossary|map|contents?)$/i;
const CUSTOMIZATION_VAR_RE = /(?:name|pronoun|gender|sex|hair|eye|skin|height|appearance|outfit|clothes|colou?r|avatar|portrait|nickname|surname|font|theme|text_?size|sound|music|volume|difficulty)/i;
const INPUT_WIDGET_RE = /(?:<<\s*(?:textbox|radiobutton|checkbox|cycle|listbox|numberbox)\b|\((?:input-box|cycle-link|dropdown)\s*:)/i;
const CHAPBOOK_KEYWORDS = new Set([
  'if', 'unless', 'else', 'and', 'or', 'not', 'true', 'false', 'null',
  'undefined', 'is', 'in', 'contains', 'visits', 'turns', 'random',
]);

function decodeEntities(str) {
  return String(str)
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function parseAttrs(attrStr) {
  const out = {};
  for (const m of attrStr.matchAll(/(\w[\w-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
    out[m[1].toLowerCase()] = decodeEntities(m[2] ?? m[3] ?? '');
  }
  return out;
}

export function parseTwineInput(rawText) {
  const text = String(rawText || '').trim();
  if (!text) throw new Error('Input is empty.');

  // Twee 3 format: starts with ":: PassageName"
  if (/^::\s+\S/m.test(text) && !/<tw-passagedata\b/i.test(text)) {
    const passages = [];
    let current = null;
    for (const line of text.split(/\r?\n/)) {
      const m = line.match(/^::\s+([^\[\{]+?)(?:\s*\[([^\]]*)\])?(?:\s*\{[^}]*\})?\s*$/);
      if (m) {
        if (current) passages.push(current);
        current = {
          name: m[1].trim(),
          pid: String(passages.length + 1),
          tags: (m[2] || '').split(/\s+/).filter(Boolean),
          lines: [],
        };
      } else if (current) {
        current.lines.push(line);
      }
    }
    if (current) passages.push(current);
    const filtered = passages
      .filter(p => !SPECIAL_PASSAGES.has(p.name.toLowerCase()) && !p.tags.some(t => SKIP_TAGS.has(t.toLowerCase())))
      .map(p => ({ name: p.name, pid: p.pid, tags: p.tags, source: p.lines.join('\n') }));
    if (!filtered.length) throw new Error('No narrative passages found in Twee input.');
    const start = filtered.find(p => p.tags.some(t => t.toLowerCase() === 'start'))?.name
      || filtered.find(p => /^(?:Start|start|Intro|Introduction|Opening)$/.test(p.name))?.name
      || filtered[0].name;
    return { title: 'Imported Twee Story', format: 'SugarCube', start, passages: filtered };
  }

  // Twine 2 HTML (<tw-storydata> / <tw-passagedata>)
  const storyMatch = text.match(/<tw-storydata\b([^>]*)>/i);
  const info = storyMatch ? parseAttrs(storyMatch[1]) : {};
  const passages = [];
  for (const m of text.matchAll(/<tw-passagedata\b([^>]*)>([\s\S]*?)<\/tw-passagedata>/gi)) {
    const attrs = parseAttrs(m[1]);
    const tags = (attrs.tags || '').split(/\s+/).filter(Boolean);
    const name = attrs.name || attrs.tiddler || '';
    if (!name || SPECIAL_PASSAGES.has(name.toLowerCase()) || tags.some(t => SKIP_TAGS.has(t.toLowerCase()))) continue;
    passages.push({ name, pid: attrs.pid || '', tags, source: decodeEntities(m[2]) });
  }
  if (!passages.length) throw new Error('No <tw-passagedata> or Twee ":: Passage" blocks found.');
  const byPid = new Map(passages.filter(p => p.pid).map(p => [p.pid, p.name]));
  const start = byPid.get(info.startnode || '')
    || passages.find(p => p.tags.some(t => t.toLowerCase() === 'start'))?.name
    || passages.find(p => /^(?:Start|start|Intro|Introduction|Opening)$/.test(p.name))?.name
    || passages[0].name;
  return { title: info.name || 'Imported Twine Story', format: info.format || 'SugarCube', start, passages };
}

function extractQuoted(str) {
  const out = [];
  for (const m of String(str).matchAll(/"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'/g)) {
    out.push((m[1] ?? m[2]).replace(/\\(['"\\])/g, '$1'));
  }
  return out;
}

function extractSetters(snippet) {
  const out = [];
  for (const m of snippet.matchAll(/\$([A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*)\s*(to|=|\+=|-=|\*=|\/=)\s*([^;\n,)]+)/gi)) {
    out.push([m[1], m[2].toLowerCase(), m[3].replace(/\s+/g, ' ').trim()]);
  }
  return out;
}

function extractPassageDetails(source, format, aliases) {
  const options = [];
  const passageSets = [];
  const condReads = [];
  const displayReads = [];
  const historyReads = [];
  const localLimitReasons = [];

  if (/\b(?:either|random)\s*\(/i.test(source) && /\[\[[\s\S]*?[$_]/.test(source)) {
    localLimitReasons.push('dynamic_target');
  }
  if (/<<\s*(?:script|run)\b|\[JavaScript\]|State\.variables/i.test(source)) {
    localLimitReasons.push('js_macro');
  }

  // SugarCube link containers: <<link/button/choice>>...<</link>> (for link setters only; targets extracted uniformly below)
  const scLinkSpans = [];
  const scSettersAtGotoOffset = new Map();
  for (const m of source.matchAll(/<<\s*(link|button|choice)\b([\s\S]*?)>>([\s\S]*?)<<\s*\/\1\s*>>/gi)) {
    scLinkSpans.push([m.index, m.index + m[0].length]);
    const body = m[3];
    const setters = [];
    for (const sm of body.matchAll(/<<\s*set\b([\s\S]*?)>>/gi)) setters.push(...extractSetters(sm[1]));
    const gm = body.match(/<<\s*goto\s+(?:"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)')\s*>>/i);
    const headerQuoted = extractQuoted(m[2]);
    if (gm) {
      scSettersAtGotoOffset.set(m.index + m[0].indexOf(gm[0]), setters);
    } else if (headerQuoted.length >= 2) {
      options.push({
        target: aliases.get(headerQuoted[1]) || headerQuoted[1],
        label: headerQuoted[0],
        syntax: m[1].toLowerCase(),
        offset: m.index,
        linkSetters: setters,
      });
    }
  }

  // Harlowe (link: ...)[...] hooks
  const hHookSpans = [];
  for (const m of source.matchAll(/\((link|link-reveal|link-goto|link-reveal-goto|click)\s*:([^)]*)\)\s*\[([\s\S]*?)\]/gi)) {
    hHookSpans.push([m.index, m.index + m[0].length]);
    const argsQ = extractQuoted(m[2]);
    const hook = m[3];
    const setters = [];
    for (const sm of hook.matchAll(/\((?:set|put)\s*:([^)]*)\)/gi)) setters.push(...extractSetters(sm[1]));
    const gm = hook.match(/\((?:goto|go-to)\s*:\s*(?:"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)')\s*\)/i);
    const target = m[1].toLowerCase().endsWith('goto') ? argsQ[argsQ.length - 1] : (gm?.[1] ?? gm?.[2]);
    if (target) {
      options.push({
        target: aliases.get(target) || target,
        label: argsQ[0] || target,
        syntax: m[1].toLowerCase(),
        offset: m.index,
        linkSetters: setters,
      });
    }
  }

  // Bracket links [[label->target][setter]]
  const setSpans = [];
  for (const m of source.matchAll(/\[\[([\s\S]*?)\]\]/g)) {
    const inside = m[1];
    const parts = inside.split('][');
    const nav = parts[0];
    let label = nav, target = nav;
    if (nav.includes('->')) [label, target] = nav.split('->').map(s => s.trim());
    else if (nav.includes('<-')) [target, label] = nav.split('<-').map(s => s.trim());
    else if (nav.includes('|')) [label, target] = nav.split('|').map(s => s.trim());
    target = target.trim(); label = label.trim();
    const setters = parts[1] ? extractSetters(parts[1]) : [];
    if (parts[1]) setSpans.push([m.index, m.index + m[0].length]);
    if (/^(?:https?:|mailto:|ftp:|\/\/|javascript:)/i.test(target)) continue;
    options.push({
      target: aliases.get(target) || target,
      label,
      syntax: 'bracket',
      offset: m.index,
      linkSetters: setters,
    });
  }

  // Passage-level sets
  const inLinkSpan = idx => scLinkSpans.some(([s, e]) => idx >= s && idx <= e) || hHookSpans.some(([s, e]) => idx >= s && idx <= e);

  // Uniform SugarCube <<goto "Target">> / self-closing <<link "L" "T">> and Harlowe (goto:/link-goto:)
  for (const m of source.matchAll(/<<\s*(goto|link|button|choice)\s+([^>]+?)>>/gi)) {
    const tag = m[1].toLowerCase();
    const qs = extractQuoted(m[2]);
    if (tag !== 'goto' && inLinkSpan(m.index)) continue;
    const target = tag === 'goto' ? qs[0] : (qs.length >= 2 ? qs[1] : null);
    if (target && !/^(?:https?:|mailto:|ftp:|\/\/|javascript:)/i.test(target)) {
      options.push({
        target: aliases.get(target) || target,
        label: qs[0] || target,
        syntax: tag,
        offset: m.index,
        linkSetters: scSettersAtGotoOffset.get(m.index) || [],
      });
    }
  }
  for (const m of source.matchAll(/\((goto|go-to|link-goto|link-reveal-goto)\s*:([^)]*)\)/gi)) {
    if (inLinkSpan(m.index)) continue;
    const qs = extractQuoted(m[2]);
    const target = qs.length ? qs[qs.length - 1] : null;
    if (target && !/^(?:https?:|mailto:|ftp:|\/\/|javascript:)/i.test(target)) {
      options.push({ target: aliases.get(target) || target, label: qs[0] || target, syntax: m[1].toLowerCase(), offset: m.index, linkSetters: [] });
    }
  }
  for (const m of source.matchAll(/<<\s*set\b([\s\S]*?)>>/gi)) {
    setSpans.push([m.index, m.index + m[0].length]);
    if (!inLinkSpan(m.index)) {
      for (const [v, op, rhs] of extractSetters(m[1])) passageSets.push({ var: v, op, rhs, offset: m.index });
    }
  }
  for (const m of source.matchAll(/\((?:set|put)\s*:([^)]*)\)/gi)) {
    setSpans.push([m.index, m.index + m[0].length]);
    if (!inLinkSpan(m.index)) {
      for (const [v, op, rhs] of extractSetters(m[1])) passageSets.push({ var: v, op, rhs, offset: m.index });
    }
  }

  // Condition reads
  const condSpans = [];
  for (const m of source.matchAll(/<<\s*(?:if|unless|elseif|switch)\b([\s\S]*?)>>/gi)) {
    condSpans.push([m.index, m.index + m[0].length]);
    for (const vm of m[1].matchAll(/\$([A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*)/g)) condReads.push({ var: vm[1], offset: m.index });
  }
  for (const m of source.matchAll(/\((?:if|unless|else-if|cond|when)\s*:([^)]*)\)/gi)) {
    condSpans.push([m.index, m.index + m[0].length]);
    for (const vm of m[1].matchAll(/\$([A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*)/g)) condReads.push({ var: vm[1], offset: m.index });
  }

  // Display reads ($var outside sets & conditions)
  for (const vm of source.matchAll(/\$([A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*)/g)) {
    const idx = vm.index;
    if (setSpans.some(([s, e]) => idx >= s && idx <= e) || condSpans.some(([s, e]) => idx >= s && idx <= e)) continue;
    displayReads.push({ var: vm[1], offset: idx });
  }

  // History reads
  for (const hm of source.matchAll(/(?:\b(?:visited|hasVisited|lastVisited)\s*\(([^)]*)\)|\(\s*(?:history|visited)\s*:([^)]*)\))/gi)) {
    const arg = hm[1] ?? hm[2] ?? '';
    for (const qn of extractQuoted(arg)) {
      historyReads.push({ passage: aliases.get(qn) || qn, offset: hm.index });
    }
  }

  // Chapbook vars + [if ...] + {var}
  if (format.toLowerCase() === 'chapbook') {
    const sep = source.match(/^--\s*$/m);
    const varsPart = sep ? source.slice(0, sep.index) : '';
    const bodyPart = sep ? source.slice(sep.index + sep[0].length) : source;
    for (const vm of varsPart.matchAll(/^([A-Za-z_][\w.]*)\s*:\s*(.+)$/gm)) {
      passageSets.push({ var: vm[1], op: '=', rhs: vm[2].replace(/\s+/g, ' ').trim(), offset: vm.index });
    }
    for (const cm of bodyPart.matchAll(/^\[(?:if|unless)\s+([^\]]+)\]\s*$/gmi)) {
      const cleaned = cm[1].replace(/(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')/g, ' ');
      for (const idm of cleaned.matchAll(/\b([A-Za-z_][\w.]*)\b/g)) {
        if (!CHAPBOOK_KEYWORDS.has(idm[1].toLowerCase())) condReads.push({ var: idm[1], offset: cm.index });
      }
    }
    for (const im of bodyPart.matchAll(/\{([A-Za-z_][\w.]*)\}/g)) {
      if (!CHAPBOOK_KEYWORDS.has(im[1].toLowerCase())) displayReads.push({ var: im[1], offset: im.index });
    }
  }

  return {
    options,
    passageSets,
    condReads,
    displayReads,
    historyReads,
    hasInputWidget: INPUT_WIDGET_RE.test(source),
    localLimitReasons,
  };
}

function bfsDistances(adj, start, limit, blocked = new Set()) {
  const dist = new Map([[start, 0]]);
  const q = [start];
  for (let i = 0; i < q.length; i++) {
    const u = q[i];
    const du = dist.get(u);
    if (du >= limit) continue;
    for (const v of [...(adj.get(u) || [])].sort()) {
      if (blocked.has(v) || dist.has(v)) continue;
      dist.set(v, du + 1);
      q.push(v);
    }
  }
  return dist;
}

export function analyzeTwineM1(rawText, { D = 10, K = 25 } = {}) {
  const parsed = parseTwineInput(rawText);
  const aliases = new Map();
  for (const p of parsed.passages) {
    if (p.name === parsed.start) aliases.set(p.name, 'start');
    else if (p.name === 'start') aliases.set(p.name, 'source:start');
    else aliases.set(p.name, p.name);
  }

  const byAlias = new Map();
  for (const p of parsed.passages) {
    const id = aliases.get(p.name);
    byAlias.set(id, { ...p, id, details: extractPassageDetails(p.source, parsed.format, aliases) });
  }

  // Build static start-reachable graph
  const fullAdj = new Map([...byAlias.keys()].map(id => [id, new Set()]));
  for (const [id, p] of byAlias) {
    for (const o of p.details.options) {
      if (byAlias.has(o.target)) fullAdj.get(id).add(o.target);
    }
  }
  const reachDist = bfsDistances(fullAdj, 'start', 10000);
  const reach = new Set(reachDist.keys());
  const adj = new Map([...reach].map(id => [id, new Set([...fullAdj.get(id)].filter(t => reach.has(t)))]));

  const allCondVars = new Set();
  const allDispVars = new Set();
  for (const id of reach) {
    const d = byAlias.get(id).details;
    for (const r of d.condReads) allCondVars.add(r.var);
    for (const r of d.displayReads) allDispVars.add(r.var);
  }

  const choicePoints = [];
  const deadStates = [];

  for (const u of [...reach].sort()) {
    const d = byAlias.get(u).details;
    const opts = d.options.filter(o => reach.has(o.target));
    const sigs = new Set(opts.map(o => `${o.target}::${o.linkSetters.map(s => s.join(' ')).sort().join(';')}`));
    if (opts.length < 2 || sigs.size < 2) continue;

    const rem = opts.filter(o => !META_RE.test(o.target.trim()) && !META_RE.test(o.label.trim()));
    const distinctTargets = [...new Set(rem.map(o => o.target))].sort();

    let role, mergePassage = null, mergeDistance = null;
    if (rem.length < 2) {
      role = 'interface_meta';
    } else if (distinctTargets.length === 1) {
      role = 'same_target_state';
      mergePassage = distinctTargets[0];
      mergeDistance = 1;
    } else if (distinctTargets.every(t => bfsDistances(adj, t, D).has(u))) {
      role = 'exploration_return';
      mergePassage = u;
    } else {
      const dists = distinctTargets.map(t => bfsDistances(adj, t, D, new Set([u])));
      const common = [...dists[0].keys()].filter(n => dists.every(m => m.has(n)));
      if (common.length) {
        role = 'converging';
        common.sort((a, b) => {
          const ma = Math.max(...dists.map(m => m.get(a))), mb = Math.max(...dists.map(m => m.get(b)));
          if (ma !== mb) return ma - mb;
          const sa = dists.reduce((s, m) => s + m.get(a), 0), sb = dists.reduce((s, m) => s + m.get(b), 0);
          return sa !== sb ? sa - sb : a.localeCompare(b);
        });
        mergePassage = common[0];
        mergeDistance = 1 + Math.max(...dists.map(m => m.get(mergePassage)));
      } else {
        role = 'diverging';
      }
    }

    const diffVarEvidence = [];
    const diffVars = new Set();
    let optRegions = [];
    let exclRegions = [];

    if (rem.length >= 2 && role !== 'interface_meta') {
      const blocked = new Set([u]);
      if (mergePassage && mergePassage !== u) blocked.add(mergePassage);
      optRegions = rem.map(o => new Set(bfsDistances(adj, o.target, D, blocked).keys()));
      exclRegions = optRegions.map((reg, idx) => {
        const others = new Set();
        optRegions.forEach((r, j) => { if (j !== idx) r.forEach(x => others.add(x)); });
        return new Set([...reg].filter(x => !others.has(x)));
      });

      const varPerOpt = rem.map((o, idx) => {
        const map = new Map();
        const addSet = (v, op, rhs, atPassage) => {
          if (!map.has(v)) map.set(v, []);
          map.get(v).push({ op, rhs, atPassage, optionLabel: o.label, optionTarget: o.target });
        };
        for (const [v, op, rhs] of o.linkSetters) addSet(v, op, rhs, u);
        for (const node of exclRegions[idx]) {
          for (const ps of byAlias.get(node).details.passageSets) addSet(ps.var, ps.op, ps.rhs, node);
        }
        return map;
      });

      const allVars = new Set(varPerOpt.flatMap(m => [...m.keys()]));
      for (const v of [...allVars].sort()) {
        const sigSet = new Set(varPerOpt.map(m => (m.get(v) || []).map(x => `${x.op} ${x.rhs}`).sort().join(';')));
        if (sigSet.size >= 2) {
          diffVars.add(v);
          const sets = varPerOpt.flatMap(m => (m.get(v) || []).map(x => ({ variable: v, ...x })));
          diffVarEvidence.push({ variable: v, sets });
        }
      }

      if (diffVars.size && [...diffVars].every(v => CUSTOMIZATION_VAR_RE.test(v))) {
        role = 'customization';
      } else if (d.hasInputWidget && ![...diffVars].some(v => !CUSTOMIZATION_VAR_RE.test(v))) {
        role = 'customization';
      }
    }

    let consequenceLabel = 'none_detected';
    let persistenceDistance = null;
    const readHits = [];
    const postMerge = mergePassage ? bfsDistances(adj, mergePassage, K) : new Map();

    if (role !== 'interface_meta') {
      const allExcl = new Set(exclRegions.flatMap(s => [...s]));
      const targetOrExcl = new Set([...allExcl, ...rem.map(o => o.target)]);

      for (const [node, dist] of postMerge) {
        const det = byAlias.get(node).details;
        for (const r of det.condReads) {
          if (diffVars.has(r.var)) readHits.push({ kind: 'condition_after_merge', variable: r.var, passage: node, distance: dist });
        }
        for (const r of det.historyReads) {
          if (targetOrExcl.has(r.passage)) readHits.push({ kind: 'history_after_merge', target: r.passage, passage: node, distance: dist });
        }
      }

      const statePersist = readHits.filter(h => h.kind === 'condition_after_merge');
      const histPersist = readHits.filter(h => h.kind === 'history_after_merge');
      const preMergeCond = [...allExcl].filter(n => byAlias.get(n).details.condReads.some(r => diffVars.has(r.var)));

      if (statePersist.length) {
        consequenceLabel = 'state_persists_after_merge';
        persistenceDistance = Math.min(...statePersist.map(h => h.distance));
      } else if (histPersist.length) {
        consequenceLabel = 'history_read_after_merge';
        persistenceDistance = Math.min(...histPersist.map(h => h.distance));
      } else if (preMergeCond.length) {
        consequenceLabel = 'state_read_before_merge_only';
        for (const n of preMergeCond) readHits.push({ kind: 'condition_before_merge', passage: n, distance: null });
      } else if ([...diffVars].some(v => allCondVars.has(v))) {
        consequenceLabel = 'state_read_beyond_bound';
      } else if ([...diffVars].some(v => allDispVars.has(v))) {
        consequenceLabel = 'display_only';
      } else if (diffVars.size) {
        consequenceLabel = 'state_set_never_read';
        for (const ev of diffVarEvidence) {
          for (const s of ev.sets) deadStates.push({ choicePassage: u, setPassage: s.atPassage, variable: ev.variable, op: s.op, rhs: s.rhs });
        }
      } else if (role === 'diverging') {
        consequenceLabel = 'structural_divergence';
      }
    }

    const localScope = new Set([u, ...optRegions.flatMap(s => [...s]), ...postMerge.keys()]);
    const coverageReasons = [...new Set([...localScope].flatMap(n => byAlias.get(n)?.details.localLimitReasons || []))].sort();
    choicePoints.push({
      passage: u,
      role,
      consequenceLabel,
      persistenceDistance,
      mergePassage,
      mergeDistance,
      optionCount: opts.length,
      diffVars: [...diffVars],
      evidenceTrail: { sets: diffVarEvidence, reads: readHits },
      coverage: coverageReasons.length ? 'limited_local' : 'analyzable',
      coverageReasons,
    });
  }

  // Shortest distance to nearest sink for posNorm
  const revAdj = new Map([...reach].map(id => [id, new Set()]));
  const sinks = [];
  for (const u of reach) {
    const tos = adj.get(u);
    if (!tos || !tos.size) sinks.push(u);
    else for (const v of tos) revAdj.get(v).add(u);
  }
  const distToEnding = new Map(sinks.map(s => [s, 0]));
  const qEnd = [...sinks].sort();
  for (let i = 0; i < qEnd.length; i++) {
    const v = qEnd[i];
    for (const u of [...revAdj.get(v)].sort()) {
      if (!distToEnding.has(u)) {
        distToEnding.set(u, distToEnding.get(v) + 1);
        qEnd.push(u);
      }
    }
  }
  for (const cp of choicePoints) {
    const dStart = reachDist.get(cp.passage) ?? 0;
    const dEnd = distToEnding.has(cp.passage) ? distToEnding.get(cp.passage) : null;
    cp.depthFromStart = dStart;
    cp.distToEnding = dEnd;
    cp.posNorm = dEnd === null ? null : (dStart + dEnd === 0 ? 0 : dStart / (dStart + dEnd));
  }

  const nodes = [...reach].sort().map(id => {
    const cp = choicePoints.find(c => c.passage === id);
    return { id, depth: reachDist.get(id), role: cp?.role || null, consequenceLabel: cp?.consequenceLabel || null };
  });
  const edges = [];
  for (const u of [...reach].sort()) {
    for (const v of [...adj.get(u)].sort()) edges.push([u, v]);
  }

  const rejoinOrSame = choicePoints.filter(c => ['converging', 'exploration_return', 'same_target_state'].includes(c.role));
  const persistingCount = rejoinOrSame.filter(c => ['state_persists_after_merge', 'history_read_after_merge'].includes(c.consequenceLabel)).length;
  const analyzableCps = choicePoints.filter(c => c.coverage === 'analyzable');
  const workStats = computeWorkStats(analyzableCps.length ? analyzableCps : choicePoints, choicePoints, adj);
  return {
    title: parsed.title,
    format: parsed.format,
    start: 'start',
    reachablePassages: reach.size,
    choicePointCount: choicePoints.length,
    analyzableCount: analyzableCps.length,
    persistingAmongRejoinOrSame: rejoinOrSame.length ? persistingCount / rejoinOrSame.length : 0,
    workStats,
    choicePoints,
    deadStates,
    graph: { nodes, edges },
  };
}

function medianOf(arr) {
  if (!arr.length) return null;
  const s = [...arr].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[m] : 0.5 * (s[m - 1] + s[m]);
}

function computeWorkStats(primaryCps, allCps, adj) {
  const persDists = primaryCps
    .filter(c => c.consequenceLabel === 'state_persists_after_merge' && c.persistenceDistance !== null)
    .map(c => c.persistenceDistance);
  const medianReadDelay = medianOf(persDists);
  const shareReadsLe3 = persDists.length ? persDists.filter(d => d <= 3).length / persDists.length : null;

  const withPos = primaryCps.filter(c => c.posNorm !== null);
  const quintiles = [0, 1, 2, 3, 4].map(q => {
    const lo = q * 0.2, hi = (q + 1) * 0.2;
    const sub = withPos.filter(c => (q === 4 ? c.posNorm >= lo && c.posNorm <= hi : c.posNorm >= lo && c.posNorm < hi));
    return {
      quintile: `Q${q + 1}`,
      count: sub.length,
      explorationShare: sub.length ? sub.filter(c => c.role === 'exploration_return').length / sub.length : null,
    };
  });
  const q1 = quintiles[0].explorationShare, q5 = quintiles[4].explorationShare;
  const positionAsymmetry = q1 !== null && q5 !== null ? q1 - q5 : null;

  const conv = primaryCps.filter(c => c.role === 'converging' && c.mergeDistance !== null);
  const cosmeticBranchingRate = conv.length
    ? conv.filter(c => c.mergeDistance <= 3 && ['none_detected', 'display_only'].includes(c.consequenceLabel)).length / conv.length
    : null;

  const stateSetting = primaryCps.filter(c => c.diffVars.length > 0);
  const deadStateRate = stateSetting.length
    ? stateSetting.filter(c => c.consequenceLabel === 'state_set_never_read').length / stateSetting.length
    : null;

  const nAll = allCps.length;
  const stateSettingAll = allCps.filter(c => c.diffVars.length > 0);
  const rejoinAll = allCps.filter(c => ['converging', 'exploration_return', 'same_target_state'].includes(c.role));
  const roleByPassage = new Map(allCps.map(c => [c.passage, c.role]));
  const bigramCounts = new Map();
  for (const [u, tos] of adj) {
    const r1 = roleByPassage.get(u);
    if (!r1) continue;
    for (const v of tos) {
      const r2 = roleByPassage.get(v);
      if (!r2) continue;
      const k = `${r1} -> ${r2}`;
      bigramCounts.set(k, (bigramCounts.get(k) || 0) + 1);
    }
  }
  const topRoleBigrams = [...bigramCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([motif, count]) => ({ motif, count }));

  return {
    medianReadDelay,
    shareReadsLe3,
    positionAsymmetry,
    cosmeticBranchingRate,
    deadStateRate,
    explorationRate: nAll ? allCps.filter(c => c.role === 'exploration_return').length / nAll : 0,
    persistenceRate: rejoinAll.length ? rejoinAll.filter(c => ['state_persists_after_merge', 'history_read_after_merge'].includes(c.consequenceLabel)).length / rejoinAll.length : 0,
    analyzableRate: nAll ? allCps.filter(c => c.coverage === 'analyzable').length / nAll : 0,
    deadStateRateAll: stateSettingAll.length ? stateSettingAll.filter(c => c.consequenceLabel === 'state_set_never_read').length / stateSettingAll.length : 0,
    roleSharesByQuintile: quintiles,
    topRoleBigrams,
  };
}

export function percentileInDistribution(val, distValues) {
  if (val === null || val === undefined || !distValues.length) return null;
  let less = 0, eq = 0;
  for (const x of distValues) {
    if (x < val) less++;
    else if (x === val) eq++;
  }
  return 100 * (less + 0.5 * eq) / distValues.length;
}

export function computeCorpusComparison(analysis, patternsDoc, worksDoc, excludeWorkId = null) {
  const ws = analysis.workStats;
  const rows = [];
  const patterns = patternsDoc?.patterns || [];
  const byId = new Map(patterns.map(p => [p.id, p]));
  const totalWorks = (worksDoc?.works || []).filter(w => w.work_id !== excludeWorkId).length || 35;

  const addRow = (id, label, storyVal, distMap, pat, matchingFn, meta = {}) => {
    const entries = Object.entries(distMap || {}).filter(([wid]) => wid !== excludeWorkId).map(([, v]) => v).filter(v => v !== null && v !== undefined);
    const pct = storyVal === null || storyVal === undefined || !entries.length ? null : percentileInDistribution(storyVal, entries);
    const excluded = pat?.n_works_excluded ?? Math.max(0, totalWorks - entries.length);
    rows.push({
      id,
      label,
      storyValue: storyVal,
      percentile: pct,
      corpusN: entries.length,
      corpusTotal: totalWorks,
      corpusExcluded: excluded,
      denominator: meta.denominator || '',
      bound: meta.bound || '',
      corpusValues: entries,
      replicationLabel: pat?.replication_label || 'descriptive_only',
      caveat: pat?.scope_caveat || pat?.caveat || '',
      matchingPassages: analysis.choicePoints.filter(matchingFn).map(c => c.passage),
    });
  };

  // P1 descriptive median read delay (primary)
  const p1 = byId.get('P1_read_delay');
  const p1ByWork = Object.fromEntries(
    Object.entries(p1?.extra?.descriptive_primary?.by_work || {}).map(([wid, d]) => [wid, d.median])
  );
  addRow(
    'P1_read_delay',
    'Median post-merge read delay (steps)',
    ws.medianReadDelay,
    p1ByWork,
    p1,
    c => c.consequenceLabel === 'state_persists_after_merge',
    { denominator: 'Choices with a post-merge state read (analyzable)', bound: 'K ≤ 25 steps after merge' },
  );

  const p2 = byId.get('P2_position_profile');
  addRow(
    'P2_position_profile',
    'Early vs. late exploration asymmetry (Q1 - Q5)',
    ws.positionAsymmetry,
    p2?.work_values,
    p2,
    c => c.role === 'exploration_return',
    { denominator: 'Works with choice points in both Q1 and Q5', bound: 'Return within D ≤ 10 steps' },
  );

  const p4 = byId.get('P4_cosmetic_branching');
  addRow(
    'P4_cosmetic_branching',
    'Cosmetic short-rejoin rate (merge <= 3)',
    ws.cosmeticBranchingRate,
    p4?.work_values,
    p4,
    c => c.role === 'converging' && c.mergeDistance !== null && c.mergeDistance <= 3 && ['none_detected', 'display_only'].includes(c.consequenceLabel),
    { denominator: 'Converging choices that rejoin within 3 steps', bound: 'Merge ≤ 3; no read within K ≤ 25' },
  );

  const p5 = byId.get('P5_dead_state_rate');
  addRow(
    'P5_dead_state_rate',
    'Dead-state rate (state_set_never_read)',
    ws.deadStateRate,
    p5?.work_values,
    p5,
    c => c.consequenceLabel === 'state_set_never_read',
    { denominator: 'Choices setting differentiating state variables', bound: 'No read detected in reachable graph' },
  );

  // Work-level exploration & persistence rates from works.json
  const worksList = (worksDoc?.works || []).filter(w => w.work_id !== excludeWorkId);
  const expMap = Object.fromEntries(worksList.map(w => [w.work_id, w.exploration_rate]));
  const persMap = Object.fromEntries(worksList.map(w => [w.work_id, w.persistence_rate]));
  addRow(
    'W_exploration_rate',
    'Exploration-return choice share',
    ws.explorationRate,
    expMap,
    { replication_label: 'descriptive_only', n_works_excluded: 0, caveat: 'Share of all choice points that return to the choice passage within D=10.' },
    c => c.role === 'exploration_return',
    { denominator: 'All choice points in work', bound: 'Return within D ≤ 10 steps' },
  );
  addRow(
    'W_persistence_rate',
    'Post-merge persistence share',
    ws.persistenceRate,
    persMap,
    { replication_label: 'descriptive_only', n_works_excluded: 0, caveat: 'Share of converging/return/same-target choices with downstream state or history read within K=25.' },
    c => ['state_persists_after_merge', 'history_read_after_merge'].includes(c.consequenceLabel),
    { denominator: 'Converging, return, and same-target choices', bound: 'Read within K ≤ 25 steps after merge' },
  );

  return rows;
}
