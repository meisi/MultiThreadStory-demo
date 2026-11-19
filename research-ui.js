const $=id=>document.getElementById(id);
const labels={continue:'继续',split:'分支',rejoin:'汇合',stop:'观察汇点'};
let data,work,current,history=[],sourceEvidence={};
const cohort=new URLSearchParams(location.search).get('source')==='branches'?'branches':'twine';
$('cohort').value=cohort;$('cohort').addEventListener('change',()=>{location.href='/research.html?source='+$('cohort').value;});
function el(tag,text,parent){const n=document.createElement(tag);n.textContent=text;parent.append(n);return n;}
const fmt=x=>typeof x==='number'?x.toFixed(3):'—';
function filter(){
 const selected=$('work').value;const rows=data.stories.filter(r=>r.primary_eligible&&($('genre').value==='all'||r.genre_group===$('genre').value)&&($('band').value==='All'||r.size_band===$('band').value)&&($('era').value==='all'||(r.era||'unknown')===$('era').value)&&($('completion').value==='all'||($('completion').value==='partial_marker'?r.status==='partial_marker':r.status!=='partial_marker'))).sort((a,b)=>a.body_words-b.body_words);
 $('work').replaceChildren();for(const r of rows){const o=el('option',`${r.title} · ${r.body_words.toLocaleString()} words`,$('work'));o.value=r.id;}
 if(rows.some(r=>r.id===selected))$('work').value=selected;
 if(!rows.length){$('work-meta').textContent='这个分组暂无通过筛选的作品，不能用其他分组替代。';$('current-id').replaceChildren();$('targets').replaceChildren();$('prediction').replaceChildren();$('route').replaceChildren();$('support').textContent='';$('source-meta').textContent='';$('source-evidence').replaceChildren();$('local-graph').replaceChildren();work=null;document.dispatchEvent(new Event('study-work-change'));return;}
 choose();
}
function choose(){work=data.stories.find(r=>r.id===$('work').value);current=work.graph.start;history=[];$('source-meta').replaceChildren();const a=el('a','来源与出处',$('source-meta'));a.href=work.dataset_source;a.target='_blank';a.rel='noopener';el('span',` · 年份 ${work.year||'未知'}${work.source_audit?` · 动态目标 ${work.source_audit.dynamic_targets.length} · 文本转引 ${work.source_audit.transclusions} · 条件命令 ${work.source_audit.conditions}`:''}`,$('source-meta'));$('work-meta').textContent=`${work.genre_group} · ${work.size_band} extracted text · ${work.nodes} labels · ${work.status} · 作者代理 ${work.creator_proxy}（拟合时排除）`;render();document.dispatchEvent(new Event('study-work-change'));}
function prediction(){const feature=data.model?.feature_by_node?.[work.id]?.[current];const p=data.model?.predictions?.[work.id]?.[feature]||{probabilities:{continue:.25,split:.25,rejoin:.25,stop:.25},training_edges_in_group:0,training_creators:0};return {...p,probabilities:$('forecast-model').value==='pooled'?(p.pooled||p.probabilities):p.probabilities};}
function render(){
 const node=work.graph.nodes.find(n=>n.id===current);const p=prediction();renderEvidence();$('current-id').textContent=`${current} · ${labels[node.motif]}`;$('targets').replaceChildren();
 for(const edge of work.graph.edges.filter(e=>e[0]===current)){
  const target=work.graph.nodes.find(n=>n.id===edge[1]);const b=el('button',`→ ${edge[1]}`,$('targets'));
  b.addEventListener('click',()=>{const top=Object.entries(p.probabilities).sort((a,b)=>b[1]-a[1])[0][0];history.push({from:current,to:edge[1],actual:target.motif,suggested:top,model:$('forecast-model').value,prob:p.probabilities[target.motif]});current=edge[1];render();});
 }
 if(!work.graph.edges.some(e=>e[0]===current))el('p','这里没有提取到后续连接。',$('targets'));
 $('prediction').replaceChildren();for(const [type,prob] of Object.entries(p.probabilities)){const row=el('div','',$('prediction'));row.className='distribution';el('span',labels[type],row);const track=el('div','',row);track.className='track';const bar=el('div','',track);bar.className='bar';bar.style.width=`${prob*100}%`;el('span',`${(prob*100).toFixed(1)}%`,row);}
 $('support').textContent=`当前显示：${$('forecast-model').value==='pooled'?'合并基线':'探索性 Genre 条件模型'}。同 genre/当前可见出口数支持 ${p.training_edges_in_group} 条训练边；Genre 条件模型支持少于 10 条时回退到合并分布。只使用当前出口数与 genre；未使用全篇体量或未来入度。以上是静态结构频率，不是质量分数。`;
 $('route').replaceChildren();for(const [i,h] of history.entries()){const tr=el('tr','',$('route'));for(const value of [i+1,`${h.from} → ${h.to}`,labels[h.actual],`${labels[h.suggested]}（${h.model==='pooled'?'合并':'Genre'}）`,`${(h.prob*100).toFixed(1)}%`])el('td',String(value),tr);}
}

function renderComposition(){
 const table=$('size-genre');table.replaceChildren();const head=el('tr','',table);for(const value of ['Genre','Short','Medium','Long'])el('th',value,head);
 for(const genre of ['romance','suspense','sci-fi','mixed']){const tr=el('tr','',table);el('th',genre,tr);for(const band of ['Short','Medium','Long'])el('td',String(data.stories.filter(r=>r.primary_eligible&&r.genre_group===genre&&r.size_band===band).length),tr);}
}
function renderEvidence(){
 const panel=$('source-evidence');panel.replaceChildren();const evidence=sourceEvidence[work.id];
 if(evidence){el('p',`源文件 SHA-256: ${evidence.source_sha256}`,panel);el('p',`原始起点：${evidence.start_original}。以下行号属于解码后的段落正文，不是 HTML 文件行号。`,panel);const refs=evidence.edges.filter(e=>e.from===current);const seen=new Set();for(const e of refs){const key=e.to+'|'+e.decoded_passage_line;if(seen.has(key))continue;seen.add(key);el('p',`${e.from} → ${e.to} · ${e.syntax} · 段落 ${e.source_passage} 第 ${e.decoded_passage_line} 行`,panel);}}
 else el('p','此层暂不提供原始段落坐标；参见来源与解析限制。',panel);
 const candidates=work.regions.filter(r=>r.from===current);if(candidates.length)el('p',`此处局部候选汇合：${[...new Set(candidates.map(r=>r.to))].join('、')}。仅说明不同出口在三条边内可到同一位置；不证明状态或剧情后果相同。`,panel);
 const box=$('local-graph');box.replaceChildren();const parents=[...new Set(work.graph.edges.filter(e=>e[1]===current).map(e=>e[0]))];const children=[...new Set(work.graph.edges.filter(e=>e[0]===current).map(e=>e[1]))];const ns='http://www.w3.org/2000/svg';const svg=document.createElementNS(ns,'svg');const count=Math.max(1,Math.min(8,parents.length),Math.min(8,children.length));const height=Math.max(180,count*45+35);svg.setAttribute('viewBox',`0 0 900 ${height}`);svg.setAttribute('role','img');svg.setAttribute('aria-label','当前段落的相邻图，最多显示八个前驱和八个出口');
 const append=(tag,attrs,text)=>{const n=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);if(text)n.textContent=text;svg.append(n);return n;};
 const node=(id,x,y,active)=>{append('rect',{x:x-125,y:y-16,width:250,height:32,rx:7,fill:active?'#345d50':'#f4efe7',stroke:'#b9b1a7'});append('text',{x,y:y+5,'text-anchor':'middle',fill:active?'white':'#302b27','font-size':13},id.length>30?id.slice(0,28)+'…':id);};
 const cy=height/2;parents.slice(0,8).forEach((id,i)=>{const y=30+i*45;append('line',{x1:275,y1:y,x2:325,y2:cy,stroke:'#a69c90','stroke-width':2});node(id,150,y,false);});children.slice(0,8).forEach((id,i)=>{const y=30+i*45;append('line',{x1:575,y1:cy,x2:625,y2:y,stroke:'#719487','stroke-width':2});node(id,750,y,false);});node(current,450,cy,true);box.append(svg);if(parents.length>8||children.length>8)el('p',`邻居已截取；完整前驱 ${parents.length}、出口 ${children.length} 个。`,box);
}

const names={H1:'体量与选择密度',H2:'Genre 与局部重汇合',H3:'Genre 与观察汇点多样性',H4:'Genre 与循环参与度',H5:'年代与局部重汇合',H6:'跨作者结构预测'};
try{
 const response=await fetch(cohort==='twine'?'/twine-research-study.json':'/research-study.json');if(!response.ok)throw Error('计算结果尚未生成');data=await response.json();const c=data.composition;
 if(cohort==='twine'){try{const e=await fetch('/twine-source-evidence.json');if(e.ok)sourceEvidence=await e.json();}catch{}}
 renderComposition();
 if(cohort==='twine')$('source-credits').textContent='原始 Twine 源文件：IF Archive；目录元数据：IFDB。作品版权归各自作者，原文仅用于本地研究，不执行游戏代码。此层与 BRANCHES 分开分析；所有结果均为探索性。';
 $('model-audit').textContent=data.forecast_audit?'审计修正：原 H6 使用了完整图的当前入度和全篇体量，不能作为无未来信息的预测检验，已撤回该推断。下列为另列的探索性 genre 模型，只使用当前段落的出口数；没有重新挑选显著性检验。':'';
 $('status').textContent=cohort==='twine'?'原始源码层已计算并独立载入；未与第一阶段提取图混合。':'第一阶段 BRANCHES 提取图结果；与原始源码层分开分析。';
 $('composition').textContent=`${c.candidate_count} 个候选项目；${c.parseable} 个可解析；${c.primary_eligible} 个通过预定质量门槛，来自 ${c.creator_groups} 个作者代理分组。`;
 $('coverage').textContent=`通过筛选的体量分布：${JSON.stringify(c.size_bands)}；genre 分布：${JSON.stringify(c.genres)}。筛选未通过的作品不进入主要检验。`;
 $('source-coverage').textContent=data.source_coverage_sensitivity?`严格源码覆盖敏感性子集：${data.source_coverage_sensitivity.n_works} 部（未检出动态目标/转引/脚本块，仍不等于执行验证）。年代分布：${JSON.stringify(c.eras||{})}`:'此提取图层没有可靠原始发表年份，年代比较不可检验。';
 for(const h of data.hypotheses){const card=el('article','',$('hypotheses'));el('strong',`${h.id} · ${names[h.id]}`,card);el('p',h.status==='not_testable'?'当前不可检验':h.status==='pending'?'待完成':'探索性检验已运行',card);if(h.reason)el('p',h.reason,card);const effect=h.effect_adjusted_coefficient??h.effect_spearman??h.effect_romance_minus_suspense??h.effect_pooled_minus_conditioned_log_loss;if(effect!=null)el('p',`效应估计：${fmt(effect)}`,card);if(h.id==='H2'&&effect<0)el('p','方向与“Romance 更易重汇合”的原假设相反。',card);if(h.p_value!=null)el('p',`p=${fmt(h.p_value)} · BH q=${fmt(h.q_value_bh)}`,card);if(h.ci95)el('p',`95% CI [${h.ci95.map(fmt).join(', ')}]`,card);if(h.limitation)el('p',h.limitation,card);}
 const h=data.model;if(h?.scores_macro_work){for(const [name,score] of Object.entries(h.scores_macro_work))el('p',`${name}: ${fmt(score)}`,$('model-scores'));el('strong',h.scores_macro_work.conditioned<h.scores_macro_work.pooled&&h.scores_macro_work.conditioned<h.scores_macro_work.uniform?'当前探索性对照中条件模型损失较低，仍需独立验证。':'当前条件模型未优于全部基线，尚不支持把它当作创作指导。',$('model-scores'));}
 $('forecast-model').addEventListener('change',()=>{if(work)render();});$('era').addEventListener('change',filter);$('completion').addEventListener('change',filter);$('genre').addEventListener('change',filter);$('band').addEventListener('change',filter);$('work').addEventListener('change',choose);$('restart').addEventListener('click',()=>{if(work){current=work.graph.start;history=[];render();}});filter();
}catch(e){$('status').textContent=`研究面板暂不可用：${e.message}`;}
