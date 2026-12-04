/* goals scenario: the tree (subgoals, collapse, move), the measures (check, number, tasks, tracker rule, subgoals),
   delete with subgoals, the navigation setting, a phone. run: node test/goals.mjs (SHOTS=dir for screenshots) */
import { newPage, sleep, ok, resetData, dbAll, openApp } from "./cdp.mjs";

const SHOTS = process.env.SHOTS;
const q = (P, js) => P.ev(js);
const goals = async (P) => (await P.ev(dbAll("goals"))).sort((a, b) => a.rank - b.rank);
const byName = async (P, name) => (await goals(P)).find((g) => g.name === name);

const P = await newPage();
await P.send("Emulation.setDeviceMetricsOverride", { width: 1100, height: 760, deviceScaleFactor: 1, mobile: false });
await sleep(800);
await P.ev(`localStorage.clear(); sessionStorage.clear()`);
await P.ev(resetData());
await P.send("Page.reload");
await sleep(1000);
await openApp(P, "goals");
ok("goals open: empty tree with New goal, New in the bar", await q(P, `!document.getElementById('app-goals').hidden && !!document.querySelector('.gl-empty button') && !document.getElementById('gl-new').hidden && document.title === 'Goal'`));

/* fills the edit dialog and saves: { name, parent (name), kind, options: { id: value } } */
async function edit({ name, parent, kind = "check", fields = {} }) {
  await P.ev(`(() => {
    const $ = (id) => document.getElementById(id);
    if (${JSON.stringify(name)} !== null) $('gl-name').value = ${JSON.stringify(name)};
    ${parent !== undefined ? `$('gl-parent').value = [...$('gl-parent').options].find((o) => o.text.trim() === ${JSON.stringify(parent ?? "— top level —")}).value;` : ""}
    $('gl-kind').value = ${JSON.stringify(kind)}; $('gl-kind').dispatchEvent(new Event('change'));
    for (const [id, v] of Object.entries(${JSON.stringify(fields)})) $(id).value = v;
    $('gl-form').requestSubmit();
  })()`);
  await sleep(300);
}
const tool = (text) => P.ev(`[...document.querySelectorAll('.gl-tools button')].find((b) => b.textContent === ${JSON.stringify(text)}).click()`);
const pick = async (name) => {
  await P.ev(`[...document.querySelectorAll('.gl-row')].find((r) => r.querySelector('.gl-row-name').textContent === ${JSON.stringify(name)}).click()`);
  await sleep(150);
};

await P.ev(`document.getElementById('gl-new').click()`);
await sleep(150);
ok("new goal dialog", await q(P, `document.getElementById('gl-edit').open && document.getElementById('gl-edit-title').textContent === 'New goal'`));
await edit({ name: "Health", kind: "children" });
let all = await goals(P);
ok("saved: a top-level goal", all.length === 1 && all[0].parentId === null && all[0].kind === "children" && all[0].doneAt === null && typeof all[0].rank === "number", JSON.stringify(all));
ok("the new goal is chosen", await q(P, `document.querySelector('.gl-title h2').textContent === 'Health' && document.querySelector('.gl-row.on .gl-row-name').textContent === 'Health'`));

await tool("+ Subgoal");
await sleep(150);
ok("subgoal dialog: under the goal", await q(P, `document.getElementById('gl-edit-title').textContent === 'New subgoal' && document.getElementById('gl-parent').selectedOptions[0].text === 'Health'`));
await edit({ name: "Visit a doctor" });
await pick("Health");
await tool("+ Subgoal");
await sleep(150);
await edit({ name: "Weight", kind: "number", fields: { "gl-start": "90", "gl-current": "88", "gl-target": "80", "gl-unit": "kg" } });
const health = await byName(P, "Health");
const weight = await byName(P, "Weight");
ok("subgoals under it, in order", (await byName(P, "Visit a doctor")).parentId === health.id && weight.parentId === health.id && weight.rank > (await byName(P, "Visit a doctor")).rank && weight.options.target === 80);
ok("tree: indented children", await q(P, `(() => { const r = [...document.querySelectorAll('.gl-row')]; return r.length === 3 && parseInt(r[1].style.paddingLeft) > parseInt(r[0].style.paddingLeft); })()`));
ok("number: 90 → 88 of 80 is 20% (down works)", await q(P, `document.querySelector('.gl-prog .gl-pct').textContent === '20%' && document.querySelector('.gl-prog-text').textContent === '88 / 80 kg'`));
await P.ev(`document.getElementById('gl-now').value = '85'; document.querySelector('.gl-set').requestSubmit()`);
await sleep(300);
ok("number: the value typed in", (await byName(P, "Weight")).options.current === 85 && (await q(P, `document.querySelector('.gl-prog .gl-pct').textContent`)) === "50%");

// check: mark done; the parent (subgoals) averages: (100 + 50) / 2
await pick("Visit a doctor");
await tool("Mark done");
await sleep(300);
ok("marked done", (await byName(P, "Visit a doctor")).doneAt > 0 && (await q(P, `!!document.querySelector('.gl-badge') && document.querySelector('.gl-row.on').classList.contains('done')`)));
await pick("Health");
ok("subgoals: their average", await q(P, `document.querySelector('.gl-prog .gl-pct').textContent === '75%' && document.querySelector('.gl-prog-text').textContent === '1 / 2 subgoals done'`));

// move among siblings, collapse
await pick("Weight");
await tool("↑");
await sleep(300);
ok("↑ moves among the siblings", await q(P, `[...document.querySelectorAll('.gl-tree .gl-row-name')].map((n) => n.textContent).join() === 'Health,Weight,Visit a doctor'`));
await P.ev(`document.querySelector('.gl-row .gl-tog').click()`);
await sleep(100);
ok("collapse hides the subgoals", await q(P, `document.querySelectorAll('.gl-row').length === 1 && document.querySelector('.gl-tog').textContent === '▸'`));
await P.ev(`document.querySelector('.gl-row .gl-tog').click()`);
await sleep(100);

// tracker rule: a type with entries today and yesterday
await P.ev(`import('/shared/db.js').then((db) => {
  const day = new Date().setHours(0, 0, 0, 0), D = 864e5;
  return Promise.all([
    db.put('trackerTypes', { id: 'smk', name: 'Smoked', icon: '🚬', kind: 'event', rank: 1, archivedAt: null, createdAt: day - 3 * D, updatedAt: 1 }),
    db.put('trackerEntries', [{ id: 'e1', typeId: 'smk', at: day - D + 36e5 }, { id: 'e2', typeId: 'smk', at: day - D + 72e5 }, { id: 'e3', typeId: 'smk', at: day - 2 * D + 36e5 }, { id: 'e4', typeId: 'smk', at: Date.now() - 6e4 }]),
  ]);
})`);
await sleep(400);
await P.ev(`document.getElementById('gl-new').click()`);
await sleep(150);
await edit({ name: "Quit smoking", kind: "tracker", fields: { "gl-type": "smk", "gl-op": "max", "gl-value": "1", "gl-measure": "count", "gl-period": "day" } });
const quit = await byName(P, "Quit smoking");
ok("tracker rule saved", quit.kind === "tracker" && quit.options.typeId === "smk" && quit.options.value === 1 && quit.options.op === "max", JSON.stringify(quit.options));
const cells = await q(P, `[...document.querySelectorAll('.gl-cell')].map((c) => c.className.split(' ')[1]).join()`);
// from the type's start (3 days ago): 0 (met), 1 (met), 2 (missed), today 1 (open: at most holds so far)
ok("tracker: a cell a day since the type began, met / missed / today open", cells === "met,met,missed,open", cells);
ok("tracker: rule and today's value", await q(P, `document.querySelector('.gl-rule').textContent === '🚬 Smoked: at most ×1 a day' && document.querySelector('.gl-prog-text').textContent.startsWith('today ×1 · 2 of 3 days met')`), await q(P, `document.querySelector('.gl-prog-text').textContent`));

// tasks: the share of linked tasks done
await P.ev(`import('/shared/db.js').then((db) => db.put('tasks', [{ id: 't1', name: 'a', description: '', status: 'done', rank: 1, goalId: ${JSON.stringify(quit.id)} }, { id: 't2', name: 'b', description: '', status: 'new', rank: 2, goalId: ${JSON.stringify(quit.id)} }]))`);
await tool("Edit");
await sleep(150);
ok("edit dialog filled", await q(P, `document.getElementById('gl-name').value === 'Quit smoking' && document.getElementById('gl-kind').value === 'tracker' && !document.getElementById('gl-opt-tracker').hidden && document.getElementById('gl-opt-number').hidden`));
await edit({ name: null, kind: "tasks" });
ok("tasks: share done", await q(P, `document.querySelector('.gl-prog-text').textContent === '1 / 2 tasks done' && document.querySelector('.gl-prog .gl-pct').textContent === '50%'`));

// a goal can't go under itself; moving to another parent
await tool("Edit");
await sleep(150);
ok("parent list: not itself", await q(P, `![...document.getElementById('gl-parent').options].some((o) => o.text.trim() === 'Quit smoking')`));
await edit({ name: null, parent: "Health", kind: "tasks" });
ok("moved under another goal: last there", (await byName(P, "Quit smoking")).parentId === health.id && (await q(P, `[...document.querySelectorAll('.gl-tree .gl-row-name')].map((n) => n.textContent).join()`)) === "Health,Weight,Visit a doctor,Quit smoking", await q(P, `[...document.querySelectorAll('.gl-tree .gl-row-name')].map((n) => n.textContent).join()`));
ok("path above the title", await q(P, `document.querySelector('.gl-path button').textContent === 'Health'`));
if (SHOTS) await P.shot(`${SHOTS}/goals.png`);

// other pages hear it
const Q = await newPage();
await Q.send("Emulation.setDeviceMetricsOverride", { width: 1100, height: 760, deviceScaleFactor: 1, mobile: false });
await sleep(1200);
await openApp(Q, "goals");
ok("another page: the same tree", (await q(Q, `document.querySelectorAll('.gl-row').length`)) === 4);

// delete with the subgoals
await pick("Health");
await P.ev(`window.confirm = (m) => (window.asked = m, true)`);
await tool("Delete");
await sleep(400);
ok("delete: asked with the count, the subtree gone", (await q(P, `window.asked`)) === 'Delete "Health" and its 3 subgoals?' && (await goals(P)).length === 0);
await sleep(600);
ok("another page: gone too", (await q(Q, `document.querySelectorAll('.gl-row').length`)) === 0);
await Q.close();

// navigation: hide an app on this device
await openApp(P, "settings");
await P.ev(`document.querySelector('#set-nav [data-value=goals]').click()`);
await sleep(300);
ok("navigation: Goal hidden from the bar", await q(P, `document.querySelector('#bnav [data-view=goals]').hidden && !document.querySelector('#set-nav [data-value=goals]').classList.contains('on')`));
await P.send("Page.reload");
await sleep(1000);
ok("navigation: still hidden after a reload, the others shown", await q(P, `document.querySelector('#bnav [data-view=goals]').hidden && !document.querySelector('#bnav [data-view=board]').hidden`));
await P.ev(`document.querySelector('#bnav [data-view=settings]').click()`);
await sleep(300);
await P.ev(`document.querySelector('#set-nav [data-value=goals]').click()`);
await sleep(300);
ok("navigation: shown again", await q(P, `!document.querySelector('#bnav [data-view=goals]').hidden`));

// links: a task for a goal (from the goal), its chip on the card opens the goal, the goal lists it, the filter
await P.ev(`import('/apps/goals/model.js').then((m) => m.add({ name: 'YouTube 10k', kind: 'tasks' }))`);
await openApp(P, "goals");
await sleep(300);
await pick("YouTube 10k");
await P.ev(`[...document.querySelectorAll('.gl-sec-head button')].find((b) => b.textContent === '+ Task').click()`);
await sleep(500);
const yt = await byName(P, "YouTube 10k");
ok("+ Task: the board's dialog, the goal chosen", await q(P, `!document.getElementById('app-board').hidden && document.getElementById('bd-task').open && document.getElementById('bd-goal').value === ${JSON.stringify(yt.id)} && document.getElementById('bd-goal').selectedOptions[0].text === 'YouTube 10k'`));
await P.ev(`document.getElementById('bd-name').value = 'Record a video'; document.getElementById('bd-task-form').requestSubmit()`);
await sleep(400);
await P.ev(`document.getElementById('bd-new').click()`);
await sleep(150);
await P.ev(`document.getElementById('bd-name').value = 'Buy milk'; document.getElementById('bd-task-form').requestSubmit()`);
await sleep(400);
const tasks = await P.ev(dbAll("tasks"));
ok("the task has the goal, the other none", tasks.find((t) => t.name === "Record a video").goalId === yt.id && tasks.find((t) => t.name === "Buy milk").goalId === null, JSON.stringify(tasks));
ok("card: the goal chip", await q(P, `[...document.querySelectorAll('.bd-card')].filter((c) => c.querySelector('.bd-goal-chip')).map((c) => c.querySelector('.bd-name').textContent + ':' + c.querySelector('.bd-goal-chip').textContent).join() === 'Record a video:◎ YouTube 10k'`));
ok("filter: shown when there are goals", await q(P, `!document.getElementById('bd-bar').hidden`));
await P.ev(`document.getElementById('bd-filter').value = ${JSON.stringify(yt.id)}; document.getElementById('bd-filter').dispatchEvent(new Event('change'))`);
await sleep(150);
ok("filter: the goal's tasks only", await q(P, `[...document.querySelectorAll('.bd-card .bd-name')].map((n) => n.textContent).join() === 'Record a video'`));
await P.ev(`document.getElementById('bd-filter').value = 'none'; document.getElementById('bd-filter').dispatchEvent(new Event('change'))`);
await sleep(150);
// a, b: tasks of a deleted goal count as having none
ok("filter: no goal (or a deleted one)", (await q(P, `[...document.querySelectorAll('.bd-card .bd-name')].map((n) => n.textContent).sort().join()`)) === "Buy milk,a,b");
await P.ev(`document.getElementById('bd-filter').value = ''; document.getElementById('bd-filter').dispatchEvent(new Event('change'))`);
await sleep(150);
await P.ev(`document.querySelector('.bd-goal-chip').click()`);
await sleep(400);
ok("chip opens the goal", await q(P, `!document.getElementById('app-goals').hidden && document.querySelector('.gl-title h2').textContent === 'YouTube 10k'`));
ok("goal: its tasks listed, progress from them", await q(P, `[...document.querySelectorAll('.gl-task .gl-row-name')].map((n) => n.textContent).join() === 'Record a video' && document.querySelector('.gl-prog-text').textContent === '0 / 1 tasks done'`));
await P.ev(`document.querySelector('.gl-task').click()`);
await sleep(400);
ok("a task in the goal opens on the board", await q(P, `!document.getElementById('app-board').hidden && document.getElementById('bd-task').open && document.getElementById('bd-name').value === 'Record a video'`));
await P.ev(`document.getElementById('bd-status').value = 'done'; document.getElementById('bd-task-form').requestSubmit()`);
await sleep(400);
ok("status change keeps the goal", (await P.ev(dbAll("tasks"))).find((t) => t.name === "Record a video").goalId === yt.id);
if (SHOTS) await P.shot(`${SHOTS}/goals-board.png`);
await openApp(P, "goals");
ok("goal: 100% once the task is done", await q(P, `document.querySelector('.gl-prog .gl-pct').textContent === '100%'`));
if (SHOTS) await P.shot(`${SHOTS}/goals-tasks.png`);
await P.ev(`import('/apps/goals/model.js').then((m) => m.remove(${JSON.stringify(yt.id)}))`);
await sleep(300);

// a phone: the tree, then a goal with a way back; the bar shows icons only
await P.ev(`import('/apps/goals/model.js').then(async (m) => { const [g] = await m.add({ name: 'Family' }); await m.add({ name: 'Call parents weekly', parentId: g.id }); })`);
await P.send("Emulation.setDeviceMetricsOverride", { width: 360, height: 740, deviceScaleFactor: 1, mobile: true });
await openApp(P, "goals");
await sleep(300);
ok("phone: the tree only", await q(P, `getComputedStyle(document.getElementById('gl-tree')).display !== 'none' && getComputedStyle(document.getElementById('gl-detail')).display === 'none'`));
ok("phone: bar icons only, fits", await q(P, `getComputedStyle(document.querySelector('.bnav-btn span')).display === 'none' && document.getElementById('bnav').scrollWidth <= document.getElementById('bnav').clientWidth`));
if (SHOTS) await P.shot(`${SHOTS}/goals-phone-tree.png`);
await pick("Family");
ok("phone: the goal, with Back", await q(P, `getComputedStyle(document.getElementById('gl-tree')).display === 'none' && getComputedStyle(document.querySelector('.gl-back')).display !== 'none' && document.querySelector('.gl-title h2').textContent === 'Family'`));
ok("phone: nothing wider than the screen", await q(P, `document.getElementById('gl-detail').scrollWidth <= document.getElementById('gl-detail').clientWidth`));
if (SHOTS) await P.shot(`${SHOTS}/goals-phone-detail.png`);
await P.ev(`document.querySelector('.gl-back').click()`);
await sleep(150);
ok("phone: back to the tree", await q(P, `getComputedStyle(document.getElementById('gl-tree')).display !== 'none'`));

console.log("errors:", P.errors);
await P.close();
process.exit(0);
