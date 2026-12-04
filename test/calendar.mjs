/* calendar scenario: tasks with a time by week / day / month, drawing a new one (the board's dialog over the
   calendar), drag and resize, dropping a task without a time in, the overlays (routine, tracker), the task's time on
   the board, notifications, a phone. run: node test/calendar.mjs (SHOTS=dir for screenshots) */
import { newPage, sleep, ok, resetData, dbAll, openApp } from "./cdp.mjs";

const SHOTS = process.env.SHOTS;
const q = (P, js) => P.ev(js);
const tasks = async (P) => await P.ev(dbAll("tasks"));
const task = async (P, name) => (await tasks(P)).find((t) => t.name === name);

const P = await newPage();
await P.send("Emulation.setDeviceMetricsOverride", { width: 1300, height: 820, deviceScaleFactor: 1, mobile: false });
await sleep(800);
await P.ev(`localStorage.clear(); sessionStorage.clear()`);
await P.ev(resetData());
await P.send("Page.reload");
await sleep(1000);

const day0 = await q(P, `new Date().setHours(0, 0, 0, 0)`); // today
const wd = await q(P, `(new Date().getDay() + 6) % 7`);
const monday = await q(P, `(() => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ${wd}); return d.getTime(); })()`);
const at = (dayStart, h, m = 0) => q(P, `(() => { const d = new Date(${dayStart}); d.setHours(${h}, ${m}, 0, 0); return d.getTime(); })()`);
const wed = await q(P, `(() => { const d = new Date(${monday}); d.setDate(d.getDate() + 2); return d.getTime(); })()`);

await P.ev(`import('/shared/db.js').then(async (db) => {
  await db.put('tasks', [
    { id: 'tA', name: 'Dentist', description: '', status: 'planned', rank: 1, goalId: null, startAt: ${await at(day0, 9)}, endAt: ${await at(day0, 10)} },
    { id: 'tB', name: 'Write post', description: '', status: 'new', rank: 2, goalId: null, startAt: null, endAt: null },
    { id: 'tC', name: 'Old done', description: '', status: 'done', rank: 3, goalId: null, startAt: null, endAt: null },
  ]);
  await db.put('routine', { id: 'r1', name: 'Breakfast', icon: '🍳', day: ${wd}, startMin: 480, lengthMin: 30, color: 'orange' });
  await db.put('trackerTypes', { id: 'wk', name: 'Work', icon: '💻', kind: 'activity', rank: 1, archivedAt: null, createdAt: 1 });
  await db.put('trackerEntries', { id: 'e1', typeId: 'wk', at: ${await at(day0, 11)}, endAt: ${await at(day0, 12, 30)} });
})`);
await sleep(300);
await openApp(P, "calendar");
ok("calendar: a week, title, New in the bar", await q(P, `!document.getElementById('app-calendar').hidden && document.querySelectorAll('.cl-col').length === 7 && /^\\d{4}-\\d\\d-\\d\\d – \\d\\d-\\d\\d$/.test(document.getElementById('cl-title').textContent) && !document.getElementById('cl-new').hidden && document.title === 'Calendar'`), await q(P, `document.getElementById('cl-title').textContent`));
ok("the timed task at its place", await q(P, `(() => { const n = document.querySelector('.cl-col[data-day="${day0}"] .cl-task[data-id=tA]'); return n && n.style.top === '540px' && n.style.height === '60px'; })()`));
ok("side list: open tasks without a time only", await q(P, `[...document.querySelectorAll('.cl-side-task .cl-side-name')].map((n) => n.textContent).join() === 'Write post'`));
ok("overlays: the routine behind, the tracker activity on the edge", await q(P, `!!document.querySelector('.cl-col[data-day="${day0}"] .cl-plan.c-orange') && document.querySelector('.cl-col[data-day="${day0}"] .cl-fact').style.height === '90px'`));
await P.ev(`document.getElementById('cl-plan').click(); document.getElementById('cl-fact').click()`);
await sleep(100);
ok("overlays: off", await q(P, `!document.querySelector('.cl-plan') && !document.querySelector('.cl-fact')`));
await P.ev(`document.getElementById('cl-plan').click(); document.getElementById('cl-fact').click()`);

const point = async (dayStart, m) => {
  await P.ev(`document.querySelector('.cl-week').scrollTop = ${Math.max(0, m - 200)}`);
  await sleep(50);
  return P.ev(`(() => { const r = document.querySelector('.cl-col[data-day="${dayStart}"]').getBoundingClientRect(); return { x: r.left + r.width / 3, y: r.top + ${m} }; })()`);
};
const mouse = (type, { x, y }) => P.send("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1 });
async function dragMouse(from, to) {
  await mouse("mousePressed", from);
  for (let i = 1; i <= 6; i++) await mouse("mouseMoved", { x: from.x + ((to.x - from.x) * i) / 6, y: from.y + ((to.y - from.y) * i) / 6 });
  await mouse("mouseReleased", to);
  await sleep(400);
}

// draw 14:00–15:30 today: the board's dialog over the calendar
let a = await point(day0, 14 * 60 + 1);
await dragMouse(a, { x: a.x, y: a.y + 89 });
ok("drawing opens the task dialog over the calendar, planned, the time filled", await q(P, `!document.getElementById('app-calendar').hidden && document.getElementById('bd-task').open && document.getElementById('bd-status').value === 'planned' && document.getElementById('bd-from').value === '14:00' && document.getElementById('bd-to').value === '15:30' && document.getElementById('bd-date').value === '${await q(P, `(() => { const d = new Date(${day0}); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); })()`)}'`), await q(P, `[document.getElementById('bd-date').value, document.getElementById('bd-from').value, document.getElementById('bd-to').value].join(' ')`));
await P.ev(`document.getElementById('bd-name').value = 'Gym'; document.getElementById('bd-task-form').requestSubmit()`);
await sleep(400);
let gym = await task(P, "Gym");
ok("saved as a task with its time", gym && gym.status === "planned" && gym.startAt === (await at(day0, 14)) && gym.endAt === (await at(day0, 15, 30)), JSON.stringify(gym));
ok("in the calendar", await q(P, `!!document.querySelector('.cl-task[data-id="${gym.id}"]')`));

// move it to 16:00, then resize to 17:30
a = await q(P, `(() => { const r = document.querySelector('.cl-task[data-id="${gym.id}"]').getBoundingClientRect(); return { x: r.left + 20, y: r.top + 20 }; })()`);
await dragMouse(a, { x: a.x, y: a.y + 120 });
gym = await task(P, "Gym");
ok("dragged: same length, 2 hours later", gym.startAt === (await at(day0, 16)) && gym.endAt === (await at(day0, 17, 30)), JSON.stringify([gym.startAt, gym.endAt]));
a = await q(P, `(() => { const r = document.querySelector('.cl-task[data-id="${gym.id}"] .cl-resize').getBoundingClientRect(); return { x: r.left + 20, y: r.top + 3 }; })()`);
await dragMouse(a, { x: a.x, y: a.y + 30 });
gym = await task(P, "Gym");
ok("resized by the bottom edge", gym.startAt === (await at(day0, 16)) && gym.endAt === (await at(day0, 18)), JSON.stringify([gym.startAt, gym.endAt]));

// a click on a task opens it, over the calendar
await P.ev(`document.querySelector('.cl-week').scrollTop = 400`);
await sleep(50);
a = await q(P, `(() => { const r = document.querySelector('.cl-task[data-id=tA]').getBoundingClientRect(); return { x: r.left + 20, y: r.top + 20 }; })()`);
await mouse("mousePressed", a);
await mouse("mouseReleased", a);
await sleep(300);
ok("a click opens the task", await q(P, `document.getElementById('bd-task').open && document.getElementById('bd-name').value === 'Dentist' && !document.getElementById('app-calendar').hidden`));
await P.ev(`document.getElementById('bd-status').value = 'done'; document.getElementById('bd-task-form').requestSubmit()`);
await sleep(400);
ok("done: crossed out, still there", await q(P, `document.querySelector('.cl-task[data-id=tA]').classList.contains('s-done')`));

// drop a task without a time on Wednesday 10:00
a = await q(P, `(() => { const r = document.querySelector('.cl-side-task').getBoundingClientRect(); return { x: r.left + 30, y: r.top + 10 }; })()`);
const target = await point(wed, 10 * 60 + 2);
await dragMouse(a, target);
const post = await task(P, "Write post");
ok("dropped in: an hour there, new → planned", post.startAt === (await at(wed, 10)) && post.endAt === (await at(wed, 11)) && post.status === "planned", JSON.stringify(post));
ok("side list now empty", await q(P, `!document.querySelector('.cl-side-task')`));
if (SHOTS) await P.shot(`${SHOTS}/calendar-week.png`);

// day and month views, navigation
await P.ev(`document.querySelector('#cl-views [data-view=day]').click()`);
await sleep(200);
ok("day view: one column", await q(P, `document.querySelectorAll('.cl-col').length === 1`));
await P.ev(`document.getElementById('cl-next').click()`);
await sleep(100);
ok("day view: next day", await q(P, `document.querySelector('.cl-col').dataset.day === String(${await q(P, `(() => { const d = new Date(${day0}); d.setDate(d.getDate() + 1); return d.getTime(); })()`)})`));
await P.ev(`document.getElementById('cl-today').click(); document.querySelector('#cl-views [data-view=month]').click()`);
await sleep(200);
ok("month view: 42 days, the tasks in their days", await q(P, `document.querySelectorAll('.cl-cell').length === 42 && [...document.querySelector('.cl-cell[data-day="${day0}"]').querySelectorAll('.cl-cell-task')].map((n) => n.textContent).join() === '09:00 Dentist,16:00 Gym'`));
if (SHOTS) await P.shot(`${SHOTS}/calendar-month.png`);
a = await q(P, `(() => { const r = document.querySelector('.cl-cell[data-day="${wed}"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.bottom - 8 }; })()`);
await mouse("mousePressed", a);
await mouse("mouseReleased", a);
await sleep(300);
ok("month: a click on a day makes a task at 09:00", await q(P, `document.getElementById('bd-task').open && document.getElementById('bd-from').value === '09:00' && document.getElementById('bd-to').value === '10:00'`));
await P.ev(`document.getElementById('bd-task').close()`);
await P.ev(`document.querySelector('.cl-cell[data-day="${day0}"] .cl-cell-num').click()`);
await sleep(200);
ok("month: the day number opens the day", await q(P, `document.querySelectorAll('.cl-col').length === 1 && document.querySelector('.cl-col').dataset.day === '${day0}'`));

// the board: the time on the card; clearing it takes the task out of the calendar
await openApp(P, "board");
ok("board: the card shows its time", await q(P, `[...document.querySelectorAll('.bd-card')].find((c) => c.querySelector('.bd-name').textContent === 'Gym').querySelector('.bd-when-meta').textContent.endsWith('16:00–18:00')`));
await P.ev(`[...document.querySelectorAll('.bd-card')].find((c) => c.querySelector('.bd-name').textContent === 'Gym').click()`);
await sleep(200);
await P.ev(`document.getElementById('bd-when-clear').click(); document.getElementById('bd-task-form').requestSubmit()`);
await sleep(400);
gym = await task(P, "Gym");
ok("time cleared on the board", gym.startAt === null && gym.endAt === null);
await P.ev(`[...document.querySelectorAll('.bd-card')].find((c) => c.querySelector('.bd-name').textContent === 'Gym').click()`);
await sleep(200);
await P.ev(`document.getElementById('bd-date').value = '2026-13-01'; document.getElementById('bd-from').value = '10:00'; document.getElementById('bd-task-form').requestSubmit()`);
await sleep(200);
ok("a wrong date is refused", await q(P, `document.getElementById('bd-task').open && document.getElementById('bd-task-msg').textContent.includes('YYYY-MM-DD')`));
await P.ev(`document.getElementById('bd-task').close()`);
await openApp(P, "calendar");
ok("calendar: the task went to the side list", await q(P, `[...document.querySelectorAll('.cl-side-task .cl-side-name')].map((n) => n.textContent).join() === 'Gym'`));

// notifications: a task starting now notifies (the page that starts sends it)
await P.ev(`document.getElementById('cl-notify').click()`);
await sleep(300);
await P.send("Browser.grantPermissions", { permissions: ["notifications"], origin: "http://localhost:8765" }).catch(() => {});
await P.ev(`document.getElementById('cl-notify').click()`);
await sleep(300);
ok("notify on for the calendar", (await P.ev(dbAll("device"))).some((r) => r.name === "notify" && r.calendar === true), await q(P, `document.getElementById('cl-notify-msg').textContent`));
await P.ev(`import('/apps/board/model.js').then((m) => m.add({ name: 'Call mom', status: 'planned', startAt: Date.now() - 5000, endAt: Date.now() + 18e5 }))`);
await P.send("Page.addScriptToEvaluateOnNewDocument", { source: `window.shown = []; window.Notification = class { static permission = "granted"; static requestPermission = async () => "granted"; constructor(t, o) { window.shown.push(t + " | " + o.body); } close() {} };` });
await P.send("Page.reload");
await sleep(2000);
const shown = await q(P, `window.shown`);
ok("notification at the task's start", shown.length === 1 && shown[0].startsWith("📅 Call mom | "), JSON.stringify(shown));

// a phone: the bar wraps, no side list, the day fits
await P.send("Emulation.setDeviceMetricsOverride", { width: 360, height: 740, deviceScaleFactor: 1, mobile: true });
await openApp(P, "calendar");
await P.ev(`document.querySelector('#cl-views [data-view=day]').click()`);
await sleep(300);
ok("phone: day view fits, no side list", await q(P, `getComputedStyle(document.getElementById('cl-side')).display === 'none' && document.querySelector('.cl-week').scrollWidth <= document.querySelector('.cl-week').clientWidth && document.getElementById('bnav').scrollWidth <= document.getElementById('bnav').clientWidth`));
if (SHOTS) await P.shot(`${SHOTS}/calendar-phone.png`);

console.log("errors:", P.errors);
await P.close();
process.exit(0);
