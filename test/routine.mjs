/* routine scenario: draw a block with the mouse, the dialog (days, times, tracker type, goal), move and resize by
   dragging, copy a day, now / next, kept from the tracker, notifications, a phone.
   run: node test/routine.mjs (SHOTS=dir for screenshots) */
import { newPage, sleep, ok, resetData, dbAll, openApp } from "./cdp.mjs";

const SHOTS = process.env.SHOTS;
const q = (P, js) => P.ev(js);
const blocks = async (P) => (await P.ev(dbAll("routine"))).sort((a, b) => a.day - b.day || a.startMin - b.startMin);

const P = await newPage();
await P.send("Emulation.setDeviceMetricsOverride", { width: 1200, height: 800, deviceScaleFactor: 1, mobile: false });
await sleep(800);
await P.ev(`localStorage.clear(); sessionStorage.clear()`);
await P.ev(resetData());
await P.send("Page.reload");
await sleep(1000);
await openApp(P, "routine");
ok("routine open: a week, empty, New in the bar", await q(P, `!document.getElementById('app-routine').hidden && document.querySelectorAll('.rt-col').length === 7 && document.querySelectorAll('.rt-block').length === 0 && !document.getElementById('rt-new').hidden && document.title === 'Routine'`));
ok("today's column marked, the now line in it", await q(P, `document.querySelectorAll('.rt-col.today').length === 1 && !!document.querySelector('.rt-col.today .rt-nowline') && document.querySelector('.rt-col.today').dataset.day === String((new Date().getDay() + 6) % 7)`));

/* the screen point of minute m in the column of day */
const point = async (day, m) => {
  await P.ev(`document.getElementById('rt-week').scrollTop = ${Math.max(0, m - 120)}`);
  await sleep(50);
  return P.ev(`(() => { const r = document.querySelector('.rt-col[data-day="${day}"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + ${m} }; })()`);
};
const mouse = async (type, { x, y }) => P.send("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1 });
async function dragMouse(from, to) {
  await mouse("mousePressed", from);
  for (let i = 1; i <= 5; i++) await mouse("mouseMoved", { x: from.x + ((to.x - from.x) * i) / 5, y: from.y + ((to.y - from.y) * i) / 5 });
  await mouse("mouseReleased", to);
  await sleep(300);
}

// draw 07:00–07:15 on Monday
let a = await point(0, 7 * 60 + 1);
let b = { x: a.x, y: a.y + 14 };
await dragMouse(a, b);
ok("drawing opens the dialog with the span drawn", await q(P, `document.getElementById('rt-edit').open && document.getElementById('rt-from').value === '07:00' && document.getElementById('rt-to').value === '07:15' && document.querySelector('#rt-days .on').dataset.day === '0'`), await q(P, `document.getElementById('rt-from').value + '-' + document.getElementById('rt-to').value`));

// a tracker type and a goal to link
await P.ev(`import('/shared/db.js').then((db) => Promise.all([
  db.put('trackerTypes', { id: 'brush', name: 'Teeth', icon: '🪥', kind: 'activity', rank: 1, archivedAt: null, createdAt: 1, updatedAt: 1 }),
  db.put('goals', { id: 'health', name: 'Health', description: '', parentId: null, rank: 1, kind: 'check', options: {}, doneAt: null, createdAt: 1, updatedAt: 1 }),
]))`);
await P.ev(`document.getElementById('rt-edit').close()`);
await sleep(500);
a = await point(0, 7 * 60 + 1);
await dragMouse(a, { x: a.x, y: a.y + 14 });
await P.ev(`(() => {
  const $ = (id) => document.getElementById(id);
  $('rt-type').value = 'brush'; $('rt-type').dispatchEvent(new Event('change'));
  $('rt-goal').value = 'health'; $('rt-goal').dispatchEvent(new Event('change'));
  $('rt-days').querySelector('[data-day="1"]').click();
  $('rt-colors').querySelector('[data-color=green]').click();
})()`);
ok("tracker type fills an empty name and icon", await q(P, `document.getElementById('rt-name').value === 'Teeth' && document.getElementById('rt-icon').value === '🪥' && !document.getElementById('rt-goal-open').hidden`));
await P.ev(`document.getElementById('rt-form').requestSubmit()`);
await sleep(400);
let list = await blocks(P);
ok("saved on Monday and Tuesday", list.length === 2 && list.map((x) => x.day).join() === "0,1" && list.every((x) => x.startMin === 420 && x.lengthMin === 15 && x.name === "Teeth" && x.icon === "🪥" && x.color === "green" && x.trackerTypeId === "brush" && x.goalId === "health"), JSON.stringify(list));
ok("blocks drawn at their time", await q(P, `(() => { const n = document.querySelector('.rt-col[data-day="0"] .rt-block'); return n && n.style.top === '420px' && n.style.height === '15px' && n.classList.contains('c-green'); })()`));

// a click on empty space: half an hour; a long block with the keyboard-free dialog
a = await point(0, 8 * 60);
await mouse("mousePressed", a);
await mouse("mouseReleased", a);
await sleep(300);
ok("a click: 30 minutes from there", await q(P, `document.getElementById('rt-from').value === '08:00' && document.getElementById('rt-to').value === '08:30'`));
await P.ev(`(() => { const $ = (id) => document.getElementById(id); $('rt-name').value = 'Breakfast'; $('rt-icon').value = '🍳'; $('rt-to').value = '9:00'; $('rt-form').requestSubmit(); })()`);
await sleep(400);
ok("times typed as H:MM", (await blocks(P)).some((x) => x.name === "Breakfast" && x.startMin === 480 && x.lengthMin === 60));

// wrong times are refused
await P.ev(`document.getElementById('rt-new').click()`);
await sleep(150);
await P.ev(`(() => { const $ = (id) => document.getElementById(id); $('rt-name').value = 'x'; $('rt-from').value = '10:00'; $('rt-to').value = '09:00'; $('rt-form').requestSubmit(); })()`);
await sleep(150);
ok("end before start refused", await q(P, `document.getElementById('rt-edit').open && document.getElementById('rt-edit-msg').textContent.includes('end after')`));
await P.ev(`document.getElementById('rt-edit').close()`);

// drag Breakfast to Wednesday 08:30, resize it to 45 min
const breakfast = (await blocks(P)).find((x) => x.name === "Breakfast");
a = await point(0, 8 * 60 + 20);
const wed = await P.ev(`(() => { const r = document.querySelector('.rt-col[data-day="2"]').getBoundingClientRect(); return { x: r.left + r.width / 2 }; })()`);
await dragMouse(a, { x: wed.x, y: a.y + 30 });
let moved = (await blocks(P)).find((x) => x.id === breakfast.id);
ok("dragged to another day and time", moved.day === 2 && moved.startMin === 510 && moved.lengthMin === 60, JSON.stringify(moved));
const edge = await P.ev(`(() => { const r = document.querySelector('[data-id="${breakfast.id}"] .rt-resize').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + 3 }; })()`);
await dragMouse(edge, { x: edge.x, y: edge.y - 15 });
moved = (await blocks(P)).find((x) => x.id === breakfast.id);
ok("resized by its bottom edge (5 min steps)", moved.lengthMin === 45 && moved.startMin === 510, JSON.stringify(moved));
// a click on a block opens it
const c = await P.ev(`(() => { const r = document.querySelector('[data-id="${breakfast.id}"]').getBoundingClientRect(); return { x: r.left + 20, y: r.top + 10 }; })()`);
await mouse("mousePressed", c);
await mouse("mouseReleased", c);
await sleep(300);
ok("a click on a block opens it", await q(P, `document.getElementById('rt-edit').open && document.getElementById('rt-name').value === 'Breakfast' && !document.getElementById('rt-del').hidden`));
// more days on an existing block: copies
await P.ev(`document.getElementById('rt-days').querySelector('[data-day="3"]').click(); document.getElementById('rt-form').requestSubmit()`);
await sleep(400);
ok("more days on a block: a copy there", (await blocks(P)).filter((x) => x.name === "Breakfast").map((x) => x.day).join() === "2,3");

// copy Monday to the weekend (replaces theirs)
await P.ev(`import('/apps/routine/model.js').then((m) => m.add({ name: 'Old', startMin: 600, lengthMin: 60 }, [5]))`);
await sleep(300);
await P.ev(`document.querySelectorAll('.rt-copy-btn')[0].click()`);
await sleep(150);
ok("copy dialog: Monday, its own day off", await q(P, `document.getElementById('rt-copy').open && document.getElementById('rt-copy-title').textContent === 'Copy Monday' && document.querySelector('#rt-copy-days [data-day="0"]').disabled`));
await P.ev(`document.getElementById('rt-copy-weekend').click(); document.getElementById('rt-copy-form').requestSubmit()`);
await sleep(400);
list = await blocks(P);
ok("copied: Saturday's old block replaced, Sunday too", list.filter((x) => x.day === 5).map((x) => x.name).join() === "Teeth" && list.filter((x) => x.day === 6).map((x) => x.name).join() === "Teeth" && list.filter((x) => x.day === 0).length === 1, JSON.stringify(list.map((x) => [x.day, x.name])));

// now / next, kept from the tracker: a block running now on today, the tracker activity covering it
const today = await q(P, `(new Date().getDay() + 6) % 7`);
const nowMin = await q(P, `new Date().getHours() * 60 + new Date().getMinutes()`);
if (nowMin >= 30 && nowMin < 1380) {
  const start = Math.floor((nowMin - 20) / 5) * 5;
  await P.ev(`import('/apps/routine/model.js').then((m) => Promise.all([m.add({ name: 'Focus', icon: '💻', startMin: ${start}, lengthMin: 30, trackerTypeId: 'brush' }, [${today}]), m.add({ name: 'Walk', icon: '🚶', startMin: ${start + 30}, lengthMin: 30 }, [${today}])]))`);
  await P.ev(`import('/shared/db.js').then((db) => db.put('trackerEntries', { id: 'run1', typeId: 'brush', at: new Date().setHours(0, ${start}, 0, 0), endAt: null }))`);
  await sleep(500);
  const nowText = await q(P, `document.getElementById('rt-now').textContent`);
  ok("now and next", nowText.startsWith("Now: 💻 Focus until") && nowText.includes("next 🚶 Walk"), nowText);
  const keptState = await q(P, `[...document.querySelectorAll('.rt-block')].find((n) => n.textContent.includes('Focus')).querySelector('.rt-kept').className`);
  ok("kept: the activity ran over half of it so far", keptState === "rt-kept kept", keptState);
} else console.log("SKIP now / next: too close to midnight");

// notifications: permission granted, on; a block starting this minute notifies once
await P.send("Browser.grantPermissions", { permissions: ["notifications"], origin: "http://localhost:8765" }).catch(() => {});
await P.ev(`document.getElementById('rt-notify').click()`);
await sleep(400);
ok("notify on: saved for this device", await q(P, `document.getElementById('rt-notify').classList.contains('on')`) && (await P.ev(dbAll("device"))).some((r) => r.name === "notify" && r.routine === true), await q(P, `document.getElementById('rt-notify-msg').textContent`));
if (SHOTS) await P.shot(`${SHOTS}/routine.png`);
// a block starting this minute: the page that starts sends its notification (once)
// (straight into the database: the app snaps blocks to 5 minutes, this one must start this very minute)
await P.ev(`import('/shared/db.js').then((db) => db.put('routine', { id: 'stretch', name: 'Stretch', icon: '🧘', day: (new Date().getDay() + 6) % 7, startMin: new Date().getHours() * 60 + new Date().getMinutes(), lengthMin: 5, color: 'blue' }))`);
await P.send("Page.addScriptToEvaluateOnNewDocument", { source: `window.shown = []; window.Notification = class { static permission = "granted"; static requestPermission = async () => "granted"; constructor(t, o) { window.shown.push(t + " | " + o.body); } close() {} };` });
await P.send("Page.reload");
await sleep(2000);
const shown = await q(P, `window.shown`);
ok("notification at the block's start", shown.length === 1 && shown[0].startsWith("🧘 Stretch | "), JSON.stringify(shown));
await openApp(P, "routine");

// a phone: one day with tabs, the bar fits
await P.send("Emulation.setDeviceMetricsOverride", { width: 360, height: 740, deviceScaleFactor: 1, mobile: true });
await sleep(300);
ok("phone: one day shown, tabs", await q(P, `[...document.querySelectorAll('.rt-col')].filter((c) => getComputedStyle(c).display !== 'none').length === 1 && getComputedStyle(document.getElementById('rt-tabs')).display !== 'none'`));
await P.ev(`document.querySelectorAll('#rt-tabs button')[0].click()`);
await sleep(200);
ok("phone: a tab picks the day", await q(P, `[...document.querySelectorAll('.rt-col')].find((c) => getComputedStyle(c).display !== 'none').dataset.day === '0' && document.getElementById('rt-week').scrollWidth <= document.getElementById('rt-week').clientWidth && document.getElementById('bnav').scrollWidth <= document.getElementById('bnav').clientWidth`));
if (SHOTS) await P.shot(`${SHOTS}/routine-phone.png`);

console.log("errors:", P.errors);
await P.close();
process.exit(0);
