/* calendar scenario: a month of days with their tasks (a task's date, no time of day): drag from "No date" onto a
   day, to another day and back, a click on a day makes a task (the board's dialog over the calendar), the date on the
   board with its picker, a phone. run: node test/calendar.mjs (SHOTS=dir for screenshots) */
import { newPage, sleep, ok, resetData, dbAll, openApp } from "./cdp.mjs";

const SHOTS = process.env.SHOTS;
const q = (P, js) => P.ev(js);
const task = async (P, name) => (await P.ev(dbAll("tasks"))).find((t) => t.name === name);

const P = await newPage();
await P.send("Emulation.setDeviceMetricsOverride", { width: 1300, height: 820, deviceScaleFactor: 1, mobile: false });
await sleep(800);
await P.ev(`localStorage.clear(); sessionStorage.clear()`);
await P.ev(resetData());
await P.send("Page.reload");
await sleep(1000);

const ymd = (off = 0) => q(P, `(() => { const d = new Date(); d.setDate(d.getDate() + ${off}); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); })()`);
const today = await ymd();
// a day of this month other than today, for the drops
const other = await q(P, `(() => { const d = new Date(); d.setDate(d.getDate() > 15 ? d.getDate() - 3 : d.getDate() + 3); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); })()`);
await P.ev(`import('/shared/db.js').then((db) => db.put('tasks', [
  { id: 'tA', name: 'Dentist', description: '', status: 'planned', rank: 1, goalId: null, date: '${today}' },
  { id: 'tB', name: 'Write post', description: '', status: 'new', rank: 2, goalId: null, date: null },
  { id: 'tC', name: 'Old done', description: '', status: 'done', rank: 3, goalId: null, date: null },
]))`);
await sleep(300);
await openApp(P, "calendar");
ok("calendar: the month, no day / week views", await q(P, `!document.getElementById('app-calendar').hidden && !document.getElementById('cl-views') && document.querySelectorAll('.cl-cell').length % 7 === 0 && document.querySelectorAll('.cl-cell').length >= 28 && /^[A-Z][a-z]+ \\d{4}$/.test(document.getElementById('cl-title').textContent) && document.title === 'Calendar'`));
ok("today marked, its task in it", await q(P, `document.querySelector('.cl-cell.today').dataset.date === '${today}' && [...document.querySelectorAll('.cl-cell.today .cl-chip')].map((n) => n.textContent).join() === 'Dentist'`));
ok("No date: open tasks without a date only", await q(P, `[...document.querySelectorAll('.cl-side .cl-chip')].map((n) => n.textContent).join() === 'Write post'`));

const mouse = (type, { x, y }) => P.send("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1 });
async function dragMouse(from, to) {
  await mouse("mousePressed", from);
  for (let i = 1; i <= 6; i++) await mouse("mouseMoved", { x: from.x + ((to.x - from.x) * i) / 6, y: from.y + ((to.y - from.y) * i) / 6 });
  await mouse("mouseReleased", to);
  await sleep(400);
}
const centre = (sel) => q(P, `(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + Math.min(r.height / 2, 12) }; })()`);
const cellPoint = (date) => q(P, `(() => { const r = document.querySelector('.cl-cell[data-date="${date}"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.bottom - 10 }; })()`);

// No date -> a day: the date of that day, new -> planned
await dragMouse(await centre(".cl-side .cl-chip"), await cellPoint(other));
let post = await task(P, "Write post");
ok("dragged from No date onto a day: its date, planned", post.date === other && post.status === "planned", JSON.stringify(post));
ok("shown in that day, gone from No date", await q(P, `[...document.querySelectorAll('.cl-cell[data-date="${other}"] .cl-chip')].map((n) => n.textContent).join() === 'Write post' && !document.querySelector('.cl-side .cl-chip')`));
if (SHOTS) await P.shot(`${SHOTS}/calendar.png`);

// a day -> another day, then back to No date
await dragMouse(await centre(`.cl-cell[data-date="${other}"] .cl-chip`), await cellPoint(today));
ok("dragged to another day", (await task(P, "Write post")).date === today && (await q(P, `[...document.querySelectorAll('.cl-cell.today .cl-chip')].map((n) => n.textContent).join()`)) === "Dentist,Write post");
await dragMouse(await centre(`.cl-cell.today .cl-chip[data-id=tB]`), await centre(".cl-side h3"));
post = await task(P, "Write post");
ok("dragged back to No date: no date", post.date === null && post.status === "planned");

// a click on a task opens it over the calendar; a click on an empty place of a day makes a task for that day
const a = await centre(`.cl-chip[data-id=tA]`);
await mouse("mousePressed", a);
await mouse("mouseReleased", a);
await sleep(300);
ok("a click opens the task over the calendar, its date in the dialog", await q(P, `document.getElementById('bd-task').open && document.getElementById('bd-name').value === 'Dentist' && document.getElementById('bd-date').value === '${today}' && !document.getElementById('app-calendar').hidden`));
await P.ev(`document.getElementById('bd-status').value = 'done'; document.getElementById('bd-task-form').requestSubmit()`);
await sleep(400);
ok("done: crossed out, still in its day", await q(P, `document.querySelector('.cl-chip[data-id=tA]').classList.contains('s-done')`));
const empty = await cellPoint(other);
await mouse("mousePressed", empty);
await mouse("mouseReleased", empty);
await sleep(300);
ok("a click on a day: a new planned task for it", await q(P, `document.getElementById('bd-task').open && document.getElementById('bd-task-title').textContent === 'New task' && document.getElementById('bd-date').value === '${other}' && document.getElementById('bd-status').value === 'planned'`));
await P.ev(`document.getElementById('bd-name').value = 'Gym'; document.getElementById('bd-task-form').requestSubmit()`);
await sleep(400);
ok("saved with the day, in the calendar and on the board", (await task(P, "Gym")).date === other && (await q(P, `!!document.querySelector('.cl-cell[data-date="${other}"] .cl-chip')`)));

// months
await P.ev(`document.getElementById('cl-next').click()`);
await sleep(100);
const next = await q(P, `document.getElementById('cl-title').textContent`);
await P.ev(`document.getElementById('cl-today').click()`);
await sleep(100);
ok("next month, back to today", next !== (await q(P, `document.getElementById('cl-title').textContent`)) && (await q(P, `!!document.querySelector('.cl-cell.today')`)));

// the board: the date on the card, the dialog's picker and checks
await openApp(P, "board");
ok("board: the card shows its day", await q(P, `[...document.querySelectorAll('.bd-card')].find((c) => c.querySelector('.bd-name').textContent === 'Gym').querySelector('.bd-when-meta').textContent === '📅 ${other}'`));
await P.ev(`[...document.querySelectorAll('.bd-card')].find((c) => c.querySelector('.bd-name').textContent === 'Gym').click()`);
await sleep(200);
ok("dialog: a date field, the picker, no times", await q(P, `!!document.getElementById('bd-date-pick') && document.getElementById('bd-date-sys').type === 'date' && !document.getElementById('bd-from') && !document.getElementById('bd-to')`));
await P.ev(`window.picked = null; HTMLInputElement.prototype.showPicker = function () { window.picked = this.id + ':' + this.value; }; document.getElementById('bd-date-pick').click()`);
ok("the picker gets the field's date", (await q(P, `window.picked`)) === `bd-date-sys:${other}`);
await P.ev(`(() => { const s = document.getElementById('bd-date-sys'); s.value = '2027-01-15'; s.dispatchEvent(new Event('change')); })()`);
ok("the picked date goes into the field as YYYY-MM-DD", (await q(P, `document.getElementById('bd-date').value`)) === "2027-01-15");
await P.ev(`document.getElementById('bd-date').value = '20270116'; document.getElementById('bd-task-form').requestSubmit()`);
await sleep(400);
ok("typed without dashes: saved as YYYY-MM-DD", (await task(P, "Gym")).date === "2027-01-16");
await P.ev(`[...document.querySelectorAll('.bd-card')].find((c) => c.querySelector('.bd-name').textContent === 'Gym').click()`);
await sleep(200);
await P.ev(`document.getElementById('bd-date').value = '2026-13-01'; document.getElementById('bd-task-form').requestSubmit()`);
await sleep(200);
ok("a wrong date is refused", await q(P, `document.getElementById('bd-task').open && document.getElementById('bd-task-msg').textContent.includes('YYYY-MM-DD')`));
await P.ev(`document.getElementById('bd-when-clear').click(); document.getElementById('bd-task-form').requestSubmit()`);
await sleep(400);
ok("× clears the date", (await task(P, "Gym")).date === null);

// a phone: the month fits, no side list
await P.send("Emulation.setDeviceMetricsOverride", { width: 360, height: 740, deviceScaleFactor: 1, mobile: true });
await openApp(P, "calendar");
await sleep(300);
ok("phone: the month fits, no side list", await q(P, `getComputedStyle(document.getElementById('cl-side')).display === 'none' && document.getElementById('cl-month').scrollWidth <= document.getElementById('cl-month').clientWidth && document.getElementById('bnav').scrollWidth <= document.getElementById('bnav').clientWidth`));
if (SHOTS) await P.shot(`${SHOTS}/calendar-phone.png`);

console.log("errors:", P.errors);
await P.close();
process.exit(0);
