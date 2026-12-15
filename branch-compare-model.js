/**
 * Standalone No-Code Branch Comparison Pilot Model (browser & Node ESM).
 * Reuses parseTwineInput and analyzeTwineM1 from ./twine-m1-model.js without
 * modifying any frozen M1/M2/nl-v3 files. Static analysis only; never executes story code.
 */
import { parseTwineInput, analyzeTwineM1 } from './twine-m1-model.js';

export const MODEL_VERSION = 'branch-compare-model-1.2';

export const VERDICT = {
  CONFIRMED: 'confirmed',
  REFUTED: 'refuted',
  TEXT_ONLY: 'text_only',
  INSUFFICIENT: 'insufficient_evidence',
};

export const DEMO_SEQUENCE_IDS = [
  'persistent_original',
  'persistent_reset_control',
  'branching_outcome_changed',
];

export const PILOT_CASES = [
  {
    id: 'persistent_original',
    title: '① 原版：KeepKey / TrustMaya → Hall → Vault',
    shortLabel: '① 原版 (Original)',
    demoStep: 1,
    pairId: 'persistent_reset_control',
    pairRole: 'original',
    description: '复用现有 Persistent state 示例。TrustMaya 与 KeepKey 分别写入 $trust=true / false，Hall 无覆盖，Vault 条件读取 $trust：条件文字不同，但两个分支均无导航选项差异。',
    defaultHypothesis: { choicePassage: 'start', optionA: 'TrustMaya', optionB: 'KeepKey', variable: 'trust', maxStepsK: 25, targetAspect: 'variable_condition_option' },
    expected: {
      differs_at_merge: VERDICT.CONFIRMED,
      read_after_merge: VERDICT.CONFIRMED,
      changes_visible_text: VERDICT.CONFIRMED,
      changes_navigation_options: VERDICT.REFUTED,
      changes_reachable_outcome: VERDICT.TEXT_ONLY,
      rationale: '到达 Hall 时 $trust 分别为 true/false；Vault 读取 $trust（距汇合 1 步）；条件文字不同，导航选项相同。',
    },
    source: `:: Start [start]
You meet Maya outside the locked archive.
[[Trust Maya with the key->TrustMaya]]
[[Keep the key yourself->KeepKey]]

:: TrustMaya
<<set $trust to true>>
Maya slips the brass key into her coat pocket and leads the way.
[[Walk to the archive hall->Hall]]

:: KeepKey
<<set $trust to false>>
You keep the brass key in your palm; Maya follows a step behind.
[[Walk to the archive hall->Hall]]

:: Hall
The corridor opens into the archive hall.
[[Read the guest log->GuestLog]]
[[Approach the inner vault->Vault]]

:: GuestLog
Only the night archivist signed in.
[[Return to the hall->Hall]]

:: Vault
<<if $trust>>Maya unlocks the inner drawer and shares the ledger.<<else>>You unlock the door alone; Maya watches from the doorway.<</if>>`,
  },
  {
    id: 'persistent_reset_control',
    title: '② 汇合重置版：Hall 第 1 行加入 $trust 重置',
    shortLabel: '② 汇合重置版 (Reset)',
    demoStep: 2,
    pairId: 'persistent_original',
    pairRole: 'control',
    description: '独立合成对照版：仅在共享汇合段落 Hall 第 1 行加入 <<set $trust to false>>，其余可见文本与原版完全一致。两条路径进入 Vault 时 $trust 均为 false，条件文字与导航选项均相同。',
    defaultHypothesis: { choicePassage: 'start', optionA: 'TrustMaya', optionB: 'KeepKey', variable: 'trust', maxStepsK: 25, targetAspect: 'variable_condition_option' },
    expected: {
      differs_at_merge: VERDICT.REFUTED,
      read_after_merge: VERDICT.CONFIRMED,
      changes_visible_text: VERDICT.REFUTED,
      changes_navigation_options: VERDICT.REFUTED,
      changes_reachable_outcome: VERDICT.REFUTED,
      rationale: 'Hall 第 1 行 <<set $trust to false>> 对两条路径无条件重置，差异在汇合处被消除；Vault 仍读取 $trust，但两条路径命中同一 <<else>> 分支。',
    },
    source: `:: Start [start]
You meet Maya outside the locked archive.
[[Trust Maya with the key->TrustMaya]]
[[Keep the key yourself->KeepKey]]

:: TrustMaya
<<set $trust to true>>
Maya slips the brass key into her coat pocket and leads the way.
[[Walk to the archive hall->Hall]]

:: KeepKey
<<set $trust to false>>
You keep the brass key in your palm; Maya follows a step behind.
[[Walk to the archive hall->Hall]]

:: Hall
<<set $trust to false>>
The corridor opens into the archive hall.
[[Read the guest log->GuestLog]]
[[Approach the inner vault->Vault]]

:: GuestLog
Only the night archivist signed in.
[[Return to the hall->Hall]]

:: Vault
<<if $trust>>Maya unlocks the inner drawer and shares the ledger.<<else>>You unlock the door alone; Maya watches from the doorway.<</if>>`,
  },
  {
    id: 'branching_outcome_changed',
    title: '③ 导航改变版：Vault 条件改变可达导航选项',
    shortLabel: '③ 导航改变版 (Branching)',
    demoStep: 3,
    pairId: 'persistent_reset_control',
    pairRole: 'original',
    description: '在 Vault 的 <<if $trust>> 条件块内分别提供不同导航选项（SharedLedger vs SoloExit），保留同一条假设可验证条件文字与导航选项均不同。',
    defaultHypothesis: { choicePassage: 'start', optionA: 'TrustMaya', optionB: 'KeepKey', variable: 'trust', maxStepsK: 25, targetAspect: 'variable_condition_option' },
    expected: {
      differs_at_merge: VERDICT.CONFIRMED,
      read_after_merge: VERDICT.CONFIRMED,
      changes_visible_text: VERDICT.CONFIRMED,
      changes_navigation_options: VERDICT.CONFIRMED,
      changes_reachable_outcome: VERDICT.CONFIRMED,
      rationale: 'TrustMaya 路径在 Vault 触发 [[Inspect the ledger with Maya->SharedLedger]]，KeepKey 路径触发 [[Leave the archive alone->SoloExit]]，条件文字与导航选项均不同。',
    },
    source: `:: Start [start]
You meet Maya outside the locked archive.
[[Trust Maya with the key->TrustMaya]]
[[Keep the key yourself->KeepKey]]

:: TrustMaya
<<set $trust to true>>
Maya slips the brass key into her coat pocket and leads the way.
[[Walk to the archive hall->Hall]]

:: KeepKey
<<set $trust to false>>
You keep the brass key in your palm; Maya follows a step behind.
[[Walk to the archive hall->Hall]]

:: Hall
The corridor opens into the archive hall.
[[Read the guest log->GuestLog]]
[[Approach the inner vault->Vault]]

:: GuestLog
Only the night archivist signed in.
[[Return to the hall->Hall]]

:: Vault
<<if $trust>>Maya unlocks the inner drawer. [[Inspect the ledger with Maya->SharedLedger]]<<else>>You unlock the door alone. [[Leave the archive alone->SoloExit]]<</if>>

:: SharedLedger
Together you uncover the missing entry.

:: SoloExit
You lock the door behind you and step into the rain.`,
  },
  {
    id: 'dead_state_unread',
    title: '验证例 4：差异从未被读（Dead State）',
    shortLabel: '差异从未被读',
    demoStep: null,
    pairId: null,
    pairRole: 'standalone',
    description: '选项分别写入 $mood="alert" 与 $mood="calm"，汇合后在 Counter 与 End 中从未被任何条件读取。',
    defaultHypothesis: { choicePassage: 'start', optionA: 'CounterA', optionB: 'CounterB', variable: 'mood', maxStepsK: 25, targetAspect: 'variable_condition_option' },
    expected: {
      differs_at_merge: VERDICT.CONFIRMED,
      read_after_merge: VERDICT.REFUTED,
      changes_visible_text: VERDICT.REFUTED,
      changes_navigation_options: VERDICT.REFUTED,
      changes_reachable_outcome: VERDICT.REFUTED,
      rationale: '到达汇合点 Counter 时 $mood 不同，但汇合后在 K=25 步内没有任何条件读取该变量。',
    },
    source: `:: Start [start]
Rain taps on the cafe window.
[[Order black coffee->CounterA]]
[[Order chamomile tea->CounterB]]

:: CounterA
<<set $mood to "alert">>
You grab a sharp espresso at the counter.
[[Sit by the window->Counter]]

:: CounterB
<<set $mood to "calm">>
You carry a warm mug of chamomile tea.
[[Sit by the window->Counter]]

:: Counter
You open the morning paper and listen to the rain.
[[Finish chapter->End]]

:: End
The rain stops by noon.`,
  },
  {
    id: 'dynamic_insufficient',
    title: '验证例 5：动态脚本导致证据不足',
    shortLabel: '动态条件无法判定',
    demoStep: null,
    pairId: null,
    pairRole: 'standalone',
    description: '汇合段落 Hall 第 1 行包含 <<run State.variables.trust = Math.random() > 0.5>>，静态分析不执行 JS，各项判断均如实标注“证据不足”。',
    defaultHypothesis: { choicePassage: 'start', optionA: 'TrustMaya', optionB: 'KeepKey', variable: 'trust', maxStepsK: 25, targetAspect: 'variable_condition_option' },
    expected: {
      differs_at_merge: VERDICT.INSUFFICIENT,
      read_after_merge: VERDICT.INSUFFICIENT,
      changes_visible_text: VERDICT.INSUFFICIENT,
      changes_navigation_options: VERDICT.INSUFFICIENT,
      changes_reachable_outcome: VERDICT.INSUFFICIENT,
      rationale: 'Hall 第 1 行存在 <<run>> 与 State.variables 动态脚本，静态分析无法可靠追踪变量值或条件求值。',
    },
    source: `:: Start [start]
You meet Maya outside the locked archive.
[[Trust Maya with the key->TrustMaya]]
[[Keep the key yourself->KeepKey]]

:: TrustMaya
<<set $trust to true>>
Maya slips the brass key into her coat pocket.
[[Walk to the archive hall->Hall]]

:: KeepKey
<<set $trust to false>>
You keep the brass key in your palm.
[[Walk to the archive hall->Hall]]

:: Hall
<<run State.variables.trust = Math.random() > 0.5>>
The corridor opens into the archive hall.
[[Approach the inner vault->Vault]]

:: Vault
<<if $trust>>Maya unlocks the inner drawer. [[Inspect the ledger->SharedLedger]]<<else>>You unlock the door alone. [[Leave alone->SoloExit]]<</if>>

:: SharedLedger
Together you uncover the missing entry.

:: SoloExit
You step into the rain.`,
  },
  {
    id: 'beyond_bound_insufficient',
    title: '验证例 6：条件读取超出查看范围 K',
    shortLabel: '超出分析边界',
    demoStep: null,
    pairId: null,
    pairRole: 'standalone',
    description: '查看范围设为 K=1 步，而 Vault 位于距汇合点 Hall 2 步处（经由 Corridor），验证系统不会把边界外未观测到的读取误报为“无后果”。',
    defaultHypothesis: { choicePassage: 'start', optionA: 'TrustMaya', optionB: 'KeepKey', variable: 'trust', maxStepsK: 1, targetAspect: 'variable_condition_option' },
    expected: {
      differs_at_merge: VERDICT.CONFIRMED,
      read_after_merge: VERDICT.INSUFFICIENT,
      changes_visible_text: VERDICT.INSUFFICIENT,
      changes_navigation_options: VERDICT.INSUFFICIENT,
      changes_reachable_outcome: VERDICT.INSUFFICIENT,
      rationale: '在当前查看范围 K=1 步内未触及 Vault，但存在未展开的更深路径（Corridor -> Vault），必须报告“证据不足（超出分析范围）”。',
    },
    source: `:: Start [start]
You meet Maya outside the locked archive.
[[Trust Maya with the key->TrustMaya]]
[[Keep the key yourself->KeepKey]]

:: TrustMaya
<<set $trust to true>>
Maya takes the brass key.
[[Walk to the archive hall->Hall]]

:: KeepKey
<<set $trust to false>>
You keep the brass key in your palm.
[[Walk to the archive hall->Hall]]

:: Hall
The corridor opens into the archive hall.
[[Walk down the long corridor->Corridor]]

:: Corridor
Dust motes hang in the lamplight.
[[Approach the inner vault->Vault]]

:: Vault
<<if $trust>>Maya unlocks the inner drawer. [[Inspect the ledger->SharedLedger]]<<else>>You unlock the door alone. [[Leave alone->SoloExit]]<</if>>

:: SharedLedger
Together you uncover the missing entry.

:: SoloExit
You step into the rain.`,
  },
];

export function getCaseById(id) {
  return PILOT_CASES.find(c => c.id === id) || PILOT_CASES[0];
}

function lineNumberAt(text, offset) {
  if (!text || offset <= 0) return 1;
  let line = 1;
  for (let i = 0; i < offset && i < text.length; i++) {
    if (text[i] === '\n') line += 1;
  }
  return line;
}

function buildPassageMap(rawSource) {
  const parsed = parseTwineInput(rawSource);
  const aliases = new Map();
  const byAlias = new Map();
  for (const p of parsed.passages) {
    const alias = p.name === parsed.start
      ? 'start'
      : (p.name === 'start' && parsed.start !== 'start' ? 'source:start' : p.name);
    aliases.set(p.name, alias);
    byAlias.set(alias, { ...p, alias });
  }
  return { parsed, aliases, byAlias };
}

function parseSettersFromSnippet(snippet, passageName, offset, fullSource) {
  const out = [];
  const line = lineNumberAt(fullSource, offset);
  for (const sm of snippet.matchAll(/\$([A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*)\s*(to|=|\+=|-=|\*=|\/=)\s*([^;\n,)\]]+)/gi)) {
    out.push({
      variable: sm[1],
      op: sm[2].toLowerCase(),
      rhs: sm[3].replace(/\s+/g, ' ').trim(),
      passage: passageName,
      offset,
      line,
      snippet: snippet.trim(),
    });
  }
  return out;
}

function extractSetStatements(source, passageName) {
  const sets = [];
  for (const m of source.matchAll(/<<\s*set\b([\s\S]*?)>>/gi)) {
    const line = lineNumberAt(source, m.index);
    for (const sm of m[1].matchAll(/\$([A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*)\s*(to|=|\+=|-=|\*=|\/=)\s*([^;\n,)]+)/gi)) {
      sets.push({
        variable: sm[1],
        op: sm[2].toLowerCase(),
        rhs: sm[3].replace(/\s+/g, ' ').trim(),
        passage: passageName,
        offset: m.index,
        line,
        snippet: m[0],
      });
    }
  }
  return sets;
}

function extractQuoted(str) {
  const out = [];
  for (const m of String(str).matchAll(/"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'/g)) {
    out.push((m[1] ?? m[2]).replace(/\\(['"\\])/g, '$1'));
  }
  return out;
}

function extractLinksFromChunk(chunk, aliases, passageName = '', fullSource = chunk, baseOffset = 0) {
  const links = [];
  // 1. Standard Twine bracket links [[...]], [[...][setter]], and [[...]][setter]
  for (const m of chunk.matchAll(/\[\[([^\]]+)\](?:\](?:\[([^\]]*)\])?|\[([^\]]*)\]\])/g)) {
    const raw = m[1].trim();
    const setterPart = m[2] || m[3] || '';
    let label = raw, target = raw;
    if (raw.includes('->')) {
      const idx = raw.lastIndexOf('->');
      label = raw.slice(0, idx).trim();
      target = raw.slice(idx + 2).trim();
    } else if (raw.includes('<-')) {
      const idx = raw.indexOf('<-');
      target = raw.slice(0, idx).trim();
      label = raw.slice(idx + 2).trim();
    } else if (raw.includes('|')) {
      const idx = raw.indexOf('|');
      label = raw.slice(0, idx).trim();
      target = raw.slice(idx + 1).trim();
    }
    if (/^(?:https?:|mailto:|#)/i.test(target)) continue;
    const absOffset = baseOffset + m.index;
    const linkSetters = setterPart
      ? parseSettersFromSnippet(setterPart, passageName, absOffset, fullSource)
      : [];
    links.push({
      label,
      target: aliases.get(target) || target,
      raw: m[0],
      offset: absOffset,
      line: lineNumberAt(fullSource, absOffset),
      linkSetters,
    });
  }
  // 2. SugarCube <<link/button/choice "label" "target">>body<</link>>
  for (const m of chunk.matchAll(/<<\s*(link|button|choice)\b([\s\S]*?)>>([\s\S]*?)<<\s*\/\1\s*>>/gi)) {
    const headerQuoted = extractQuoted(m[2]);
    const body = m[3];
    const gm = body.match(/<<\s*goto\s+(?:"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)')\s*>>/i);
    let label = headerQuoted[0] || '';
    let target = gm ? (gm[1] ?? gm[2]) : (headerQuoted.length >= 2 ? headerQuoted[1] : null);
    if (!target || /^(?:https?:|mailto:|#)/i.test(target)) continue;
    const absOffset = baseOffset + m.index;
    const linkSetters = extractSetStatements(body, passageName).map(s => ({
      ...s,
      offset: absOffset,
      line: lineNumberAt(fullSource, absOffset),
    }));
    links.push({
      label: label || target,
      target: aliases.get(target) || target,
      raw: m[0],
      offset: absOffset,
      line: lineNumberAt(fullSource, absOffset),
      linkSetters,
    });
  }
  links.sort((a, b) => a.offset - b.offset);
  return links.map((l, idx) => ({
    ...l,
    optionIndex: idx,
    linkId: `${passageName || 'passage'}::L${l.line}@${l.offset}`,
  }));
}

function parseStaticLiteral(rhs) {
  const s = String(rhs || '').trim();
  if (/^true$/i.test(s)) return { known: true, type: 'boolean', value: true };
  if (/^false$/i.test(s)) return { known: true, type: 'boolean', value: false };
  if (/^-?\d+(?:\.\d+)?$/.test(s)) return { known: true, type: 'number', value: Number(s) };
  const q = s.match(/^"([^"]*)"$|^'([^']*)'$/);
  if (q) return { known: true, type: 'string', value: q[1] ?? q[2] };
  return { known: false, type: 'unknown', value: s };
}

function evalSimpleCondition(expr, varName, litVal) {
  if (!litVal || !litVal.known) return { determinable: false, reason: 'variable_value_not_static_literal' };
  const cleaned = String(expr || '').trim().replace(/^\(+|\)+$/g, '').trim();
  const vEsc = varName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (new RegExp(`^\\$${vEsc}$`, 'i').test(cleaned)) {
    return { determinable: true, result: Boolean(litVal.value) };
  }
  if (new RegExp(`^(?:!|not\\s+)\\$${vEsc}$`, 'i').test(cleaned)) {
    return { determinable: true, result: !Boolean(litVal.value) };
  }
  const bm = cleaned.match(new RegExp(`^\\$${vEsc}\\s+(is\\s+not|is|===|==|!==|!=|eq|neq|gte|lte|gt|lt|>=|<=|>|<)\\s+(.+)$`, 'i'));
  if (!bm) {
    return { determinable: false, reason: 'complex_or_multi_variable_expression' };
  }
  const op = bm[1].toLowerCase().replace(/\s+/g, ' ');
  const rhs = parseStaticLiteral(bm[2]);
  if (!rhs.known) return { determinable: false, reason: 'rhs_not_static_literal' };
  const a = litVal.value, b = rhs.value;
  if (op === 'is' || op === '==' || op === '===' || op === 'eq') return { determinable: true, result: a === b };
  if (op === 'is not' || op === '!=' || op === '!==' || op === 'neq') return { determinable: true, result: a !== b };
  if (typeof a === 'number' && typeof b === 'number') {
    if (op === '>' || op === 'gt') return { determinable: true, result: a > b };
    if (op === '>=' || op === 'gte') return { determinable: true, result: a >= b };
    if (op === '<' || op === 'lt') return { determinable: true, result: a < b };
    if (op === '<=' || op === 'lte') return { determinable: true, result: a <= b };
  }
  return { determinable: false, reason: 'unsupported_operator_or_type' };
}

function extractIfBlocksForVar(source, passageName, targetVar, aliases) {
  const blocks = [];
  const vRe = new RegExp(`\\$${targetVar.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);
  const re = /<<\s*if\b([\s\S]*?)>>([\s\S]*?)<<\s*\/if\s*>>/gi;
  for (const m of source.matchAll(re)) {
    const condExpr = m[1].trim();
    const inner = m[2];
    const fullSnippet = m[0];
    const hasNested = /<<\s*if\b/i.test(inner);
    const parts = [];
    const tagRe = /<<\s*(elseif\b[\s\S]*?|else)\s*>>/gi;
    let lastIdx = 0;
    let curCond = condExpr;
    let curKind = 'if';
    for (const tm of inner.matchAll(tagRe)) {
      parts.push({ kind: curKind, expr: curCond, body: inner.slice(lastIdx, tm.index) });
      const tag = tm[1].trim();
      if (/^else$/i.test(tag)) {
        curKind = 'else';
        curCond = null;
      } else {
        curKind = 'elseif';
        curCond = tag.replace(/^elseif\b/i, '').trim();
      }
      lastIdx = tm.index + tm[0].length;
    }
    parts.push({ kind: curKind, expr: curCond, body: inner.slice(lastIdx) });
    // Only match when targetVar actually appears in an <<if>> or <<elseif>> condition header (never body-only mentions)
    const inCondHeader = parts.some(p => p.expr && vRe.test(p.expr));
    if (!inCondHeader) continue;
    const branches = parts.map((p, idx) => ({
      index: idx,
      kind: p.kind,
      expr: p.expr,
      body: p.body.trim(),
      plainText: stripTwineMacros(p.body),
      links: extractLinksFromChunk(p.body, aliases, passageName, source, m.index),
    }));
    blocks.push({
      passage: passageName,
      offset: m.index,
      line: lineNumberAt(source, m.index),
      snippet: fullSnippet,
      condition: condExpr,
      hasNested,
      branches,
    });
  }
  return blocks;
}

export function stripTwineMacros(text) {
  return String(text || '')
    .replace(/<<\s*set\b[\s\S]*?>>/gi, ' ')
    .replace(/<<\s*run\b[\s\S]*?>>/gi, ' ')
    .replace(/<<\s*script\b[\s\S]*?<<\s*\/script\s*>>/gi, ' ')
    .replace(/<<\s*\/?(?:if|elseif|else|silently|nobr)\b[\s\S]*?>>/gi, ' ')
    .replace(/\[\[([^\]]+)\]\](\[[^\]]*\])?/g, (_, inner) => {
      if (inner.includes('->')) return inner.slice(0, inner.lastIndexOf('->')).trim();
      if (inner.includes('<-')) return inner.slice(inner.indexOf('<-') + 2).trim();
      if (inner.includes('|')) return inner.slice(0, inner.indexOf('|')).trim();
      return inner.trim();
    })
    .replace(/\s+/g, ' ')
    .trim();
}

function bfsWithParent(adj, start, maxSteps, blocked = new Set()) {
  const dist = new Map([[start, 0]]);
  const parent = new Map([[start, null]]);
  const q = [start];
  let hitFrontierBeyondBound = false;
  for (let i = 0; i < q.length; i++) {
    const u = q[i];
    const d = dist.get(u);
    for (const v of [...(adj.get(u) || [])].sort()) {
      if (blocked.has(v)) continue;
      if (d + 1 > maxSteps) {
        if (!dist.has(v)) hitFrontierBeyondBound = true;
        continue;
      }
      if (!dist.has(v)) {
        dist.set(v, d + 1);
        parent.set(v, u);
        q.push(v);
      }
    }
  }
  return { dist, parent, hitFrontierBeyondBound };
}

function reconstructPath(parent, target) {
  const path = [];
  let cur = target;
  while (cur !== null && cur !== undefined) {
    path.push(cur);
    cur = parent.get(cur);
  }
  return path.reverse();
}

const KNOWN_SC_MACROS = new Set([
  'set', 'unset', 'if', 'elseif', 'else', 'endif', 'switch', 'case', 'default',
  'link', 'button', 'choice', 'goto', 'return', 'back', 'include', 'display',
  'nobr', 'silently', 'print', 'textbox', 'textarea', 'radiobutton', 'checkbox',
  'cycle', 'listbox', 'numberbox', 'linkreplace', 'linkappend', 'linkprepend',
  'replace', 'append', 'prepend', 'addclass', 'removeclass', 'toggleclass',
  'timed', 'repeat', 'stop', 'audio', 'cacheaudio', 'masteraudio', 'playlist',
  'createaudiogroup', 'createplaylist', 'for', 'break', 'continue', 'capture',
  'done', 'type', 'next', 'option', 'optionsfrom', 'script', 'run', 'widget',
  'fadein', 'fadeout', 'toggleclass', 'remove', 'copy', 'actions',
]);

function extractIncludes(source, aliases, passageName) {
  const resolved = [];
  const unresolved = [];
  for (const m of source.matchAll(/<<\s*(?:include|display)\b([\s\S]*?)>>/gi)) {
    const arg = m[1].trim();
    const q = extractQuoted(arg);
    const line = lineNumberAt(source, m.index);
    if (q.length >= 1) {
      const target = aliases.get(q[0]) || q[0];
      resolved.push({ target, offset: m.index, line, snippet: m[0] });
    } else {
      unresolved.push({ passage: passageName, offset: m.index, line, snippet: m[0], macroName: 'include_dynamic' });
    }
  }
  return { resolved, unresolved };
}

function findUnmodeledMacros(source, passageName) {
  const out = [];
  for (const m of source.matchAll(/<<\s*([A-Za-z_][\w-]*)\b[^>]*>>/g)) {
    const name = m[1].toLowerCase();
    if (!KNOWN_SC_MACROS.has(name)) {
      out.push({
        passage: passageName,
        offset: m.index,
        line: lineNumberAt(source, m.index),
        snippet: m[0],
        macroName: m[1],
      });
    }
  }
  return out;
}

function hasDynamicMarkers(source) {
  const reasons = [];
  if (/<<\s*(?:script|run)\b|\[JavaScript\]|State\.variables/i.test(source)) reasons.push('js_macro');
  if (/\b(?:either|random)\s*\(/i.test(source) && /\[\[[\s\S]*?[$_]/.test(source)) reasons.push('dynamic_target');
  return reasons;
}

function setterSignature(link) {
  return JSON.stringify((link?.linkSetters || []).map(s => [s.variable, s.op, s.rhs]).sort());
}

function resolveOptionInstance(links, { linkId, index, target }, fallbackIdx, excludeLinkId = null) {
  if (linkId) {
    const found = links.find(l => l.linkId === linkId);
    return { link: found || links[fallbackIdx] || links[0], ambiguous: false, candidates: found ? [found] : [] };
  }
  if (Number.isInteger(index) && index >= 0 && index < links.length) {
    return { link: links[index], ambiguous: false, candidates: [links[index]] };
  }
  if (target) {
    const matches = links.filter(l => l.target === target && l.linkId !== excludeLinkId);
    if (matches.length === 1) {
      return { link: matches[0], ambiguous: false, candidates: matches };
    }
    if (matches.length > 1) {
      const sigs = new Set(matches.map(setterSignature));
      return {
        link: matches[0],
        ambiguous: sigs.size > 1,
        candidates: matches,
      };
    }
  }
  const fallback = links.find((l, i) => i >= fallbackIdx && l.linkId !== excludeLinkId) || links[fallbackIdx] || links[0];
  return { link: fallback, ambiguous: false, candidates: fallback ? [fallback] : [] };
}

export function buildComparisonPlan(rawSource, options = {}) {
  const m1 = analyzeTwineM1(rawSource);
  const { byAlias, aliases, parsed } = buildPassageMap(rawSource);
  const cp = m1.choicePoints.find(c => c.passage === (options.choicePassage || 'start')) || m1.choicePoints[0];
  if (!cp) {
    return { valid: false, error: '未检测到包含至少 2 个选项的选择点。' };
  }
  const src = byAlias.get(cp.passage)?.source || '';
  const links = extractLinksFromChunk(src, aliases, cp.passage, src, 0);
  const resA = resolveOptionInstance(links, {
    linkId: options.optionALinkId,
    index: options.optionAIndex,
    target: options.optionA,
  }, 0, null);
  const resB = resolveOptionInstance(links, {
    linkId: options.optionBLinkId,
    index: options.optionBIndex,
    target: options.optionB,
  }, 1, resA.link?.linkId || null);
  const optA = resA.link;
  const optB = resB.link;
  const ambiguousOptions = [];
  if (resA.ambiguous) ambiguousOptions.push({ side: 'A', target: options.optionA, candidates: resA.candidates.map(c => ({ linkId: c.linkId, line: c.line, label: c.label })) });
  if (resB.ambiguous) ambiguousOptions.push({ side: 'B', target: options.optionB, candidates: resB.candidates.map(c => ({ linkId: c.linkId, line: c.line, label: c.label })) });
  const variable = (options.variable ?? cp.diffVars[0] ?? '').replace(/^\$/, '');
  const maxStepsK = Math.max(1, Math.min(50, Number(options.maxStepsK ?? 25)));
  const targetAspect = options.targetAspect || 'variable_condition_option';
  const aspectLabel = targetAspect === 'variable_only'
    ? `变量 $${variable || '(未指定)'} 在汇合处的差异`
    : targetAspect === 'condition_only'
      ? `汇合后对 $${variable || '(未指定)'} 的条件读取`
      : `变量 $${variable || '(未指定)'}、条件文字及导航选项`;

  return {
    valid: true,
    format: parsed.format,
    choicePassage: cp.passage,
    availableLinks: links,
    optionA: optA,
    optionB: optB,
    ambiguousOptions,
    mergePassage: cp.mergePassage || null,
    variable,
    maxStepsK,
    targetAspect,
    hypothesisSentence: `假设：选项「${optA?.label || optA?.target}」(${optA?.target}) 和「${optB?.label || optB?.target}」(${optB?.target}) 在汇合${cp.mergePassage ? `（${cp.mergePassage}）` : ''}后 ${maxStepsK} 步内，是否仍影响 ${aspectLabel}？`,
    previewSentence: `即将比较：选择点 ${cp.passage} 的两条路径 [${optA?.target}] vs [${optB?.target}] → 汇合点 ${cp.mergePassage || '（无汇合点）'} → 汇合后 ${maxStepsK} 步内对 $${variable || '(无差异变量)'} 的状态差异、读取、条件文字与导航选项。`,
  };
}

export function compareBranches(rawSource, options = {}) {
  const m1 = analyzeTwineM1(rawSource);
  const { byAlias, aliases, parsed } = buildPassageMap(rawSource);
  const plan = buildComparisonPlan(rawSource, options);
  if (!plan.valid) return { ok: false, error: plan.error };

  const cp = m1.choicePoints.find(c => c.passage === plan.choicePassage);
  const adj = new Map();
  for (const n of m1.graph.nodes) adj.set(n.id, new Set());
  for (const [u, v] of m1.graph.edges) {
    if (!adj.has(u)) adj.set(u, new Set());
    adj.get(u).add(v);
  }

  const targetVar = plan.variable;
  const mergePassage = cp.mergePassage;
  const K = plan.maxStepsK;
  const fmtNorm = (parsed.format || 'SugarCube').trim().toLowerCase();
  const isSugarCube = fmtNorm === 'sugarcube';

  const traceToMerge = (opt) => {
    if (!opt) return { nodes: [], exclusiveNodes: [], writes: [], finalVal: { known: false, value: null } };
    const initWrites = (opt.linkSetters || []).filter(s => !targetVar || s.variable === targetVar);
    if (!mergePassage) {
      const bfs = bfsWithParent(adj, opt.target, 10, new Set([cp.passage]));
      const nodes = [cp.passage, ...bfs.dist.keys()];
      const writes = [...initWrites];
      for (const n of bfs.dist.keys()) {
        for (const s of extractSetStatements(byAlias.get(n)?.source || '', n)) {
          if (!targetVar || s.variable === targetVar) writes.push(s);
        }
      }
      const last = writes[writes.length - 1];
      return {
        nodes,
        exclusiveNodes: [...bfs.dist.keys()],
        writes,
        finalVal: last && (last.op === 'to' || last.op === '=') ? parseStaticLiteral(last.rhs) : { known: false, value: last?.rhs ?? null },
      };
    }
    const bfs = bfsWithParent(adj, opt.target, 10, new Set([cp.passage]));
    const seg = bfs.dist.has(mergePassage) ? reconstructPath(bfs.parent, mergePassage) : [opt.target];
    const excl = seg.filter(n => n !== mergePassage);
    const writes = [...initWrites];
    for (const n of excl) {
      for (const s of extractSetStatements(byAlias.get(n)?.source || '', n)) {
        if (!targetVar || s.variable === targetVar) writes.push(s);
      }
    }
    const last = writes[writes.length - 1];
    return {
      nodes: [cp.passage, ...seg],
      exclusiveNodes: excl,
      writes,
      finalVal: last && (last.op === 'to' || last.op === '=') ? parseStaticLiteral(last.rhs) : { known: false, value: last?.rhs ?? null },
    };
  };

  const pathA = traceToMerge(plan.optionA);
  const pathB = traceToMerge(plan.optionB);

  const postBfs = mergePassage
    ? bfsWithParent(adj, mergePassage, K)
    : { dist: new Map(), parent: new Map(), hitFrontierBeyondBound: false };

  const inspectedNodes = new Set([
    cp.passage,
    ...pathA.exclusiveNodes,
    ...pathB.exclusiveNodes,
    ...postBfs.dist.keys(),
  ]);
  const dynamicEvidence = [];
  for (const n of inspectedNodes) {
    const src = byAlias.get(n)?.source || '';
    const reasons = hasDynamicMarkers(src);
    if (reasons.length) {
      const match = src.match(/<<\s*(?:script|run)\b[\s\S]*?>>|State\.variables[^\n<]*/i);
      const offset = match ? match.index : 0;
      dynamicEvidence.push({
        passage: n,
        reasons,
        offset,
        line: lineNumberAt(src, offset),
        snippet: match ? match[0] : src.slice(0, 120),
      });
    }
  }
  // Also propagate M1 coverageReasons if M1 flagged limited_local (e.g. dynamic_target in Harlowe)
  if (!dynamicEvidence.length && cp.coverage === 'limited_local' && cp.coverageReasons.length) {
    dynamicEvidence.push({
      passage: mergePassage || cp.passage,
      reasons: cp.coverageReasons,
      offset: 0,
      line: 1,
      snippet: `[M1 coverage=${cp.coverage}: ${cp.coverageReasons.join(', ')}]`,
    });
  }

  const mergeSets = mergePassage
    ? extractSetStatements(byAlias.get(mergePassage)?.source || '', mergePassage)
        .filter(s => !targetVar || s.variable === targetVar)
    : [];

  const applyOverwrite = (preVal, overwrites) => {
    let cur = preVal;
    for (const s of overwrites) {
      if (s.op === 'to' || s.op === '=') {
        cur = parseStaticLiteral(s.rhs);
      } else {
        cur = { known: false, value: `${cur?.value ?? '?'} ${s.op} ${s.rhs}` };
      }
    }
    return cur;
  };

  const preMergeA = pathA.finalVal;
  const preMergeB = pathB.finalVal;
  const postMergeA = applyOverwrite(preMergeA, mergeSets);
  const postMergeB = applyOverwrite(preMergeB, mergeSets);

  const condBlocks = [];
  const postMergeUnmodeledMacros = [];
  for (const [node, dist] of postBfs.dist.entries()) {
    const basePath = reconstructPath(postBfs.parent, node);
    const queue = [node];
    const seenInc = new Set([node]);
    for (let qi = 0; qi < queue.length; qi++) {
      const cur = queue[qi];
      const src = byAlias.get(cur)?.source || '';
      if (isSugarCube) {
        const inc = extractIncludes(src, aliases, cur);
        for (const u of inc.unresolved) postMergeUnmodeledMacros.push(u);
        for (const r of inc.resolved) {
          if (byAlias.has(r.target) && !seenInc.has(r.target)) {
            seenInc.add(r.target);
            queue.push(r.target);
          } else if (!byAlias.has(r.target)) {
            postMergeUnmodeledMacros.push({
              passage: cur,
              offset: r.offset,
              line: r.line,
              snippet: r.snippet,
              macroName: `missing_include:${r.target}`,
            });
          }
        }
        for (const um of findUnmodeledMacros(src, cur)) {
          postMergeUnmodeledMacros.push(um);
        }
      }
      const blocks = targetVar ? extractIfBlocksForVar(src, cur, targetVar, aliases) : [];
      for (const blk of blocks) {
        condBlocks.push({ ...blk, distance: dist, pathFromMerge: basePath, includedFrom: cur === node ? null : node });
      }
    }
  }
  condBlocks.sort((a, b) => a.distance - b.distance || a.passage.localeCompare(b.passage));

  const judgments = {};
  const unsupportedFormat = !isSugarCube && (Boolean(targetVar) || cp.diffVars.length > 0);
  const formatLimitEv = [{
    passage: cp.passage,
    offset: 0,
    line: 1,
    snippet: `[format=${parsed.format}: 当前分支求值器仅支持 SugarCube 静态宏]`,
    kind: 'unsupported_format',
  }];

  // Collect all variables written (any variable) and any unmodeled macros in exclusive pre-merge regions
  const collectAllWrites = (opt, exclNodes) => {
    const allW = [...(opt?.linkSetters || [])];
    for (const n of exclNodes) {
      allW.push(...extractSetStatements(byAlias.get(n)?.source || '', n));
    }
    return allW;
  };
  const allWritesA = collectAllWrites(plan.optionA, pathA.exclusiveNodes);
  const allWritesB = collectAllWrites(plan.optionB, pathB.exclusiveNodes);
  const preMergeUnmodeledMacros = [];
  if (isSugarCube) {
    for (const n of new Set([...pathA.exclusiveNodes, ...pathB.exclusiveNodes])) {
      preMergeUnmodeledMacros.push(...findUnmodeledMacros(byAlias.get(n)?.source || '', n));
    }
  }

  // --- Judgment 1: differs_at_merge ---
  if (plan.ambiguousOptions.length > 0) {
    const amb = plan.ambiguousOptions[0];
    judgments.differs_at_merge = {
      verdict: VERDICT.INSUFFICIENT,
      label: `证据不足（多个选项指向 ${amb.target} 且写入不同，需指定链接实例 ID）`,
      explanation: `选择点 ${cp.passage} 中有 ${amb.candidates.length} 个链接指向同一目标 ${amb.target} 且携带不同写入，仅凭目标名无法唯一绑定所选实例。`,
      evidence: amb.candidates.map(c => ({ passage: cp.passage, offset: 0, line: c.line, snippet: `${c.linkId}: ${c.label}`, kind: 'ambiguous_link_instance' })),
    };
  } else if (dynamicEvidence.length > 0) {
    judgments.differs_at_merge = {
      verdict: VERDICT.INSUFFICIENT,
      label: '证据不足（动态语法/脚本）',
      explanation: `分析区域内存在动态代码（${dynamicEvidence.map(d => `${d.passage} 第 ${d.line} 行: ${d.reasons.join(',')}`).join('; ')}），静态分析不执行脚本，无法确认汇合后 $${targetVar || '?'} 状态是否仍不同。`,
      evidence: dynamicEvidence.map(d => ({ passage: d.passage, offset: d.offset, line: d.line, snippet: d.snippet, kind: 'dynamic_limit' })),
    };
  } else if (unsupportedFormat) {
    judgments.differs_at_merge = {
      verdict: VERDICT.INSUFFICIENT,
      label: `证据不足（${parsed.format} 语法暂未支持求值）`,
      explanation: `当前作品格式为 ${parsed.format}；本版本双路径状态与覆盖求值器仅覆盖 SugarCube <<set>>/<<if>>，不凭空推断 ${parsed.format} 赋值语义。`,
      evidence: formatLimitEv,
    };
  } else if (!targetVar || (!pathA.writes.length && !pathB.writes.length)) {
    judgments.differs_at_merge = {
      verdict: VERDICT.REFUTED,
      label: '无差异（未检测到写入）',
      explanation: `两条路径在汇合前未检测到对 $${targetVar || '?'} 的不同静态赋值。`,
      evidence: [{ passage: cp.passage, offset: 0, line: 1, snippet: (byAlias.get(cp.passage)?.source || '').slice(0, 140), kind: 'choice' }],
    };
  } else if (!postMergeA.known || !postMergeB.known) {
    // One branch writes a static literal while the other branch does not write (implicit undefined vs literal)
    const oneWritesStatic = (pathA.writes.length > 0 && preMergeA.known && pathB.writes.length === 0)
      || (pathB.writes.length > 0 && preMergeB.known && pathA.writes.length === 0);
    if (oneWritesStatic && mergeSets.length === 0) {
      judgments.differs_at_merge = {
        verdict: VERDICT.INSUFFICIENT,
        label: '证据不足（仅单侧写入，另一侧初始值未知）',
        explanation: `仅一条路径显式写入 $${targetVar}，另一条路径未写入且初始值未在局部路径确定，无法静态确认两侧取值必然不同。`,
        evidence: [...pathA.writes, ...pathB.writes].map(s => ({ passage: s.passage, offset: s.offset, line: s.line, snippet: s.snippet, kind: 'write' })),
      };
    } else if (mergeSets.length > 0 && postMergeA.known && postMergeB.known && postMergeA.value === postMergeB.value) {
      const ov = mergeSets[mergeSets.length - 1];
      judgments.differs_at_merge = {
        verdict: VERDICT.REFUTED,
        label: `已被覆盖重置（${ov.passage} 第 ${ov.line} 行）`,
        explanation: `汇合段落 ${ov.passage} 第 ${ov.line} 行执行 ${ov.snippet}，将两条路径的 $${targetVar} 统一重置为 ${JSON.stringify(postMergeA.value)}。`,
        evidence: [
          ...pathA.writes.map(s => ({ passage: s.passage, offset: s.offset, line: s.line, snippet: s.snippet, kind: 'write_a' })),
          ...pathB.writes.map(s => ({ passage: s.passage, offset: s.offset, line: s.line, snippet: s.snippet, kind: 'write_b' })),
          ...mergeSets.map(s => ({ passage: s.passage, offset: s.offset, line: s.line, snippet: s.snippet, kind: 'overwrite' })),
        ],
      };
    } else {
      judgments.differs_at_merge = {
        verdict: VERDICT.INSUFFICIENT,
        label: '证据不足（非字面量赋值/更新）',
        explanation: `至少一条路径对 $${targetVar} 的赋值或更新不是静态常量，无法确定汇合处取值是否不同。`,
        evidence: [...pathA.writes, ...pathB.writes, ...mergeSets].map(s => ({ passage: s.passage, offset: s.offset, line: s.line, snippet: s.snippet, kind: 'write' })),
      };
    }
  } else if (postMergeA.value === postMergeB.value) {
    const wasOverwritten = mergeSets.length > 0;
    const ov = mergeSets[mergeSets.length - 1];
    judgments.differs_at_merge = {
      verdict: VERDICT.REFUTED,
      label: wasOverwritten ? `已被覆盖重置（${ov.passage} 第 ${ov.line} 行）` : '无差异（两侧取值相同）',
      explanation: wasOverwritten
        ? `汇合前两侧分别为 ${JSON.stringify(preMergeA.value)} 与 ${JSON.stringify(preMergeB.value)}，但汇合段落 ${ov.passage} 第 ${ov.line} 行代码 ${ov.snippet} 将 $${targetVar} 统一重置为 ${JSON.stringify(postMergeA.value)}。`
        : `两条路径到达汇合点时 $${targetVar} 均为 ${JSON.stringify(postMergeA.value)}。`,
      evidence: [
        ...pathA.writes.map(s => ({ passage: s.passage, offset: s.offset, line: s.line, snippet: s.snippet, kind: 'write_a' })),
        ...pathB.writes.map(s => ({ passage: s.passage, offset: s.offset, line: s.line, snippet: s.snippet, kind: 'write_b' })),
        ...mergeSets.map(s => ({ passage: s.passage, offset: s.offset, line: s.line, snippet: s.snippet, kind: 'overwrite' })),
      ],
    };
  } else {
    judgments.differs_at_merge = {
      verdict: VERDICT.CONFIRMED,
      label: '存在差异（汇合后仍不同）',
      explanation: `路径 A (${plan.optionA.target}) 写入 $${targetVar}=${JSON.stringify(postMergeA.value)}，路径 B (${plan.optionB.target}) 写入 $${targetVar}=${JSON.stringify(postMergeB.value)}，汇合段落 ${mergePassage || '(无)'} 无覆盖重置。`,
      evidence: [
        ...pathA.writes.map(s => ({ passage: s.passage, offset: s.offset, line: s.line, snippet: s.snippet, kind: 'write_a' })),
        ...pathB.writes.map(s => ({ passage: s.passage, offset: s.offset, line: s.line, snippet: s.snippet, kind: 'write_b' })),
      ],
    };
  }

  // --- Judgment 2: read_after_merge ---
  if (dynamicEvidence.length > 0) {
    judgments.read_after_merge = {
      verdict: VERDICT.INSUFFICIENT,
      label: '证据不足（动态语法/脚本）',
      explanation: `局部区域含动态脚本（${dynamicEvidence.map(d => `${d.passage} 第 ${d.line} 行`).join(', ')}），静态分析无法排除隐藏读取或动态条件。`,
      evidence: dynamicEvidence.map(d => ({ passage: d.passage, offset: d.offset, line: d.line, snippet: d.snippet, kind: 'dynamic_limit' })),
    };
  } else if (unsupportedFormat) {
    judgments.read_after_merge = {
      verdict: VERDICT.INSUFFICIENT,
      label: `证据不足（${parsed.format} 条件语法暂未支持求值）`,
      explanation: `当前作品格式为 ${parsed.format}，本双路径比较器仅求值 SugarCube <<if>> 条件块。`,
      evidence: formatLimitEv,
    };
  } else if (!targetVar) {
    judgments.read_after_merge = {
      verdict: VERDICT.REFUTED,
      label: '未被读取（无目标状态变量）',
      explanation: '两条路径未指定或未检测到差异状态变量，不存在针对状态变量的条件读取。',
      evidence: mergePassage ? [{ passage: mergePassage, offset: 0, line: 1, snippet: (byAlias.get(mergePassage)?.source || '').slice(0, 140), kind: 'merge' }] : [],
    };
  } else if (condBlocks.length > 0) {
    const first = condBlocks[0];
    judgments.read_after_merge = {
      verdict: VERDICT.CONFIRMED,
      label: `在 K≤${K} 步内被读取（${first.passage} 第 ${first.line} 行，距汇合 ${first.distance} 步）`,
      explanation: `在汇合后 ${first.distance} 步（范围 K ≤ ${K}）的段落 ${first.passage} 第 ${first.line} 行检测到条件读取 <<if ${first.condition}>>。仅被读取不代表后果已验证。`,
      evidence: condBlocks.map(b => ({ passage: b.passage, offset: b.offset, line: b.line, snippet: b.snippet, kind: 'condition_read', distance: b.distance })),
    };
  } else if (postMergeUnmodeledMacros.length > 0) {
    const um = postMergeUnmodeledMacros[0];
    judgments.read_after_merge = {
      verdict: VERDICT.INSUFFICIENT,
      label: `证据不足（未建模宏 ${um.snippet}，${um.passage} 第 ${um.line} 行）`,
      explanation: `在汇合后段落 ${um.passage} 第 ${um.line} 行检测到未建模的自定义宏/跨段落调用 ${um.snippet}，无法静态排除隐藏的条件读取或跳转。`,
      evidence: postMergeUnmodeledMacros.map(u => ({ passage: u.passage, offset: u.offset, line: u.line, snippet: u.snippet, kind: 'unmodeled_macro' })),
    };
  } else if (postBfs.hitFrontierBeyondBound) {
    judgments.read_after_merge = {
      verdict: VERDICT.INSUFFICIENT,
      label: `证据不足（超出分析范围 K=${K}）`,
      explanation: `在当前查看范围 K=${K} 步内未检测到对 $${targetVar} 的读取，但汇合后仍存在未展开的更深可达段落，不能断定后续无读取。`,
      evidence: mergePassage ? [{ passage: mergePassage, offset: 0, line: 1, snippet: (byAlias.get(mergePassage)?.source || '').slice(0, 140), kind: 'bound_limit' }] : [],
    };
  } else {
    judgments.read_after_merge = {
      verdict: VERDICT.REFUTED,
      label: `未被读取（K≤${K} 步内全部遍历完毕）`,
      explanation: `汇合后所有可达段落（均在 K=${K} 步内遍历完毕）中均未检测到对 $${targetVar || '?'} 的条件读取。`,
      evidence: mergePassage ? [{ passage: mergePassage, offset: 0, line: 1, snippet: (byAlias.get(mergePassage)?.source || '').slice(0, 140), kind: 'merge' }] : [],
    };
  }

  // --- Judgments 3a (changes_visible_text), 3b (changes_navigation_options), 3 (summary changes_reachable_outcome) ---
  const conditionEvaluations = [];
  if (dynamicEvidence.length > 0 || unsupportedFormat) {
    const why = dynamicEvidence.length > 0 ? '动态语法/脚本' : `${parsed.format} 语法暂未支持求值`;
    const ev = dynamicEvidence.length > 0
      ? dynamicEvidence.map(d => ({ passage: d.passage, offset: d.offset, line: d.line, snippet: d.snippet, kind: 'dynamic_limit' }))
      : formatLimitEv;
    judgments.changes_visible_text = { verdict: VERDICT.INSUFFICIENT, label: `证据不足（${why}）`, explanation: `因${why}，无法判定条件渲染文字是否不同。`, evidence: ev };
    judgments.changes_navigation_options = { verdict: VERDICT.INSUFFICIENT, label: `证据不足（${why}）`, explanation: `因${why}，无法判定可达导航选项是否不同。`, evidence: ev };
    judgments.changes_reachable_outcome = { verdict: VERDICT.INSUFFICIENT, label: `证据不足（${why}）`, explanation: `因${why}，无法判定条件文字或导航选项后果。`, evidence: ev };
  } else if (judgments.read_after_merge.verdict === VERDICT.INSUFFICIENT) {
    const ev = judgments.read_after_merge.evidence;
    const reasonLabel = judgments.read_after_merge.label;
    const reasonExp = judgments.read_after_merge.explanation;
    judgments.changes_visible_text = { verdict: VERDICT.INSUFFICIENT, label: reasonLabel, explanation: reasonExp, evidence: ev };
    judgments.changes_navigation_options = { verdict: VERDICT.INSUFFICIENT, label: reasonLabel, explanation: reasonExp, evidence: ev };
    judgments.changes_reachable_outcome = { verdict: VERDICT.INSUFFICIENT, label: reasonLabel, explanation: reasonExp, evidence: ev };
  } else if (condBlocks.length === 0) {
    const ev = judgments.read_after_merge.evidence;
    judgments.changes_visible_text = { verdict: VERDICT.REFUTED, label: '条件文字相同（无条件读取）', explanation: `汇合后无针对 $${targetVar || '?'} 的条件块。`, evidence: ev };
    judgments.changes_navigation_options = { verdict: VERDICT.REFUTED, label: '导航选项相同（无条件读取）', explanation: `汇合后无针对 $${targetVar || '?'} 的条件导航选项。`, evidence: ev };
    judgments.changes_reachable_outcome = { verdict: VERDICT.REFUTED, label: '条件文字相同，导航选项相同（无后续读取）', explanation: `汇合后不存在针对 $${targetVar || '?'} 的条件读取，文字与导航选项均不受影响。`, evidence: ev };
  } else {
    let anyBranchLinkDiff = false;
    let anyTextDiff = false;
    let anyUndeterminable = false;

    for (const blk of condBlocks) {
      if (blk.hasNested) {
        anyUndeterminable = true;
        conditionEvaluations.push({ passage: blk.passage, line: blk.line, condition: blk.condition, determinable: false, reason: 'nested_if_block', snippet: blk.snippet, offset: blk.offset });
        continue;
      }
      const midNodes = blk.pathFromMerge.slice(1, -1);
      const midSets = midNodes.flatMap(n => extractSetStatements(byAlias.get(n)?.source || '', n).filter(s => s.variable === targetVar));
      const valA = applyOverwrite(postMergeA, midSets);
      const valB = applyOverwrite(postMergeB, midSets);

      const pickBranch = (val) => {
        for (const br of blk.branches) {
          if (br.kind === 'else') return { determinable: true, branch: br };
          const ev = evalSimpleCondition(br.expr, targetVar, val);
          if (!ev.determinable) return { determinable: false, reason: ev.reason };
          if (ev.result) return { determinable: true, branch: br };
        }
        return { determinable: true, branch: null };
      };

      const resA = pickBranch(valA);
      const resB = pickBranch(valB);
      if (!resA.determinable || !resB.determinable) {
        // Strict shared-unknown-value equivalence check:
        // Only infer identical output if BOTH paths share pre-choice initial state, NO dynamic/unmodeled macros exist
        // anywhere in pre-merge or post-merge scope, differs_at_merge is refuted, AND every $var mentioned in blk.snippet
        // has identical writes along Path A and Path B (no differential writes on any variable affecting condition or output).
        const blkVars = [...new Set([...(blk.snippet.matchAll(/\$([A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*)/g))].map(m => m[1]))];
        const sigForVar = (writesList, v) => JSON.stringify(writesList.filter(w => w.variable === v).map(w => [w.op, w.rhs]));
        const allBlkVarsIdentical = blkVars.every(v => sigForVar(allWritesA, v) === sigForVar(allWritesB, v));
        const canProveSharedUnknownIdentical = (
          judgments.differs_at_merge.verdict === VERDICT.REFUTED
          && dynamicEvidence.length === 0
          && preMergeUnmodeledMacros.length === 0
          && postMergeUnmodeledMacros.length === 0
          && !blk.hasNested
          && allBlkVarsIdentical
        );
        if (canProveSharedUnknownIdentical) {
          conditionEvaluations.push({
            passage: blk.passage,
            line: blk.line,
            distance: blk.distance,
            condition: blk.condition,
            determinable: true,
            sharedUnknownEquivalent: true,
            valA: '(shared_unknown)',
            valB: '(shared_unknown)',
            branchA: null,
            branchB: null,
            changesReachableLinks: false,
            changesVisibleText: false,
            snippet: blk.snippet,
            offset: blk.offset,
          });
          continue;
        }
        anyUndeterminable = true;
        conditionEvaluations.push({
          passage: blk.passage,
          line: blk.line,
          condition: blk.condition,
          determinable: false,
          reason: preMergeUnmodeledMacros.length ? 'pre_merge_unmodeled_macro' : (resA.reason || resB.reason),
          snippet: blk.snippet,
          offset: blk.offset,
        });
        continue;
      }
      const linksA = (resA.branch?.links || []).map(l => l.target).sort();
      const linksB = (resB.branch?.links || []).map(l => l.target).sort();
      const linkDiff = JSON.stringify(linksA) !== JSON.stringify(linksB);
      const textDiff = (resA.branch?.plainText || '') !== (resB.branch?.plainText || '');
      if (linkDiff) anyBranchLinkDiff = true;
      if (textDiff) anyTextDiff = true;
      conditionEvaluations.push({
        passage: blk.passage,
        line: blk.line,
        distance: blk.distance,
        condition: blk.condition,
        determinable: true,
        valA: valA.value,
        valB: valB.value,
        branchA: resA.branch ? { kind: resA.branch.kind, plainText: resA.branch.plainText, links: resA.branch.links } : null,
        branchB: resB.branch ? { kind: resB.branch.kind, plainText: resB.branch.plainText, links: resB.branch.links } : null,
        changesReachableLinks: linkDiff,
        changesVisibleText: textDiff,
        snippet: blk.snippet,
        offset: blk.offset,
      });
    }

    const condEv = condBlocks.map(b => ({ passage: b.passage, offset: b.offset, line: b.line, snippet: b.snippet, kind: 'condition_outcome' }));

    if (anyBranchLinkDiff) {
      const hit = conditionEvaluations.find(e => e.changesReachableLinks);
      judgments.changes_visible_text = {
        verdict: anyTextDiff ? VERDICT.CONFIRMED : VERDICT.REFUTED,
        label: anyTextDiff ? '条件文字不同' : '条件文字相同',
        explanation: `在 ${hit.passage} 第 ${hit.line} 行，路径 A 与路径 B 分别进入 ${hit.branchA?.kind || 'none'} 与 ${hit.branchB?.kind || 'none'} 分支。`,
        evidence: condEv,
      };
      judgments.changes_navigation_options = {
        verdict: VERDICT.CONFIRMED,
        label: '导航选项不同',
        explanation: `路径 A 可达 [${hit.branchA?.links.map(l => l.target).join(', ') || '无'}]，路径 B 可达 [${hit.branchB?.links.map(l => l.target).join(', ') || '无'}]。`,
        evidence: condEv,
      };
      judgments.changes_reachable_outcome = {
        verdict: VERDICT.CONFIRMED,
        label: anyTextDiff ? '条件文字不同，导航选项不同' : '条件文字相同，导航选项不同',
        explanation: `在 ${hit.passage} 第 ${hit.line} 行 <<if ${hit.condition}>> 中，路径 A ($${targetVar}=${JSON.stringify(hit.valA)}) 与路径 B ($${targetVar}=${JSON.stringify(hit.valB)}) 导向不同导航选项（${hit.branchA?.links.map(l => l.target).join(', ') || '无'} vs ${hit.branchB?.links.map(l => l.target).join(', ') || '无'}）。`,
        evidence: condEv,
      };
    } else if (anyUndeterminable) {
      const u = conditionEvaluations.find(e => !e.determinable);
      judgments.changes_visible_text = { verdict: VERDICT.INSUFFICIENT, label: '证据不足（条件无法静态求值）', explanation: `${u.passage} 第 ${u.line} 行条件无法静态求值（${u.reason}）。`, evidence: condEv };
      judgments.changes_navigation_options = { verdict: VERDICT.INSUFFICIENT, label: '证据不足（条件无法静态求值）', explanation: `${u.passage} 第 ${u.line} 行条件无法静态求值（${u.reason}）。`, evidence: condEv };
      judgments.changes_reachable_outcome = { verdict: VERDICT.INSUFFICIENT, label: '证据不足（条件无法静态求值）', explanation: `检测到 ${u.passage} 第 ${u.line} 行条件读取，但因 ${u.reason} 无法静态确认文字或导航选项差异。`, evidence: condEv };
    } else if (anyTextDiff) {
      const hit = conditionEvaluations.find(e => e.changesVisibleText);
      judgments.changes_visible_text = {
        verdict: VERDICT.CONFIRMED,
        label: '条件文字不同',
        explanation: `在 ${hit.passage} 第 ${hit.line} 行，路径 A ($${targetVar}=${JSON.stringify(hit.valA)}) 与路径 B ($${targetVar}=${JSON.stringify(hit.valB)}) 命中不同条件分支，渲染文字不同。`,
        evidence: condEv,
      };
      judgments.changes_navigation_options = {
        verdict: VERDICT.REFUTED,
        label: '导航选项相同',
        explanation: `${hit.passage} 第 ${hit.line} 行的条件分支内均无不同的导航链接或后续可达段落。`,
        evidence: condEv,
      };
      judgments.changes_reachable_outcome = {
        verdict: VERDICT.TEXT_ONLY,
        label: '条件文字不同，导航选项相同',
        explanation: `在 ${hit.passage} 第 ${hit.line} 行 <<if ${hit.condition}>> 中，两条路径渲染不同条件文字，但导航选项完全相同（无不同可达分支）。`,
        evidence: condEv,
      };
    } else {
      const hit = conditionEvaluations[0];
      const ov = mergeSets[mergeSets.length - 1];
      const resetNote = ov ? `（因 ${ov.passage} 第 ${ov.line} 行 ${ov.snippet} 重置了 $${targetVar}）` : '';
      const ev = [
        ...mergeSets.map(s => ({ passage: s.passage, offset: s.offset, line: s.line, snippet: s.snippet, kind: 'overwrite' })),
        ...condEv,
      ];
      judgments.changes_visible_text = {
        verdict: VERDICT.REFUTED,
        label: '条件文字相同',
        explanation: `两条路径到达 ${hit.passage} 第 ${hit.line} 行时 $${targetVar} 均为 ${JSON.stringify(hit.valA)}${resetNote}，进入同一分支。`,
        evidence: ev,
      };
      judgments.changes_navigation_options = {
        verdict: VERDICT.REFUTED,
        label: '导航选项相同',
        explanation: `两条路径命中同一分支${resetNote}，导航选项完全相同。`,
        evidence: ev,
      };
      judgments.changes_reachable_outcome = {
        verdict: VERDICT.REFUTED,
        label: `条件文字相同，导航选项相同${ov ? `（${ov.passage} 第 ${ov.line} 行覆盖重置）` : ''}`,
        explanation: `在 ${hit.passage} 第 ${hit.line} 行 <<if ${hit.condition}>> 中，两条路径到达时 $${targetVar} 均为 ${JSON.stringify(hit.valA)}${resetNote}，命中同一分支，文字与导航选项均无差异。`,
        evidence: ev,
      };
    }
  }

  const passages = {};
  for (const [alias, p] of byAlias.entries()) {
    passages[alias] = {
      alias,
      name: p.name,
      source: p.source,
      plainText: stripTwineMacros(p.source),
    };
  }

  return {
    ok: true,
    plan,
    m1Summary: {
      role: cp.role,
      consequenceLabel: cp.consequenceLabel,
      persistenceDistance: cp.persistenceDistance,
      coverage: cp.coverage,
      coverageReasons: cp.coverageReasons,
      note: '旧 M1 标签未表达汇合点覆盖重置，也未区分“仅条件文字不同”与“导航选项不同”。',
    },
    alignment: {
      choice: { passage: cp.passage, optionA: plan.optionA, optionB: plan.optionB },
      pathA: {
        target: plan.optionA?.target,
        label: plan.optionA?.label,
        exclusiveNodes: pathA.exclusiveNodes,
        writes: pathA.writes,
        preMergeValue: preMergeA,
        postMergeValue: postMergeA,
        exclusivePlainText: pathA.exclusiveNodes.map(n => passages[n]?.plainText || '').filter(Boolean).join(' '),
      },
      pathB: {
        target: plan.optionB?.target,
        label: plan.optionB?.label,
        exclusiveNodes: pathB.exclusiveNodes,
        writes: pathB.writes,
        preMergeValue: preMergeB,
        postMergeValue: postMergeB,
        exclusivePlainText: pathB.exclusiveNodes.map(n => passages[n]?.plainText || '').filter(Boolean).join(' '),
      },
      merge: { passage: mergePassage, overwrites: mergeSets, dynamicEvidence },
      postMerge: {
        maxStepsK: K,
        visitedNodes: [...postBfs.dist.keys()],
        hitFrontierBeyondBound: postBfs.hitFrontierBeyondBound,
        sharedPlainText: [...postBfs.dist.keys()].map(n => passages[n]?.plainText || '').filter(Boolean).join(' '),
        conditionEvaluations,
      },
    },
    judgments,
    passages,
    graph: m1.graph,
  };
}

export function cosineSimilarity(a, b) {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return (na && nb) ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : null;
}

export async function computeSemanticControl(origResult, controlResult, {
  endpoint = 'http://localhost:1234/v1/embeddings',
  model = 'text-embedding-nomic-embed-text-v1.5',
  fetchImpl = globalThis.fetch,
} = {}) {
  const txtA = origResult.alignment.pathA.exclusivePlainText || '';
  const txtB = origResult.alignment.pathB.exclusivePlainText || '';
  const sharedOrig = origResult.alignment.postMerge.sharedPlainText || '';
  const sharedCtrl = controlResult ? (controlResult.alignment.postMerge.sharedPlainText || '') : sharedOrig;

  if (!txtA || !txtB) {
    return { available: false, reason: '路径专属可见文本为空，跳过语义相似度计算。' };
  }
  try {
    const resp = await fetchImpl(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, input: [txtA, txtB, sharedOrig, sharedCtrl] }),
    });
    if (!resp.ok) {
      return { available: false, reason: `Embedding 端点返回 HTTP ${resp.status}，核心静态比较不受影响。` };
    }
    const data = await resp.json();
    const vecs = (data.data || []).sort((x, y) => x.index - y.index).map(x => x.embedding);
    if (vecs.length < 4) {
      return { available: false, reason: 'Embedding 返回向量数量不足。' };
    }
    const exclSim = cosineSimilarity(vecs[0], vecs[1]);
    const sharedSim = cosineSimilarity(vecs[2], vecs[3]);
    return {
      available: true,
      model,
      endpoint,
      extractionMethod: 'static_macro_stripped_union_without_conditional_rendering',
      conditionallyRendered: false,
      exclusiveTextSimilarity: Number(exclSim.toFixed(4)),
      sharedPassageExtractedTextSimilarity: Number(sharedSim.toFixed(4)),
      observation: controlResult
        ? `共享段落提取文本相似度（去宏静态提取，未经条件渲染）为 ${sharedSim.toFixed(4)}；而条件判定从「${origResult.judgments.changes_reachable_outcome.label}」变为「${controlResult.judgments.changes_reachable_outcome.label}」。路径 A/B 专属提取文本相似度为 ${exclSim.toFixed(4)}。`
        : `路径 A 与路径 B 专属提取文本相似度（去宏静态提取，未经条件渲染）为 ${exclSim.toFixed(4)}。`,
    };
  } catch (err) {
    return {
      available: false,
      reason: `本地 Embedding 端点不可达（${err?.message || err}），核心静态比较已完整运行。`,
    };
  }
}
