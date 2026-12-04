/* the Routine app: one week template, a column per weekday with the blocks of time given to an activity. the mouse
   draws a block on an empty place, drags a block to another time or day, drags its bottom edge to resize; a tap
   (or a click) opens it. a phone shows one day at a time, picked by the tabs */

import * as model from "./model.js";
import * as tracker from "../tracker/model.js";
import * as goals from "../goals/model.js";
import { startNotifier, notifyOn, setNotify } from "./notify.js";
import { $, el, isTouch } from "../../shared/util.js";
import { openIn } from "../../shared/link.js";

const PX = 1; // pixels per minute: an hour is 60px
let shownDay = model.weekday(Date.now()); // a phone: the day in front
let scrolled = false; // scrolled to the morning (or now) once
let drag = null; // { kind: "new" | "move" | "size", … } of the mouse
let suppressClick = false;

const pad = (n) => String(n).padStart(2, "0");
const md = (t) => {
  const d = new Date(t);
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const report = (e) => alert(e?.message || String(e));

/* ---------- the "now" line at the top ---------- */

function renderNow() {
  const { current, next, nextDay } = model.nowNext();
  const box = $("rt-now");
  box.textContent = "";
  const today = model.weekday(Date.now());
  if (!model.getBlocks().length) return box.append(el("span", "muted", "No blocks yet: draw one on the week with the mouse, or New."));
  if (current) {
    const b = el("b", "", `Now: ${current.icon ? `${current.icon} ` : ""}${current.name}`);
    box.append(b, el("span", "", ` until ${model.hm(current.startMin + current.lengthMin)}`));
  } else box.append(el("span", "muted", "Now: free"));
  if (next) {
    const when = nextDay === today ? model.hm(next.startMin) : `${model.DAYS[nextDay]} ${model.hm(next.startMin)}`;
    box.append(el("span", "muted", " · next "), el("span", "", `${next.icon ? `${next.icon} ` : ""}${next.name} ${when}`));
  }
}

function renderNotify() {
  const on = notifyOn("routine");
  $("rt-notify").classList.toggle("on", on);
  $("rt-notify").setAttribute("aria-pressed", on);
  $("rt-notify").textContent = on ? "🔔 Notify: on" : "🔕 Notify: off";
}

/* ---------- the week ---------- */

/* lanes for overlapping blocks of one day: { block, lane, lanes } */
function layout(list) {
  const out = [];
  let group = [];
  let groupEnd = -1;
  const flush = () => {
    const lanes = Math.max(1, ...group.map((g) => g.lane + 1));
    group.forEach((g) => out.push({ ...g, lanes }));
    group = [];
  };
  for (const b of list) {
    if (b.startMin >= groupEnd) flush();
    const ends = [];
    for (const g of group) ends[g.lane] = Math.max(ends[g.lane] ?? 0, g.block.startMin + g.block.lengthMin);
    let lane = ends.findIndex((e) => e <= b.startMin);
    if (lane === -1) lane = ends.length;
    group.push({ block: b, lane });
    groupEnd = Math.max(groupEnd, b.startMin + b.lengthMin);
  }
  flush();
  return out;
}

function render() {
  renderNow();
  renderNotify();
  const week = model.weekStart();
  const today = model.weekday(Date.now());
  const now = Date.now();

  const tabs = $("rt-tabs");
  tabs.textContent = "";
  const head = $("rt-head");
  head.textContent = "";
  head.append(el("div", "rt-corner"));
  const cols = $("rt-cols");
  cols.textContent = "";
  model.DAYS.forEach((name, day) => {
    const date = week + day * 864e5 + 36e5 * 12; // noon: safe from DST shifts
    const tab = el("button", day === shownDay ? "on" : "", name);
    tab.type = "button";
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-selected", day === shownDay);
    tab.addEventListener("click", () => {
      shownDay = day;
      render();
    });
    tabs.append(tab);

    const h = el("div", `rt-day-head${day === today ? " today" : ""}${day === shownDay ? " on" : ""}`);
    const copy = el("button", "rt-copy-btn", "⧉");
    copy.type = "button";
    copy.title = `Copy ${model.DAY_NAMES[day]} to other days`;
    copy.addEventListener("click", () => openCopy(day));
    h.append(el("span", "rt-day-name", name), el("span", "rt-day-date", md(date)), copy);
    head.append(h);

    const col = el("div", `rt-col${day === today ? " today" : ""}${day === shownDay ? " on" : ""}`);
    col.dataset.day = day;
    for (const { block: b, lane, lanes } of layout(model.blocksOf(day))) col.append(blockNode(b, lane, lanes, now));
    if (day === today) {
      const line = el("div", "rt-nowline");
      line.style.top = `${model.minuteOfDay(now) * PX}px`;
      col.append(line);
    }
    cols.append(col);
  });
  if (!scrolled && !$("app-routine").hidden) {
    scrolled = true;
    $("rt-week").scrollTop = Math.max(0, (Math.min(model.minuteOfDay(now), 7 * 60) - 60) * PX);
  }
}

function blockNode(b, lane, lanes, now) {
  const n = el("div", `rt-block c-${b.color ?? "blue"}`);
  n.dataset.id = b.id;
  n.tabIndex = 0;
  n.style.top = `${b.startMin * PX}px`;
  n.style.height = `${b.lengthMin * PX}px`;
  n.style.left = `${(lane / lanes) * 100}%`;
  n.style.width = `calc(${100 / lanes}% - 2px)`;
  if (b.lengthMin < 30) n.classList.add("short");
  const time = `${model.hm(b.startMin)}–${model.hm(b.startMin + b.lengthMin)}`;
  const k = model.kept(b, now);
  const goal = goals.goalById(b.goalId);
  n.title = [`${b.icon ? `${b.icon} ` : ""}${b.name}`, time, k && `${k.state}: ${k.text}`, goal && `goal: ${goal.name}`].filter(Boolean).join("\n");
  const top = el("div", "rt-block-top");
  top.append(el("span", "rt-block-name", `${b.icon ? `${b.icon} ` : ""}${b.name}`));
  if (k) top.append(el("span", `rt-kept ${k.state}`, k.state === "kept" ? "✓" : k.state === "missed" ? "✗" : "…"));
  n.append(top, el("div", "rt-block-time", time), el("div", "rt-resize"));
  n.addEventListener("keydown", (e) => e.key === "Enter" && openEdit(b));
  return n;
}

/* ---------- mouse: draw, move, resize (5 minute steps) ---------- */

const minuteAt = (col, y) => (y - col.getBoundingClientRect().top) / PX;
const colAt = (x, y) => document.elementFromPoint(x, y)?.closest(".rt-col");

function onDown(e) {
  if (e.button !== 0 || e.pointerType !== "mouse") return; // touch: a tap opens (click below)
  const col = e.target.closest(".rt-col");
  if (!col) return;
  const node = e.target.closest(".rt-block");
  const start = model.snap(minuteAt(col, e.clientY));
  if (!node) drag = { kind: "new", col, day: Number(col.dataset.day), from: start, to: start, x: e.clientX, y: e.clientY, active: false, ghost: null };
  else {
    const b = model.blockById(node.dataset.id);
    if (!b) return;
    // grab: where in the block it was taken (minutes from its start), so it doesn't jump under the pointer
    drag = { kind: e.target.classList.contains("rt-resize") ? "size" : "move", node, b, x: e.clientX, y: e.clientY, active: false, day: b.day, startMin: b.startMin, lengthMin: b.lengthMin, grab: minuteAt(col, e.clientY) - b.startMin };
  }
  e.preventDefault();
}

function onMove(e) {
  if (!drag) return;
  if (!drag.active) {
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return;
    drag.active = true;
    document.body.classList.add("rt-dragging");
    if (drag.kind === "new") {
      drag.ghost = el("div", "rt-block rt-ghost c-blue");
      drag.col.append(drag.ghost);
    } else drag.node.classList.add("dragging");
  }
  if (drag.kind === "new") {
    drag.to = model.snap(minuteAt(drag.col, e.clientY));
    const a = Math.min(drag.from, drag.to);
    const z = Math.max(drag.from, drag.to, a + model.STEP);
    Object.assign(drag.ghost.style, { top: `${a * PX}px`, height: `${(z - a) * PX}px`, left: "0", width: "calc(100% - 2px)" });
    drag.ghost.textContent = `${model.hm(a)}–${model.hm(z)}`;
  } else if (drag.kind === "size") {
    const col = drag.node.parentElement;
    const end = Math.max(drag.b.startMin + model.STEP, model.snap(minuteAt(col, e.clientY) - drag.grab + drag.b.lengthMin));
    drag.lengthMin = Math.min(model.DAY_MIN, end) - drag.b.startMin;
    drag.node.style.height = `${drag.lengthMin * PX}px`;
    drag.node.querySelector(".rt-block-time").textContent = `${model.hm(drag.b.startMin)}–${model.hm(drag.b.startMin + drag.lengthMin)}`;
  } else {
    const col = colAt(e.clientX, e.clientY) ?? drag.node.parentElement;
    if (col !== drag.node.parentElement) col.append(drag.node);
    drag.day = Number(col.dataset.day);
    drag.startMin = Math.max(0, Math.min(model.DAY_MIN - drag.b.lengthMin, model.snap(minuteAt(col, e.clientY) - drag.grab)));
    Object.assign(drag.node.style, { top: `${drag.startMin * PX}px`, left: "0", width: "calc(100% - 2px)" });
    drag.node.querySelector(".rt-block-time").textContent = `${model.hm(drag.startMin)}–${model.hm(drag.startMin + drag.b.lengthMin)}`;
  }
}

function onUp() {
  const d = drag;
  drag = null;
  if (!d) return;
  document.body.classList.remove("rt-dragging");
  suppressClick = true;
  setTimeout(() => (suppressClick = false));
  if (d.kind === "new") {
    d.ghost?.remove();
    // a click: half an hour from there; a drag: the span drawn
    const a = d.active ? Math.min(d.from, d.to) : d.from;
    const z = d.active ? Math.max(d.from, d.to, a + model.STEP) : a + 30;
    return openEdit(null, { day: d.day, startMin: a, lengthMin: Math.min(model.DAY_MIN, z) - a });
  }
  if (!d.active) return openEdit(d.b);
  const patch = d.kind === "size" ? { lengthMin: d.lengthMin } : { day: d.day, startMin: d.startMin };
  model.update(d.b.id, patch).catch(report).finally(render);
}

/* touch: a tap on a block opens it, on an empty place makes one there */
function onClick(e) {
  if (suppressClick || e.pointerType === "mouse") return;
  const node = e.target.closest(".rt-block");
  if (node) return openEdit(model.blockById(node.dataset.id));
  const col = e.target.closest(".rt-col");
  if (col) openEdit(null, { day: Number(col.dataset.day), startMin: Math.floor(minuteAt(col, e.clientY) / 15) * 15, lengthMin: 30 });
}

/* ---------- block dialog ---------- */

let editing = null; // the block; null = a new one
let color = "blue";

const editMsg = (t) => ($("rt-edit-msg").textContent = t);
const pickedDays = () => [...$("rt-days").querySelectorAll("button.on")].map((b) => Number(b.dataset.day));

function dayButtons(box, on) {
  box.textContent = "";
  model.DAYS.forEach((name, day) => {
    const b = el("button", on.includes(day) ? "on" : "", name);
    b.type = "button";
    b.dataset.day = day;
    b.setAttribute("aria-pressed", on.includes(day));
    b.addEventListener("click", () => {
      b.classList.toggle("on");
      b.setAttribute("aria-pressed", b.classList.contains("on"));
    });
    box.append(b);
  });
}

function setColor(c) {
  color = c;
  for (const s of $("rt-colors").children) s.classList.toggle("on", s.dataset.color === c);
}

function openEdit(b, preset = {}) {
  editing = b;
  const v = { name: "", icon: "", day: shownDay, startMin: 8 * 60, lengthMin: 30, color: "blue", trackerTypeId: null, goalId: null, ...preset, ...(b ?? {}) };
  $("rt-edit-title").textContent = b ? "Block" : "New block";
  $("rt-name").value = v.name;
  $("rt-icon").value = v.icon ?? "";
  $("rt-from").value = model.hm(v.startMin);
  $("rt-to").value = model.hm(v.startMin + v.lengthMin);
  dayButtons($("rt-days"), [v.day]);
  setColor(v.color ?? "blue");
  const types = $("rt-type");
  types.textContent = "";
  types.append(new Option("— none —", ""));
  for (const t of tracker.getTypes()) if (t.archivedAt == null || t.id === v.trackerTypeId) types.append(new Option(`${t.icon} ${t.name}`, t.id));
  types.value = v.trackerTypeId ?? "";
  const gs = $("rt-goal");
  gs.textContent = "";
  gs.append(new Option("— none —", ""));
  for (const { goal, depth } of goals.flat()) gs.append(new Option(`${"  ".repeat(depth)}${goal.name}`, goal.id));
  gs.value = goals.goalById(v.goalId) ? v.goalId : "";
  $("rt-goal-open").hidden = !gs.value;
  $("rt-del").hidden = !b;
  $("rt-days-hint").textContent = b ? "More days: copies of this block on them." : "One block on each day picked.";
  editMsg("");
  $("rt-edit").showModal();
  if (!isTouch()) $("rt-name").focus();
}

async function saveEdit(e) {
  e?.preventDefault();
  const startMin = model.parseHm($("rt-from").value);
  const endMin = model.parseHm($("rt-to").value);
  const days = pickedDays();
  let name = $("rt-name").value.trim();
  const type = tracker.typeById($("rt-type").value);
  if (!name && type) name = type.name;
  if (!name) return editMsg("enter a name"), $("rt-name").focus();
  if (!Number.isFinite(startMin) || !Number.isFinite(endMin)) return editMsg("times as HH:MM (24 hours)");
  if (endMin <= startMin) return editMsg("it must end after it starts");
  if (!days.length) return editMsg("pick a day");
  const fields = { name, icon: $("rt-icon").value.trim() || type?.icon || "", startMin, lengthMin: endMin - startMin, color, trackerTypeId: $("rt-type").value || null, goalId: $("rt-goal").value || null };
  try {
    if (editing) {
      // the block stays on its day if that is still picked, else moves to the first one; the other days get copies
      const day = days.includes(editing.day) ? editing.day : days[0];
      await model.update(editing.id, { ...fields, day });
      const more = days.filter((d) => d !== day);
      if (more.length) await model.add(fields, more);
    } else await model.add(fields, days);
    $("rt-edit").close();
  } catch (err) {
    editMsg(err.message);
  }
}

/* ---------- copy a day to other days ---------- */

let copyFrom = 0;

function openCopy(day) {
  copyFrom = day;
  $("rt-copy-title").textContent = `Copy ${model.DAY_NAMES[day]}`;
  dayButtons($("rt-copy-days"), []);
  $("rt-copy-days").querySelector(`[data-day="${day}"]`).disabled = true;
  $("rt-copy-msg").textContent = `${model.blocksOf(day).length} blocks`;
  $("rt-copy").showModal();
}

function pickCopy(days) {
  for (const b of $("rt-copy-days").querySelectorAll("button")) {
    const on = days.includes(Number(b.dataset.day)) && !b.disabled;
    b.classList.toggle("on", on);
    b.setAttribute("aria-pressed", on);
  }
}

async function saveCopy(e) {
  e.preventDefault();
  const to = [...$("rt-copy-days").querySelectorAll("button.on")].map((b) => Number(b.dataset.day));
  if (!to.length) return ($("rt-copy-msg").textContent = "pick the days to copy to");
  try {
    await model.copyDay(copyFrom, to);
    $("rt-copy").close();
  } catch (err) {
    $("rt-copy-msg").textContent = err.message;
  }
}

/* ---------- app ---------- */

export default {
  id: "routine",
  name: "Routine",
  what: "week routine",
  icon: `<svg viewBox="0 0 32 32" aria-hidden="true"><path fill="currentColor" d="M5 3h22v26H5z"/><path stroke="#fff" stroke-width="2.4" d="M9 9h8M9 14h14M9 19h6M9 24h11"/></svg>`,

  init() {
    for (let h = 0; h < 24; h++) {
      const s = el("span", "", `${pad(h)}:00`);
      s.style.top = `${h * 60 * PX}px`;
      document.querySelector("#app-routine .rt-hours").append(s);
    }
    for (const c of model.COLORS) {
      const s = el("button", `rt-swatch c-${c}`);
      s.type = "button";
      s.dataset.color = c;
      s.title = c;
      s.setAttribute("aria-label", c);
      s.addEventListener("click", () => setColor(c));
      $("rt-colors").append(s);
    }
    $("rt-new").addEventListener("click", () => openEdit(null));
    $("rt-form").addEventListener("submit", saveEdit);
    $("rt-edit-cancel").addEventListener("click", () => $("rt-edit").close());
    $("rt-edit-x").addEventListener("click", () => $("rt-edit").close());
    $("rt-type").addEventListener("change", () => {
      const t = tracker.typeById($("rt-type").value);
      if (t && !$("rt-name").value.trim()) $("rt-name").value = t.name;
      if (t && !$("rt-icon").value.trim()) $("rt-icon").value = t.icon;
    });
    $("rt-goal").addEventListener("change", () => ($("rt-goal-open").hidden = !$("rt-goal").value));
    $("rt-goal-open").addEventListener("click", () => {
      const id = $("rt-goal").value;
      $("rt-edit").close();
      openIn("goals", id);
    });
    $("rt-del").addEventListener("click", async () => {
      try {
        await model.remove(editing.id);
        $("rt-edit").close();
      } catch (err) {
        editMsg(err.message);
      }
    });
    $("rt-copy-form").addEventListener("submit", saveCopy);
    $("rt-copy-cancel").addEventListener("click", () => $("rt-copy").close());
    $("rt-copy-x").addEventListener("click", () => $("rt-copy").close());
    $("rt-copy-workdays").addEventListener("click", () => pickCopy([0, 1, 2, 3, 4]));
    $("rt-copy-weekend").addEventListener("click", () => pickCopy([5, 6]));
    $("rt-copy-all").addEventListener("click", () => pickCopy([0, 1, 2, 3, 4, 5, 6]));
    $("rt-notify").addEventListener("click", async () => {
      const msg = await setNotify("routine", !notifyOn("routine"));
      $("rt-notify-msg").textContent = msg ?? "";
      renderNotify();
    });

    $("rt-cols").addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", (e) => drag && e.pointerType === "mouse" && onUp());
    window.addEventListener("keydown", (e) => {
      if (e.key !== "Escape" || !drag) return;
      drag.ghost?.remove();
      drag = null;
      document.body.classList.remove("rt-dragging");
      render();
    });
    $("rt-cols").addEventListener("click", onClick);

    model.subscribe(() => !drag?.active && render());
    // the now line and "now / next" once a minute
    setInterval(() => !$("app-routine").hidden && !document.hidden && !drag && render(), 30000);
    startNotifier().catch(console.error);
  },

  start: () => model.start(),

  show() {
    render();
  },
};
