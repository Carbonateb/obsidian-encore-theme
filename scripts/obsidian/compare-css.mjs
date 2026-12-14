// Compare Encore's computed styles in a running Obsidian between two builds of the CSS,
// to check that a refactor doesn't change how anything looks.
//   git stash && npx sass --no-source-map source/main.scss build/old.css && git stash pop
//   npx sass --no-source-map source/main.scss build/new.css
//   node scripts/obsidian/compare-css.mjs build/old.css build/new.css
// Obsidian must be running with --remote-debugging-port=9222 (see DEVELOPMENT.md).
// It disables the encore-dev snippet, injects each CSS file in turn, and diffs
// getComputedStyle() for every element and ::before/::after, in several states.
// Everything it changes is put back at the end.
import { readFileSync } from 'fs';
import { connect } from './cdp.mjs';

const [oldCss, newCss] = process.argv.slice(2).map(f => readFileSync(f, 'utf8'));
const { send, close } = await connect();

async function ev(expr) {
  const res = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  const r = res.result;
  if (r?.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  return r?.result?.value;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---------- helpers installed in the page ----------
await ev(`(() => {
  const H = window.__encoreVerify = {};
  H.harnessCss = \`*, *::before, *::after { transition: none !important; animation-duration: 0s !important; animation-delay: 0s !important; animation-iteration-count: 1 !important; caret-color: auto !important; }
body { --encore-custom-italic: #102030; --encore-custom-bold: #203040; --encore-custom-h1: #304050; --encore-custom-h2: #405060; --encore-custom-h3: #506070; --encore-custom-h4: #607080; --encore-custom-h5: #708090; --encore-custom-h6: #8090a0; }\`;
  H.inject = (doc) => {
    for (const id of ['encore-verify-harness', 'encore-verify-css']) {
      if (!doc.getElementById(id)) { const s = doc.createElement('style'); s.id = id; doc.head.appendChild(s); }
    }
    doc.getElementById('encore-verify-harness').textContent = H.harnessCss;
  };
  H.setCss = (doc, css) => { H.inject(doc); doc.getElementById('encore-verify-css').textContent = css; };
  H.desc = (el) => {
    const parts = [];
    for (let e = el; e && e.nodeType === 1 && parts.length < 4; e = e.parentElement) {
      let s = e.tagName.toLowerCase();
      if (e.id) s += '#' + e.id;
      if (e.classList.length) s += '.' + [...e.classList].slice(0, 3).join('.');
      if (e.dataset?.type) s += '[data-type=' + e.dataset.type + ']';
      parts.unshift(s);
    }
    return parts.join(' > ');
  };
  H.snap = (doc) => {
    const map = new Map();
    const win = doc.defaultView;
    for (const el of [doc.documentElement, doc.body, ...doc.body.querySelectorAll('*')]) {
      if (el.closest('svg') && el.tagName.toLowerCase() !== 'svg') continue;
      for (const pe of ['', '::before', '::after']) {
        const cs = win.getComputedStyle(el, pe || null);
        if (pe && (cs.content === 'none' || cs.content === 'normal')) continue;
        const o = {};
        for (let i = 0; i < cs.length; i++) { const p = cs[i]; o[p] = cs.getPropertyValue(p); }
        for (const v of ['--h1-color', '--h2-color', '--h6-color', '--bold-color', '--italic-color', '--divider-width', '--divider-color-hover']) o[v] = cs.getPropertyValue(v);
        map.set(el, Object.assign(map.get(el) ?? {}, { [pe]: o }));
      }
    }
    return map;
  };
  H.diff = (a, b) => {
    const out = [];
    for (const [el, pa] of a) {
      // Skip elements that a view re-rendered between the two snapshots
      if (!b.has(el)) continue;
      const pb = b.get(el);
      for (const pe of new Set([...Object.keys(pa), ...Object.keys(pb)])) {
        const x = pa[pe] ?? {}, y = pb[pe] ?? {};
        for (const p of new Set([...Object.keys(x), ...Object.keys(y)])) {
          if (x[p] !== y[p]) out.push({ el: H.desc(el) + pe, prop: p, old: x[p], new: y[p] });
        }
      }
    }
    return out;
  };
})()`);

const results = [];
async function compare(label, docExpr = 'document', extra = async () => {}) {
  await ev(`__encoreVerify.setCss(${docExpr}, ${JSON.stringify(oldCss)})`);
  await extra(); await sleep(400);
  await ev(`__encoreVerify.A = __encoreVerify.snap(${docExpr}); true`);
  await ev(`__encoreVerify.setCss(${docExpr}, ${JSON.stringify(newCss)})`);
  await extra(); await sleep(400);
  // Group identical changes, e.g. one property on every resize handle
  const diffs = await ev(`(() => {
    const H = __encoreVerify; const B = H.snap(${docExpr}); const d = H.diff(H.A, B); H.A = null;
    const g = {};
    for (const x of d) { const k = x.prop + ' | ' + x.el.split(' > ').pop() + ' | ' + x.old + ' -> ' + x.new; (g[k] ??= { n: 0, ex: x.el }).n++; }
    const rows = Object.entries(g).sort((a, b) => b[1].n - a[1].n);
    return { n: d.length, count: B.size, d: rows.slice(0, 150).map(([k, v]) => ({ k, n: v.n, ex: v.ex })) };
  })()`);
  console.log(`${diffs.n ? 'DIFF' : 'same'}  ${label}  (${diffs.n} differences, ${diffs.count} elements)`);
  for (const d of diffs.d) console.log(`      ${d.n}x  ${d.k}   e.g. ${d.ex}`);
  results.push({ label, ...diffs });
}

// ---------- set up ----------
const original = await ev(`(async () => {
  const H = __encoreVerify;
  H.bodyClass = document.body.className;
  H.layout = app.workspace.getLayout();
  H.snippetWasOn = app.customCss.enabledSnippets.has('encore-dev');
  app.customCss.setCssEnabledStatus('encore-dev', false);
  const md = '# Heading 1\\n\\n## Heading 2\\n\\n### Heading 3\\n\\n#### Heading 4\\n\\n##### Heading 5\\n\\n###### Heading 6\\n\\nSome **bold** and *italic* text.\\n\\n- [ ] task\\n- [x] done\\n- [-] cancelled\\n\\n| a | b |\\n|---|---|\\n| 1 | 2 |\\n| 3 | 4 |\\n';
  H.file = app.vault.getAbstractFileByPath('encore-verify-test.md') ?? await app.vault.create('encore-verify-test.md', md);
  const l1 = app.workspace.getLeaf('tab'); await l1.openFile(H.file, { state: { mode: 'source' } });
  const l2 = app.workspace.getLeaf('split', 'vertical'); await l2.openFile(H.file, { state: { mode: 'preview' } });
  const l3 = app.workspace.createLeafBySplit(l2, 'horizontal'); await l3.openFile(H.file, { state: { mode: 'preview' } });
  const l4 = app.workspace.getLeaf('tab'); await l4.setViewState({ type: 'style-settings' });
  H.leaves = [l1, l2, l3, l4];
  // A stand-in Excalidraw view: the theme only looks at data-type
  l3.view.containerEl.setAttribute('data-type', 'excalidraw');
  // Calendar in the right sidebar
  let cal = app.workspace.getLeavesOfType('calendar')[0];
  if (!cal) { cal = app.workspace.getRightLeaf(false); await cal.setViewState({ type: 'calendar' }); H.leaves.push(cal); }
  app.workspace.rightSplit.expand(); app.workspace.revealLeaf(cal);
  const day = document.querySelector('#calendar-container .day.today') ?? document.querySelector('#calendar-container .day');
  day?.classList.add('active', 'encore-verify-added');
  // Dataview stand-ins in the reading view
  const sizer = l2.view.containerEl.querySelector('.markdown-preview-sizer');
  const dv = sizer.createDiv({ cls: 'encore-verify-added' });
  dv.innerHTML = '<div class="dataview dataview-container"><ul class="contains-task-list">'
    + '<li class="dataview task-list-item"><input type="checkbox" class="task-list-item-checkbox"><span>Short task</span></li>'
    + '<li class="dataview task-list-item"><input type="checkbox" class="task-list-item-checkbox"><span>' + 'A long task that should wrap next to its checkbox rather than underneath it. '.repeat(4) + '</span></li>'
    + '<li class="dataview task-list-item"><input type="checkbox" class="task-list-item-checkbox"><span>Parent task</span><ul class="contains-task-list"><li class="dataview task-list-item"><input type="checkbox" class="task-list-item-checkbox"><span>Child task</span></li></ul></li>'
    + '</ul></div><table class="dataview table-view-table"><thead><tr><th>a</th></tr></thead><tbody><tr><td>1</td></tr><tr><td>2</td></tr><tr><td>3</td></tr></tbody></table>';
  // Kanban stand-in
  const kb = document.body.createDiv({ cls: 'kanban-plugin encore-verify-added' });
  kb.innerHTML = '<div class="kanban-plugin__lane"><div class="kanban-plugin__grow-wrap"><textarea>card</textarea></div></div>';
  // Tooltips (normal and Bases filter message)
  document.body.createDiv({ cls: 'tooltip encore-verify-added', text: 'Tooltip' });
  document.body.createDiv({ cls: 'tooltip bases-filter-query-message encore-verify-added', text: 'Bases tooltip' });
  return { bodyClass: H.bodyClass, snippetWasOn: H.snippetWasOn };
})()`);
console.log('Original body classes:', original.bodyClass);
await sleep(1500);

// ---------- body-class variants ----------
const base = original.bodyClass.split(/\s+/).filter(c => !/^(encore-colors-|encore-theme-|theme-dark|theme-light|is-translucent|encore-fancy-headers|encore-translucency)/.test(c));
const variants = [
  ['dark', ['theme-dark']],
  ['light', ['theme-light']],
  ['dark translucent', ['theme-dark', 'is-translucent']],
  ['light translucent', ['theme-light', 'is-translucent']],
  ['dark fancy headers', ['theme-dark', 'encore-fancy-headers']],
  ['light fancy headers', ['theme-light', 'encore-fancy-headers']],
  ['dark fancy headers translucent', ['theme-dark', 'encore-fancy-headers', 'is-translucent', 'encore-translucency']],
  ['dark custom colours', ['theme-dark', 'encore-colors-custom']],
  ['light custom colours', ['theme-light', 'encore-colors-custom']],
  ['dark colourful', ['theme-dark', 'encore-colors-colorful']],
  ['atom light custom colours', ['theme-light', 'encore-theme-light-atom', 'encore-colors-custom']],
  ['obsidian dark custom colours fancy', ['theme-dark', 'encore-theme-dark-obsidian', 'encore-colors-custom', 'encore-fancy-headers']],
  ['flexoki dark fancy', ['theme-dark', 'encore-theme-dark-flexoki', 'encore-fancy-headers']],
  ['glass royale dark fancy', ['theme-dark', 'encore-theme-dark-glass-royale', 'encore-fancy-headers']],
  ['rgb dark', ['theme-dark', 'encore-theme-dark-rgb']],
  ['sterling light colourful', ['theme-light', 'encore-theme-light-sterling', 'encore-colors-colorful']],
];
for (const [label, cls] of variants) {
  await ev(`document.body.className = ${JSON.stringify([...base, ...cls].join(' '))}`);
  await compare(label);
}

// ---------- forced :hover and dragging ----------
await send('DOM.enable'); await send('CSS.enable');
const { root } = (await send('DOM.getDocument', { depth: -1 })).result;
const hoverSelectors = ['.workspace-leaf-resize-handle', '#calendar-container td', '.dataview.table-view-table tbody tr', '.dataview.task-list-item', '.kanban-plugin__grow-wrap > textarea'];
const nodeIds = [];
for (const sel of hoverSelectors) nodeIds.push(...((await send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: sel })).result?.nodeIds ?? []));
for (const nodeId of nodeIds) await send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: ['hover'] });
for (const [label, cls] of [['hover dark', ['theme-dark']], ['hover dark translucent', ['theme-dark', 'is-translucent']], ['hover light', ['theme-light']]]) {
  await ev(`document.body.className = ${JSON.stringify([...base, ...cls].join(' '))}`);
  await compare(label);
}
for (const nodeId of nodeIds) await send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: [] });
await ev(`document.body.className = ${JSON.stringify([...base, 'theme-dark'].join(' '))}; document.querySelectorAll('.workspace-leaf-resize-handle').forEach(e => e.classList.add('is-active', 'encore-verify-active')); true`);
await compare('resize handles while dragging (is-active)');
await ev(`document.querySelectorAll('.encore-verify-active').forEach(e => e.classList.remove('is-active', 'encore-verify-active')); true`);

// ---------- command palette (modal) ----------
for (const [label, cls] of [['command palette', ['theme-dark']], ['command palette translucent', ['theme-dark', 'is-translucent']]]) {
  await ev(`document.body.className = ${JSON.stringify([...base, ...cls].join(' '))}; app.commands.executeCommandById('command-palette:open'); true`);
  await sleep(800);
  const inline = await ev(`document.querySelector('.modal-container .modal-bg')?.getAttribute('style') ?? null`);
  console.log(`      (modal-bg inline style: ${inline})`);
  await compare(label);
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await sleep(500);
}

// ---------- Settings window ----------
await ev(`document.body.className = ${JSON.stringify([...base, 'theme-dark'].join(' '))}; app.setting.open(); true`);
await sleep(2000);
const hasWin = await ev(`!!app.setting.win?.document`);
if (hasWin) {
  await ev(`(async () => { app.setting.openTabById('appearance'); })()`);
  await compare('settings window (appearance)', 'app.setting.win.document');
  await ev(`(async () => { app.setting.openTabById('obsidian-style-settings'); })()`);
  await sleep(800);
  await compare('settings window (style settings)', 'app.setting.win.document');
  await ev(`for (const id of ['encore-verify-harness', 'encore-verify-css']) app.setting.win.document.getElementById(id)?.remove(); app.setting.close(); true`);
} else console.log('Settings window not found, skipped');

// ---------- restore ----------
await ev(`(async () => {
  const H = __encoreVerify;
  document.querySelectorAll('.encore-verify-added').forEach(e => e.classList.contains('day') ? e.classList.remove('active', 'encore-verify-added') : e.remove());
  for (const id of ['encore-verify-harness', 'encore-verify-css']) document.getElementById(id)?.remove();
  for (const l of H.leaves) l.detach();
  if (H.file) await app.vault.delete(H.file);
  document.body.className = H.bodyClass;
  if (H.snippetWasOn) app.customCss.setCssEnabledStatus('encore-dev', true);
  await app.workspace.changeLayout(H.layout);
  delete window.__encoreVerify;
})()`);
console.log('\nRestored.');
close();
