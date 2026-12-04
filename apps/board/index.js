/* the Board app: a kanban board (new / planned / work / hold / done) */

import * as model from "./model.js";
import * as goals from "../goals/model.js";
import { $, el, fmtTime, isTouch } from "../../shared/util.js";
import { parseDate } from "../../shared/time.js";
import { onOpen, openIn } from "../../shared/link.js";

const report = (e) => {
  const t = $("bd-toast");
  $("bd-toast-text").textContent = e?.message || String(e);
  t.hidden = false;
  clearTimeout(report.timer);
  report.timer = setTimeout(() => (t.hidden = true), 8000);
};

/* ---------- columns and cards ---------- */

let drag = null; // { id, card, ghost, x, y, dx, dy, active, status, before }
let shown = "new"; // on a phone one column at a time: the tab picked above them
let dirty = false; // changes that arrived during a drag, drawn when it ends
let goalFilter = ""; // "": every task, "none": the tasks without a goal, else a goal id (with its subgoals)

/* a select of goals: the first option, then the tree indented */
function goalOptions(sel, first, extra = []) {
  const value = sel.value;
  sel.textContent = "";
  for (const [v, text] of [first, ...extra]) sel.append(new Option(text, v));
  for (const { goal, depth } of goals.flat()) sel.append(new Option(`${"\u00a0\u00a0".repeat(depth)}${goal.name}${goal.doneAt != null ? " ✓" : ""}`, goal.id));
  sel.value = value;
  if (sel.value !== value) sel.value = first[0];
}

function shownTasks(status) {
  const list = model.inColumn(status);
  if (!goalFilter) return list;
  if (goalFilter === "none") return list.filter((t) => !goals.goalById(t.goalId));
  const ids = new Set(goals.subtree(goalFilter).map((g) => g.id));
  return list.filter((t) => ids.has(t.goalId));
}

function render() {
  if (drag?.active) return (dirty = true);
  dirty = false;
  $("bd-bar").hidden = !goals.getGoals().length;
  goalOptions($("bd-filter"), ["", "all"], [["none", "— no goal —"]]);
  goalFilter = $("bd-filter").value;
  const cols = $("bd-cols");
  // the columns are drawn anew: each list keeps where it was scrolled to (a move, a change from another page)
  const scroll = new Map([...cols.querySelectorAll(".bd-col")].map((c) => [c.dataset.status, c.querySelector(".bd-list").scrollTop]));
  const left = cols.scrollLeft;
  cols.textContent = "";
  $("bd-tabs").textContent = "";
  for (const status of model.STATUSES) {
    const tasks = shownTasks(status);
    const tab = el("button", status === shown ? "on" : "", `${model.STATUS_NAMES[status]} ${tasks.length}`);
    tab.type = "button";
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-selected", status === shown);
    tab.addEventListener("click", () => {
      shown = status;
      render();
    });
    $("bd-tabs").append(tab);
    const col = el("section", `bd-col bd-${status}${status === shown ? " on" : ""}`);
    col.dataset.status = status;
    const head = el("div", "bd-head");
    head.append(el("span", "bd-col-name", model.STATUS_NAMES[status]), el("span", "bd-count", String(tasks.length)));
    if (status === "new") {
      const add = el("button", "bd-add", "+");
      add.title = "New task";
      add.addEventListener("click", () => openTask(null));
      head.append(add);
    }
    const list = el("div", "bd-list");
    for (const t of tasks) list.append(card(t));
    if (!tasks.length) list.append(el("div", "bd-none", "—"));
    col.append(head, list);
    cols.append(col);
    list.scrollTop = scroll.get(status) ?? 0;
  }
  cols.scrollLeft = left;
}

function card(t) {
  const c = el("div", "bd-card");
  c.dataset.id = t.id;
  c.tabIndex = 0;
  const handle = el("span", "bd-handle", "⋮⋮");
  handle.title = "Drag to move";
  c.append(handle, el("div", "bd-name", t.name));
  if (t.description) c.append(el("div", "bd-desc", t.description));
  const goal = goals.goalById(t.goalId);
  if (goal) {
    const chip = el("button", "bd-goal-chip", `◎ ${goal.name}`);
    chip.type = "button";
    chip.title = "Open the goal";
    chip.addEventListener("click", (e) => {
      e.stopPropagation();
      if (!c.dataset.noclick) openIn("goals", goal.id);
    });
    c.append(chip);
  }
  if (t.date) c.append(el("div", "bd-meta bd-when-meta", `📅 ${t.date}`));
  c.append(el("div", "bd-meta", fmtTime(t.updatedAt)));
  c.addEventListener("click", () => !c.dataset.noclick && openTask(t));
  c.addEventListener("keydown", (e) => e.key === "Enter" && openTask(t));
  return c;
}

/* ---------- drag and drop (pointer events: mouse and touch) ---------- */

/* the mouse drags a card by any point, a finger only by the handle (the rest of the card scrolls the column) */
$("bd-cols").addEventListener("pointerdown", (e) => {
  const c = e.target.closest(".bd-card");
  if (!c || e.button !== 0) return;
  if (e.pointerType !== "mouse" && !e.target.closest(".bd-handle")) return;
  const r = c.getBoundingClientRect();
  drag = { id: c.dataset.id, card: c, ghost: null, x: e.clientX, y: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, active: false, status: null, before: null, pointer: e.pointerId };
});

window.addEventListener("pointermove", (e) => {
  if (!drag || e.pointerId !== drag.pointer) return;
  if (!drag.active) {
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
    drag.active = true;
    const r = drag.card.getBoundingClientRect();
    drag.ghost = drag.card.cloneNode(true);
    drag.ghost.classList.add("bd-ghost");
    drag.ghost.style.width = `${r.width}px`;
    document.body.append(drag.ghost);
    drag.card.classList.add("dragging");
    document.body.classList.add("bd-dragging");
  }
  e.preventDefault();
  drag.ghost.style.left = `${e.clientX - drag.dx}px`;
  drag.ghost.style.top = `${e.clientY - drag.dy}px`;
  target(e.clientX, e.clientY);
});

/* column and the card to drop before under the pointer; draws the drop mark */
function target(x, y) {
  document.querySelectorAll(".drop-before, .drop-after, .drop-end").forEach((n) => n.classList.remove("drop-before", "drop-after", "drop-end"));
  drag.status = drag.before = null;
  const col = document.elementFromPoint(x, y)?.closest(".bd-col");
  if (!col) return;
  drag.status = col.dataset.status;
  const cards = [...col.querySelectorAll(".bd-card")].filter((c) => c !== drag.card);
  const next = cards.find((c) => {
    const r = c.getBoundingClientRect();
    return y < r.top + r.height / 2;
  });
  if (next) {
    drag.before = next.dataset.id;
    next.classList.add("drop-before");
  } else (cards.at(-1) ?? col.querySelector(".bd-list")).classList.add(cards.length ? "drop-after" : "drop-end");
}

function endDrag(drop) {
  const d = drag;
  drag = null;
  if (!d) return;
  if (!d.active) return;
  d.ghost.remove();
  d.card.classList.remove("dragging");
  document.body.classList.remove("bd-dragging");
  document.querySelectorAll(".drop-before, .drop-after, .drop-end").forEach((n) => n.classList.remove("drop-before", "drop-after", "drop-end"));
  // the click that follows the pointer release must not open the card
  d.card.dataset.noclick = "1";
  setTimeout(() => delete d.card.dataset.noclick);
  if (drop && d.status) model.move(d.id, d.status, d.before).catch(report);
  else if (dirty) render();
}

window.addEventListener("pointerup", (e) => drag && e.pointerId === drag.pointer && endDrag(true));
window.addEventListener("pointercancel", (e) => drag && e.pointerId === drag.pointer && endDrag(false));
window.addEventListener("keydown", (e) => e.key === "Escape" && drag?.active && endDrag(false));

/* ---------- task dialog ---------- */

let editing = null; // task being edited, null = a new one

/* preset: fields of a new task (a goal's "+ Task" gives its goalId, the calendar date and status) */
function openTask(task, preset = {}) {
  editing = task;
  const v = task ?? preset;
  $("bd-date").value = v.date ?? "";
  goalOptions($("bd-goal"), ["", "— no goal —"]);
  $("bd-goal").value = goals.goalById(task?.goalId ?? preset.goalId) ? (task?.goalId ?? preset.goalId) : "";
  $("bd-task-title").textContent = task ? "Task" : "New task";
  $("bd-name").value = task?.name ?? "";
  $("bd-desc").value = task?.description ?? "";
  $("bd-status").value = task?.status ?? preset.status ?? "new";
  $("bd-del").hidden = $("bd-clone").hidden = !task;
  $("bd-task-msg").textContent = task ? `created ${fmtTime(task.createdAt)}` : "";
  if (!$("bd-task").open) $("bd-task").showModal();
  if (!isTouch()) $("bd-name").focus();
}

/* the Date field: { date } ("YYYY-MM-DD", or null when empty); throws when it isn't a date */
function readDate() {
  const v = $("bd-date").value.trim();
  if (!v) return { date: null };
  const date = parseDate(v);
  if (!date) throw new Error("date: YYYY-MM-DD");
  return { date };
}

/* writes the form; false (with the reason shown) if it can't */
async function writeTask() {
  const name = $("bd-name").value.trim();
  if (!name) return !($("bd-task-msg").textContent = "enter a name");
  try {
    const next = { name, description: $("bd-desc").value.trim(), status: $("bd-status").value, goalId: $("bd-goal").value || null, ...readDate() };
    if (!editing) await model.add(next);
    else if (editing.status !== next.status) {
      const { status, ...rest } = next;
      await model.update(editing.id, rest);
      await model.move(editing.id, next.status);
    } else await model.update(editing.id, next);
    return true;
  } catch (err) {
    return !($("bd-task-msg").textContent = err.message);
  }
}

async function saveTask(e) {
  e?.preventDefault();
  if (await writeTask()) $("bd-task").close();
}

/* splitting a task: this one is saved as the form says, a copy goes right after it and opens for editing */
async function cloneTask() {
  if (!(await writeTask())) return;
  try {
    const copy = await model.clone(editing.id);
    openTask(copy);
    $("bd-task-title").textContent = "Task (the copy)";
    $("bd-task-msg").textContent = "a copy: change it, or close";
  } catch (err) {
    $("bd-task-msg").textContent = err.message;
  }
}

/* ---------- app ---------- */

export default {
  id: "board",
  name: "Kanban",
  what: "task board",
  icon: `<svg viewBox="0 0 32 32" aria-hidden="true"><path fill="currentColor" d="M5 3h22v26H5z"/><path stroke="#fff" stroke-width="2.4" d="M10 9v14M16 9v9M22 9v5"/></svg>`,

  init() {
    for (const s of model.STATUSES) $("bd-status").append(new Option(model.STATUS_NAMES[s], s));
    $("bd-new").addEventListener("click", () => openTask(null));
    $("bd-task-form").addEventListener("submit", saveTask);
    $("bd-clone").addEventListener("click", cloneTask);
    $("bd-desc").addEventListener("keydown", (e) => e.key === "Enter" && (e.ctrlKey || e.metaKey) && saveTask(e));
    $("bd-task-cancel").addEventListener("click", () => $("bd-task").close());
    $("bd-task-x").addEventListener("click", () => $("bd-task").close());
    $("bd-del").addEventListener("click", async () => {
      if (!confirm(`Delete "${editing.name}"?`)) return;
      try {
        await model.remove(editing.id);
        $("bd-task").close();
      } catch (err) {
        $("bd-task-msg").textContent = err.message;
      }
    });
    $("bd-toast-x").addEventListener("click", () => ($("bd-toast").hidden = true));
    $("bd-filter").addEventListener("change", render);
    $("bd-when-clear").addEventListener("click", () => ($("bd-date").value = ""));
    // the system date picker; what it picks goes into our field as YYYY-MM-DD
    $("bd-date-sys").addEventListener("change", () => $("bd-date-sys").value && ($("bd-date").value = $("bd-date-sys").value));
    $("bd-date-pick").addEventListener("click", () => {
      const sys = $("bd-date-sys");
      sys.value = parseDate($("bd-date").value) ?? "";
      try {
        sys.showPicker();
      } catch {
        sys.focus();
      }
    });
    model.subscribe(render);
    goals.subscribe(render);
    // { taskId }: that task's dialog; else a new task with these fields ({ goalId }, { date, status })
    onOpen("board", async (arg) => {
      await Promise.all([model.start(), goals.load()]);
      const task = model.getTasks().find((t) => t.id === arg?.taskId);
      if (task || !arg?.taskId) openTask(task ?? null, arg ?? {});
    });
  },

  start: () => Promise.all([model.start(), goals.load()]),

  show() {},
};
