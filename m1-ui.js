const byId = id => document.getElementById(id);

const tierLabels = {
  ending_evidence_no_partial_marker: '有终点证据且无片段标记（非已验证完整）',
  explicit_partial: '明确片段 / demo 标记',
  unverified: '未见终点或片段标记（未知）',
};

const roleLabels = {
  exploration_return: '探索返回（exploration_return）',
  converging: '局部汇合（converging）',
  diverging: '分叉未汇合（diverging）',
  same_target_state: '同目标状态分歧（same_target_state）',
  customization: '自定义 / 外观设置（customization）',
  interface_meta: '界面 / 元选项（interface_meta）',
};

const consequenceLabels = {
  state_persists_after_merge: '汇合后状态条件持续（state_persists_after_merge）',
  history_read_after_merge: '汇合后读取历史路径（history_read_after_merge）',
  state_read_before_merge_only: '仅汇合前读取状态（state_read_before_merge_only）',
  state_read_beyond_bound: '超出 K=25 范围外读取（state_read_beyond_bound）',
  display_only: '仅文本插值显示（display_only）',
  state_set_never_read: '赋值后未见读取（state_set_never_read）',
  structural_divergence: '结构分叉无差异变量（structural_divergence）',
  none_detected: '未检出状态或历史差异（none_detected）',
  unanalyzable: '暂不支持状态解析 / Chapbook（unanalyzable）',
};

let m1Data;

function add(tag, text, parent) {
  const n = document.createElement(tag);
  n.textContent = text;
  parent.append(n);
  return n;
}

function renderCounts(tbodyId, counts, labelMap) {
  const tbody = byId(tbodyId);
  tbody.replaceChildren();
  for (const [k, v] of Object.entries(counts).sort((a, b) => b[1] - a[1])) {
    const tr = add('tr', '', tbody);
    add('td', labelMap[k] || k, tr);
    add('td', String(v), tr);
  }
}

function renderGroupRows(tbody, labelPrefix, groups) {
  for (const [k, g] of Object.entries(groups || {})) {
    const tr = add('tr', '', tbody);
    add('td', `${labelPrefix}: ${k}`, tr);
    add('td', String(g.works), tr);
    add('td', String(g.choice_points), tr);
    add('td', `${(g.exploration_return_rate * 100).toFixed(1)}%`, tr);
    add('td', `${(g.converging_rate * 100).toFixed(1)}%`, tr);
    add('td', `${(g.diverging_rate * 100).toFixed(1)}%`, tr);
    add('td', `${(g.persisting_among_rejoin_or_same * 100).toFixed(1)}%`, tr);
  }
}

function selectedWorkM1() {
  const box = byId('m1-selected');
  if (!box) return;
  box.replaceChildren();
  const id = byId('work')?.value;
  const w = m1Data?.works.find(x => x.id === id);
  if (!w) {
    add('p', '当前作品暂无 M1 选择角色与后果数据。', box);
    return;
  }
  add('h3', `${w.title}：M1 证据摘要`, box);
  const cpCov = w.choice_point_coverage_counts || {};
  const analyzable = cpCov.analyzable || 0;
  const limLocal = cpCov.limited_local || 0;
  add(
    'p',
    `格式：${w.format} · 选择点置信度：${analyzable}/${w.choice_point_count} 完全静态可分析（${limLocal} 个局部含 JS/动态跳转） · 完成度证据层：${tierLabels[w.completion_tier] || w.completion_tier}（检出终点标记 ${w.ending_evidence_hits_count} 处，片段标记 ${w.catalogue_partial_hits_count + w.source_partial_hits_count} 处）。`,
    box,
  );
  const roles = Object.entries(w.role_counts).map(([k, v]) => `${roleLabels[k] || k}: ${v}`).join('；') || '无';
  const conseqs = Object.entries(w.consequence_counts).map(([k, v]) => `${consequenceLabels[k] || k}: ${v}`).join('；') || '无';
  add('p', `选择点总数：${w.choice_point_count}。角色分布：${roles}。`, box);
  add('p', `后果标签分布：${conseqs}。`, box);
  if (w.persistence_distances.length) {
    const minD = Math.min(...w.persistence_distances);
    const maxD = Math.max(...w.persistence_distances);
    add('p', `汇合后持续距离（K≤25 静态步数）：共 ${w.persistence_distances.length} 处，范围 ${minD}–${maxD} 步。`, box);
  }
}

try {
  if (new URLSearchParams(location.search).get('source') === 'branches') {
    byId('m1-status').textContent = 'M1 选择角色与后果持续性分析仅适用于原始 Twine 源码层；BRANCHES CSV 不含状态赋值，未在此合并展示。';
    byId('m1-content').hidden = true;
  } else {
    const resp = await fetch('/m1-choice-consequences.json');
    if (!resp.ok) throw Error('M1 结果未生成');
    m1Data = await resp.json();
    const cov = m1Data.choice_point_coverage_counts || {};
    byId('m1-status').textContent = `已分析 ${m1Data.work_count} 部合格原始 Twine 作品、共 ${m1Data.choice_point_count} 个静态选择点（其中 ${cov.analyzable || 0} 个局部完全静态可分析，${cov.limited_local || 0} 个局部含 JS/动态目标；界限 D=${m1Data.bounds.D_exploration_or_merge}，K=${m1Data.bounds.K_persistence}）。疑似后果承载候选 ${m1Data.consequence_bearing_candidates} 个，未检出后果的探索/汇合导航 ${m1Data.navigation_no_detected_consequence} 个。`;
    renderCounts('m1-completion-table', m1Data.completion_tiers, tierLabels);
    renderCounts('m1-roles-table', m1Data.role_counts, roleLabels);
    renderCounts('m1-consequences-table', m1Data.consequence_counts, consequenceLabels);
    const grpBody = byId('m1-groups-table');
    if (grpBody) {
      grpBody.replaceChildren();
      renderGroupRows(grpBody, 'Genre', m1Data.by_genre);
      renderGroupRows(grpBody, '体量', m1Data.by_size);
    }
    document.addEventListener('study-work-change', selectedWorkM1);
    selectedWorkM1();
  }
} catch (e) {
  byId('m1-status').textContent = `M1 面板暂不可用：${e.message}`;
}
