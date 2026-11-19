import { paths, initialPassage, analyze, repair, toTwee } from './model.js';
import { createStoryMap } from './story-map.js';
const $ = id => document.getElementById(id);
let selected = 'maya', result = null;
const storyMap = createStoryMap({
  onPath(path) { selected = path; render(false); },
  onInspectMerge() { $('workbench').scrollIntoView({ behavior: 'smooth' }); $('passage').focus({ preventScroll: true }); }
});
for (const path of paths) $('history-' + path.id).textContent = path.history;
function paragraph(parent, text, className) {
  const p = document.createElement('p'); p.textContent = text; if (className) p.className = className; parent.append(p);
}
function inspect() {
  const { conflicts, consequenceRisk } = analyze($('passage').value, $('preserve').checked);
  const box = $('analysis'); box.replaceChildren();
  box.className = conflicts.length || consequenceRisk ? 'analysis warning' : 'analysis neutral';
  const title = document.createElement('strong');
  title.textContent = conflicts.length ? `${conflicts.length} ownership conflict${conflicts.length === 1 ? '' : 's'} found` : consequenceRisk ? 'A consequence may be lost' : 'No recognized ownership conflict'; box.append(title);
  for (const conflict of conflicts) {
    paragraph(box, `Path ${conflict.path === 'maya' ? 'A' : 'B'} · “${conflict.quote}”`, 'evidence'); paragraph(box, conflict.message); paragraph(box, `Incoming history evidence: “${conflict.evidence}”`, 'evidence');
  }
  if (consequenceRisk) paragraph(box, 'This passage omits the key. Check that the ownership choice still affects access.');
  if (!conflicts.length && !consequenceRisk) paragraph(box, 'The sample rules found no matching claim. This is not a general consistency guarantee.');
  $('word-count').textContent = `${$('passage').value.trim().split(/\s+/).filter(Boolean).length} words`;
}
function render(updateMap = true) {
  for (const path of paths) { const tab = $('tab-' + path.id); tab.setAttribute('aria-selected', String(selected === path.id)); tab.tabIndex = selected === path.id ? 0 : -1; }
  const target = $('preview-text'); target.setAttribute('aria-labelledby', 'tab-' + selected); target.replaceChildren();
  if (!result) {
    paragraph(target, $('passage').value || 'Write a proposed passage to preview it.');
    $('result-note').textContent = 'Original passage · Inspect it, then suggest a repair.';
  } else {
    if (result.shared) paragraph(target, result.shared);
    if (result.variants[selected]) paragraph(target, result.variants[selected], 'conditional-span');
    $('result-note').textContent = !$('preserve').checked && $('strategy').value !== 'separate' ? 'Tradeoff: ownership is not expressed; entry remains unresolved.' : 'Highlighted text follows this history. Review the wording before export.';
  }
  $('export').disabled = !result;
  if (updateMap) storyMap.update({ result, passage: $('passage').value, conflicts: analyze($('passage').value, $('preserve').checked).conflicts });
}
function invalidate() { result = null; inspect(); render(); }
$('passage').addEventListener('input', invalidate);
$('preserve').addEventListener('change', invalidate);
$('strategy').addEventListener('change', () => {
  $('strategy-hint').textContent = $('strategy').value === 'separate' ? 'Keep each continuation independent when a shared scene would erase too much.' : 'Keep the setting shared; let the action follow each history.'; invalidate();
});
$('analyze').addEventListener('click', inspect);
$('repair').addEventListener('click', () => { result = repair($('preserve').checked, $('strategy').value); render(); });
for (const path of paths) $('tab-' + path.id).addEventListener('click', () => { selected = path.id; render(); storyMap.setPath(selected); });
document.querySelector('.tabs').addEventListener('keydown', event => {
  if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') { event.preventDefault(); selected = selected === 'maya' ? 'player' : 'maya'; render(); storyMap.setPath(selected); $('tab-' + selected).focus(); }
});
$('export').addEventListener('click', () => {
  if (!result) return;
  const url = URL.createObjectURL(new Blob([toTwee(result)], { type: 'text/plain;charset=utf-8' }));
  const a = document.createElement('a'); a.href = url; a.download = 'the-laboratory.twee'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
});
$('reset').addEventListener('click', () => { $('passage').value = initialPassage; $('preserve').checked = true; $('strategy').value = 'conditional'; $('strategy-hint').textContent = 'Keep the setting shared; let the action follow each history.'; selected = 'maya'; invalidate(); storyMap.reset(); });
$('passage').value = initialPassage; invalidate();
