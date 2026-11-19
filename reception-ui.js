const byId=id=>document.getElementById(id);
const metricLabels={local_rejoin_rate:'局部候选汇合率',cycle_fraction:'循环参与比例',choices_per_node:'每节点选择比例'};
let receptionData;
function add(tag,text,parent){const n=document.createElement(tag);n.textContent=text;parent.append(n);return n;}
function link(label,url,parent){const a=add('a',label,parent);a.href=url;a.target='_blank';a.rel='noopener';return a;}
function selectedEvidence(){
 const box=byId('reception-selected');box.replaceChildren();const id=byId('work').value;const r=receptionData?.stories.find(r=>r.id===id);
 if(!r){add('p','当前作品暂无此层口碑资料。',box);return;}
 add('h3',`${r.title}：来源证据`,box);const q=r.rating;add('p',q.status==='rated'?`IFDB ${q.average.toFixed(2)} / 5 · 纳入平均值 ${q.count_in_average} 个评分 · ${q.count_in_average<10?'评分支持较少':'至少十个评分'}。`:'IFDB 评分未知；不按零分处理。',box);link('IFDB 来源',r.rating_source,box);add('p',`缓存保存时间（UTC）：${r.cache_file_saved_utc}。这是本次缓存的时间，不代表评分统一更新到此时。`,box);
 const c=r.recognition.competition;if(c){add('p',`${c.event} ${c.year} · 第 ${c.place} 名 · ${c.score} 分 · ${c.votes} 票。这是整体游戏评价，未与 IFDB 星级合成。`,box);link('核验的比赛结果',c.source,box);}
 add('p','写作/故事奖项尚未系统核验；未标注不等于没有获奖。',box);
 for(const review of r.reviews){add('p',`${review.reviewer}（${review.date}）：评论肯定部分体验，同时批评人物/世界发展有限、案件收束偏快。此处是单篇评论的人工摘要，不是独立双人质量标注。`,box);link('阅读原评论',review.source,box);}
}
function plot(){
 const metric=byId('reception-metric').value,ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 840 360');svg.setAttribute('role','img');svg.setAttribute('aria-label',`${metricLabels[metric]}与IFDB评分的描述性散点图`);
 const shape=(tag,attrs,text)=>{const n=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);if(text)n.textContent=text;svg.append(n);return n;};
 for(let stars=1;stars<=5;stars++){const y=300-(stars-1)*60;shape('line',{x1:60,y1:y,x2:800,y2:y,stroke:'#e2ddd5'});shape('text',{x:45,y:y+4,'text-anchor':'end','font-size':13},String(stars));}
 shape('line',{x1:60,y1:300,x2:800,y2:300,stroke:'#7a7167'});for(const v of [0,.25,.5,.75,1])shape('text',{x:60+v*740,y:322,'text-anchor':'middle','font-size':13},String(v));shape('text',{x:430,y:348,'text-anchor':'middle','font-size':14},metricLabels[metric]);shape('text',{x:60,y:28,'font-size':14},'IFDB 平均星级（1–5）；每点一部作品');
 for(const r of receptionData.stories.filter(r=>r.rating.status==='rated')){const q=r.rating;const dot=shape('circle',{cx:60+r[metric]*740,cy:300-(q.average-1)*60,r:Math.min(10,3+Math.log1p(q.count_in_average)),fill:q.count_in_average>=10?'#345d50':'#fffdf9',stroke:'#345d50','stroke-width':1.6,opacity:.8});const title=document.createElementNS(ns,'title');title.textContent=`${r.title}: ${q.average.toFixed(2)}/5, n=${q.count_in_average}, ${metricLabels[metric]}=${r[metric].toFixed(3)}`;dot.append(title);}
 byId('reception-chart').replaceChildren(svg);
}
try{
 if(new URLSearchParams(location.search).get('source')==='branches'){byId('reception-status').textContent='口碑试验仅匹配原始 Twine 源码层；没有将其他版本的评分移植到 BRANCHES 提取图。';byId('reception-content').hidden=true;}
 else{const response=await fetch('/reception-study.json');if(!response.ok)throw Error('口碑结果未生成');receptionData=await response.json();const c=receptionData.composition;byId('reception-status').textContent=`35 部合格源码作品中 ${c.rated} 部有评分，${c.unrated_unknown} 部未知；只有 ${c.at_least_10_ratings} 部有至少十个评分。使用已有缓存，并非实时评分。`;
 const table=byId('reception-effects');for(const a of receptionData.associations){const tr=add('tr','',table);for(const value of [metricLabels[a.metric],a.spearman.toFixed(3),`[${a.ci95_creator_bootstrap.map(x=>x.toFixed(3)).join(', ')}]`,a.n_creator_groups])add('td',String(value),tr);}
 const coverage=byId('reception-table');for(const r of [...receptionData.stories].sort((a,b)=>a.title.localeCompare(b.title))){const tr=add('tr','',coverage);const cell=add('td','',tr);link(r.title,r.rating_source,cell);for(const value of [r.genre_group,r.rating.average?.toFixed(2)??'未知',r.rating.count_in_average??'未知',r.rating.status==='unknown'?'未知':r.rating.count_in_average<10?'评分较少':'10+'])add('td',String(value),tr);}
 byId('reception-metric').addEventListener('change',plot);document.addEventListener('study-work-change',selectedEvidence);plot();selectedEvidence();}
}catch(e){byId('reception-status').textContent=`口碑面板暂不可用：${e.message}`;}
