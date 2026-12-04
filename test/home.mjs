/* home tiles: drag to reorder with the mouse (press and move) and a finger (hold, then move); one record written,
   the click after a drag doesn't open the tile, a quick finger swipe scrolls instead. run: node test/home.mjs */
import { newPage, sleep, ok, resetData, dbAll } from "./cdp.mjs";

const SHOTS = process.env.SHOTS;
const P = await newPage();
await P.send("Emulation.setDeviceMetricsOverride", { width: 1100, height: 700, deviceScaleFactor: 1, mobile: false });
await sleep(800);
await P.ev(`localStorage.clear(); sessionStorage.clear()`);
await P.ev(resetData([{ name: "Note", url: "#/notes" }, { name: "Track", url: "#/tracker" }, { name: "Kanban", url: "#/board" }, { name: "Site", url: "https://s1.test/" }]));
await P.send("Page.reload");
await sleep(1000);

const order = () => P.ev(`[...document.querySelectorAll('#home-grid .tile[data-id] .tile-name')].map((n) => n.textContent).join()`);
const dbOrder = async () => (await P.ev(dbAll("actions"))).sort((a, b) => a.rank - b.rank).map((a) => a.name).join();
const at = (name, side = 0.5) => P.ev(`(() => { const t = [...document.querySelectorAll('#home-grid .tile[data-id]')].find((n) => n.querySelector('.tile-name').textContent === '${name}'); const r = t.getBoundingClientRect(); return { x: r.left + r.width * ${side}, y: r.top + r.height / 2 }; })()`);
const mouse = (type, { x, y }) => P.send("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1 });

ok("tiles in order", (await order()) === "Note,Track,Kanban,Site");
const before = await P.ev(dbAll("actions"));

// the mouse: Site before Note
let from = await at("Site");
let to = await at("Note", 0.2);
await mouse("mousePressed", from);
for (let i = 1; i <= 8; i++) await mouse("mouseMoved", { x: from.x + ((to.x - from.x) * i) / 8, y: from.y + ((to.y - from.y) * i) / 8 });
ok("while dragging: a ghost, the drop bar before Note", await P.ev(`!!document.querySelector('.tile-ghost') && document.querySelector('.drop-before .tile-name')?.textContent === 'Note'`));
if (SHOTS) await P.shot(`${SHOTS}/home-drag.png`);
await mouse("mouseReleased", to);
await sleep(500);
ok("mouse: moved to the front", (await order()) === "Site,Note,Track,Kanban" && (await dbOrder()) === "Site,Note,Track,Kanban");
const after = await P.ev(dbAll("actions"));
const changed = after.filter((a) => a.updatedAt !== before.find((b) => b.id === a.id).updatedAt).map((a) => a.name);
ok("one record written (the moved one)", changed.join() === "Site", JSON.stringify(changed));
ok("the drop didn't open anything", await P.ev(`!document.getElementById('home').hidden && location.href.endsWith('test.html')`), await P.ev(`location.href`));

// a plain click still opens a tile
await P.ev(`document.querySelector('#home-grid .tile.app[data-app=tracker]').click()`);
await sleep(300);
ok("a click opens the tile", await P.ev(`!document.getElementById('app-tracker').hidden`));
await P.ev(`document.querySelector('#bnav [data-view=home]').click()`);
await sleep(300);

// the mouse: Note after Kanban (to the end)
from = await at("Note");
to = await at("Kanban", 0.8);
await mouse("mousePressed", from);
for (let i = 1; i <= 8; i++) await mouse("mouseMoved", { x: from.x + ((to.x - from.x) * i) / 8, y: from.y + ((to.y - from.y) * i) / 8 });
await mouse("mouseReleased", to);
await sleep(500);
ok("mouse: after the last one", (await order()) === "Site,Track,Kanban,Note");

// Escape cancels
from = await at("Site");
to = await at("Note", 0.8);
await mouse("mousePressed", from);
for (let i = 1; i <= 4; i++) await mouse("mouseMoved", { x: from.x + ((to.x - from.x) * i) / 4, y: from.y });
await P.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
await mouse("mouseReleased", to);
await sleep(400);
ok("Escape cancels", (await order()) === "Site,Track,Kanban,Note" && !(await P.ev(`document.querySelector('.tile-ghost')`)));

// a finger: hold, then move; a quick swipe does nothing
await P.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
const touch = (type, p) => P.send("Input.dispatchTouchEvent", { type, touchPoints: p ? [{ x: p.x, y: p.y }] : [] });
from = await at("Note");
to = await at("Site", 0.2);
await touch("touchStart", from);
for (let i = 1; i <= 6; i++) await touch("touchMove", { x: from.x + ((to.x - from.x) * i) / 6, y: from.y + ((to.y - from.y) * i) / 6 });
await touch("touchEnd");
await sleep(400);
ok("finger: a quick swipe doesn't move a tile", (await order()) === "Site,Track,Kanban,Note");
await touch("touchStart", from);
await sleep(600);
for (let i = 1; i <= 6; i++) await touch("touchMove", { x: from.x + ((to.x - from.x) * i) / 6, y: from.y + ((to.y - from.y) * i) / 6 });
await touch("touchEnd");
await sleep(500);
ok("finger: hold, then move", (await order()) === "Note,Site,Track,Kanban", await order());
ok("no context menu after the hold", await P.ev(`!document.querySelector('.menu:not([hidden])')`));

console.log("errors:", P.errors);
await P.close();
process.exit(0);
