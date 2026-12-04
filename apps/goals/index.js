/* the Goals app: a tree of life goals (any depth; a node can stand for an area, a goal or a stage), each with a way
   to measure it. the tree on the left, the chosen goal on the right; a phone shows one of them at a time */

import * as model from "./model.js";
import * as tracker from "../tracker/model.js";
import { STATUS_NAMES } from "../board/model.js";
import { $, el, isTouch } from "../../shared/util.js";
import { onOpen, openIn } from "../../shared/link.js";

let selected = null; // id of the goal shown on the right
let detail = false; // a phone: the details are in front of the tree
const collapsed = new Set(); // goals whose subgoals are hidden in the tree (this page only)

const pct = (v) => `${Math.round(v * 100)}%`;
const pad = (n) => String(n).padStart(2, "0");
const ymd = (t) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

function bar(value, cls = "") {
  const b = el("span", `gl-bar ${cls}`);
  const fill = el("i");
  fill.style.width = pct(value);
  b.append(fill);
  return b;
}

function select(id, toDetail = true) {
  selected = id;
  detail = toDetail && !!id;
  render();
}

/* ---------- tree ---------- */

function renderTree() {
  const box = $("gl-tree");
  box.textContent = "";
  const all = model.flat();
  if (!all.length) {
    const empty = el("div", "gl-empty");
    const b = el("button", "primary", "New goal");
    b.type = "button";
    b.addEventListener("click", () => openEdit(null, null));
    empty.append(el("p", "", "No goals yet. Start with what matters in your life: health, family, work…"), b);
    return box.append(empty);
  }
  const hiddenUnder = (g) => model.pathOf(g.id).some((p) => collapsed.has(p.id));
  for (const { goal: g, depth } of all) {
    if (hiddenUnder(g)) continue;
    const kids = model.childrenOf(g.id).length;
    const p = model.progress(g);
    const row = el("div", `gl-row${g.id === selected ? " on" : ""}${g.doneAt != null ? " done" : ""}`);
    row.setAttribute("role", "treeitem");
    row.tabIndex = 0;
    row.dataset.id = g.id;
    row.style.paddingLeft = `${4 + depth * 18}px`;
    if (kids) row.setAttribute("aria-expanded", !collapsed.has(g.id));
    const tog = el("button", "gl-tog", kids ? (collapsed.has(g.id) ? "▸" : "▾") : "");
    tog.type = "button";
    tog.tabIndex = -1;
    if (kids) {
      tog.title = collapsed.has(g.id) ? `Show ${kids} subgoals` : "Hide the subgoals";
      tog.addEventListener("click", (e) => {
        e.stopPropagation();
        collapsed.has(g.id) ? collapsed.delete(g.id) : collapsed.add(g.id);
        renderTree();
      });
    } else tog.disabled = true;
    const name = el("span", "gl-row-name", g.name);
    row.title = p.text ? `${g.name}: ${p.text}` : g.name;
    row.append(tog, name);
    if (g.kind !== "check" || g.doneAt != null) row.append(bar(p.value), el("span", "gl-pct", g.doneAt != null ? "✓" : pct(p.value)));
    row.addEventListener("click", () => select(g.id));
    row.addEventListener("keydown", (e) => e.target === row && e.key === "Enter" && select(g.id));
    box.append(row);
  }
}

/* ---------- details ---------- */

function button(text, title, fn, cls = "") {
  const b = el("button", cls, text);
  b.type = "button";
  if (title) b.title = title;
  b.addEventListener("click", fn);
  return b;
}

const report = (e) => alert(e?.message || String(e));

function renderDetail() {
  const box = $("gl-detail");
  box.textContent = "";
  const g = model.goalById(selected);
  if (!g) return box.append(el("div", "gl-empty muted", model.getGoals().length ? "Choose a goal on the left." : ""));

  const back = button("‹ Goals", "Back to the tree", () => select(selected, false), "gl-back");
  const path = el("div", "gl-path");
  for (const p of model.pathOf(g.id)) {
    const a = button(p.name, "Open this goal", () => select(p.id));
    path.append(a, el("span", "muted", "›"));
  }
  const title = el("div", "gl-title");
  title.append(el("h2", "", g.name));
  if (g.doneAt != null) title.append(el("span", "gl-badge", `✓ done ${ymd(g.doneAt)}`));

  const sib = model.childrenOf(g.parentId ?? null);
  const at = sib.findIndex((x) => x.id === g.id);
  const tools = el("div", "gl-tools");
  const up = button("↑", "Move up among its siblings", () => model.shift(g.id, -1).catch(report));
  const down = button("↓", "Move down among its siblings", () => model.shift(g.id, 1).catch(report));
  up.disabled = at <= 0;
  down.disabled = at === sib.length - 1;
  tools.append(
    button("Edit", "Name, description, parent, how it is measured", () => openEdit(g)),
    button("+ Subgoal", "A goal (or a stage) under this one", () => openEdit(null, g.id)),
    button(g.doneAt != null ? "Reopen" : "Mark done", g.doneAt != null ? "Not done after all" : "This goal is reached", () => model.update(g.id, { doneAt: g.doneAt != null ? null : Date.now() }).catch(report)),
    up,
    down,
    button("Delete", "Delete this goal and its subgoals", () => removeGoal(g), "gl-del"),
  );
  box.append(back, path, title, tools);
  if (g.description) box.append(el("p", "gl-desc", g.description));
  box.append(measureSection(g));

  const kids = model.childrenOf(g.id);
  const sec = el("section", "gl-sec");
  sec.append(el("h3", "", `Subgoals${kids.length ? ` · ${kids.length}` : ""}`));
  for (const k of kids) {
    const p = model.progress(k);
    const r = el("div", `gl-sub${k.doneAt != null ? " done" : ""}`);
    r.tabIndex = 0;
    r.append(el("span", "gl-row-name", k.name));
    if (k.kind !== "check" || k.doneAt != null) r.append(bar(p.value), el("span", "gl-pct", k.doneAt != null ? "✓" : pct(p.value)));
    r.title = p.text;
    r.addEventListener("click", () => select(k.id));
    r.addEventListener("keydown", (e) => e.key === "Enter" && select(k.id));
    sec.append(r);
  }
  if (!kids.length) sec.append(el("div", "muted", "None. Split the goal into stages or parts with + Subgoal."));
  box.append(sec, tasksSection(g));
}

/* the tasks linked to the goal (a click opens one on the board), and "+ Task": a new one for this goal */
function tasksSection(g) {
  const tasks = model.tasksOf(g.id);
  const sec = el("section", "gl-sec");
  const head = el("div", "gl-sec-head");
  head.append(el("h3", "", `Tasks${tasks.length ? ` · ${tasks.filter((t) => t.status === "done").length} / ${tasks.length} done` : ""}`), button("+ Task", "A new task on the board, for this goal", () => openIn("board", { goalId: g.id })));
  sec.append(head);
  for (const t of tasks) {
    const r = el("div", `gl-task${t.status === "done" ? " done" : ""}`);
    r.tabIndex = 0;
    r.title = "Open the task";
    r.append(el("span", `gl-status s-${t.status}`, STATUS_NAMES[t.status] ?? t.status), el("span", "gl-row-name", t.name));
    r.addEventListener("click", () => openIn("board", { taskId: t.id }));
    r.addEventListener("keydown", (e) => e.key === "Enter" && openIn("board", { taskId: t.id }));
    sec.append(r);
  }
  if (!tasks.length) sec.append(el("div", "muted", "None yet: + Task adds one to the board for this goal."));
  return sec;
}

function measureSection(g) {
  const sec = el("section", "gl-sec");
  const o = g.options ?? {};
  sec.append(el("h3", "", `Progress · ${model.KINDS[g.kind] ?? g.kind}`));
  const p = model.progress(g);
  if (g.kind !== "check") {
    const line = el("div", "gl-prog");
    line.append(bar(p.value, "big"), el("span", "gl-pct", pct(p.value)));
    sec.append(line);
  }
  if (p.text) sec.append(el("div", "gl-prog-text", p.text));

  if (g.kind === "number") {
    // the current value, typed in whenever it changes ("subscribers: 4 200")
    const f = el("form", "gl-set");
    const inp = el("input");
    inp.id = "gl-now";
    inp.type = "text";
    inp.inputMode = "decimal";
    inp.autocomplete = "off";
    inp.value = o.current ?? "";
    inp.setAttribute("aria-label", "The value now");
    f.append(el("label", "", "Now"), inp, button("Set", "", () => f.requestSubmit()));
    f.querySelector("button").type = "submit";
    f.addEventListener("submit", (e) => {
      e.preventDefault();
      const v = toNum(inp.value);
      if (!Number.isFinite(v)) return inp.focus();
      model.update(g.id, { options: { ...o, current: v } }).catch(report);
    });
    sec.append(f);
  }
  if (g.kind === "tracker") {
    sec.append(el("div", "gl-rule", model.ruleText(o)));
    const list = model.trackerPeriods(o, model.stripLength(o.period));
    const strip = el("div", "gl-strip");
    for (const q of list) {
      const c = el("span", `gl-cell ${q.state}`);
      c.title = `${o.period === "week" ? `week of ${ymd(q.from)}` : ymd(q.from)}: ${model.fmtValue(q.value, o.measure)}${q.state === "open" ? " (so far)" : q.state === "met" ? " ✓" : " ✗"}`;
      c.textContent = o.period === "week" ? ymd(q.from).slice(5) : String(new Date(q.from).getDate());
      strip.append(c);
    }
    if (list.length) sec.append(strip);
  }
  if (g.kind === "check" && g.doneAt == null) sec.append(el("div", "muted", "Not done yet: Mark done when it is reached."));
  return sec;
}

async function removeGoal(g) {
  const n = model.subtree(g.id).length - 1;
  if (!confirm(`Delete "${g.name}"${n ? ` and its ${n} subgoal${n > 1 ? "s" : ""}` : ""}?`)) return;
  try {
    selected = g.parentId ?? null;
    await model.remove(g.id);
  } catch (e) {
    report(e);
  }
}

/* ---------- edit dialog: a new goal (under parentId) or an existing one ---------- */

let editing = null; // the goal being edited; null = a new one

const toNum = (s) => (String(s).trim() === "" ? NaN : Number(String(s).replace(/\s/g, "").replace(",", ".")));
const editMsg = (t) => ($("gl-edit-msg").textContent = t);

const HINTS = {
  check: "You mark it done when it is reached.",
  number: "Type the value in whenever it changes; the progress goes from Start to Target (down works too: 90 → 80 kg).",
  tasks: "The share of the tasks linked to this goal that are done.",
  tracker: "Each day (or week) the rule is met or missed, from what the tracker logged; the progress is the share met over the last 14 days (8 weeks).",
  children: "The average progress of its subgoals.",
};

function showKind() {
  const k = $("gl-kind").value;
  $("gl-opt-number").hidden = k !== "number";
  $("gl-opt-tracker").hidden = k !== "tracker";
  $("gl-kind-hint").textContent = HINTS[k] ?? "";
}

function openEdit(goal, parentId = goal?.parentId ?? null) {
  editing = goal;
  $("gl-edit-title").textContent = goal ? "Goal" : parentId ? "New subgoal" : "New goal";
  $("gl-name").value = goal?.name ?? "";
  $("gl-desc").value = goal?.description ?? "";
  // parents: anything but the goal itself and what is under it
  const banned = new Set(goal ? model.subtree(goal.id).map((g) => g.id) : []);
  const par = $("gl-parent");
  par.textContent = "";
  par.append(new Option("— top level —", ""));
  for (const { goal: g, depth } of model.flat()) if (!banned.has(g.id)) par.append(new Option(`${"  ".repeat(depth)}${g.name}`, g.id));
  par.value = parentId ?? "";
  $("gl-kind").value = goal?.kind ?? "check";
  const o = goal?.options ?? {};
  $("gl-start").value = o.start ?? 0;
  $("gl-current").value = o.current ?? 0;
  $("gl-target").value = o.target ?? "";
  $("gl-unit").value = o.unit ?? "";
  const types = $("gl-type");
  types.textContent = "";
  types.append(new Option("tracker type…", ""));
  for (const t of tracker.getTypes()) types.append(new Option(`${t.icon} ${t.name}${t.archivedAt != null ? " (archived)" : ""}`, t.id));
  types.value = o.typeId ?? "";
  $("gl-op").value = o.op ?? "max";
  $("gl-value").value = o.value ?? 0;
  $("gl-measure").value = o.measure ?? "count";
  $("gl-period").value = o.period ?? "day";
  showKind();
  editMsg("");
  $("gl-edit").showModal();
  if (!isTouch()) $("gl-name").focus();
}

function readOptions(kind) {
  if (kind === "number") {
    const [start, current, target] = ["gl-start", "gl-current", "gl-target"].map((id) => toNum($(id).value));
    if (![start, current, target].every(Number.isFinite)) throw new Error("start, now and target must be numbers");
    return { start, current, target, unit: $("gl-unit").value.trim() };
  }
  if (kind === "tracker") {
    const value = toNum($("gl-value").value);
    if (!$("gl-type").value) throw new Error("choose a tracker type");
    if (!Number.isFinite(value) || value < 0) throw new Error("the value must be a number, 0 or more");
    return { typeId: $("gl-type").value, op: $("gl-op").value, value, measure: $("gl-measure").value, period: $("gl-period").value };
  }
  return {};
}

async function saveEdit(e) {
  e?.preventDefault();
  const name = $("gl-name").value.trim();
  if (!name) return editMsg("enter a name"), $("gl-name").focus();
  const kind = $("gl-kind").value;
  try {
    const next = { name, description: $("gl-desc").value.trim(), parentId: $("gl-parent").value || null, kind, options: readOptions(kind) };
    if (editing) await model.update(editing.id, next);
    else {
      const [g] = await model.add(next);
      selected = g.id;
      if (next.parentId) collapsed.delete(next.parentId);
    }
    $("gl-edit").close();
  } catch (err) {
    editMsg(err.message);
  }
}

/* ---------- app ---------- */

function render() {
  if (selected && !model.goalById(selected)) selected = null;
  $("app-goals").classList.toggle("detail", detail && !!selected);
  renderTree();
  renderDetail();
}

export default {
  id: "goals",
  name: "Goal",
  what: "life goals",
  icon: `<svg viewBox="0 0 32 32" aria-hidden="true"><path fill="currentColor" d="M5 3h22v26H5z"/><circle cx="16" cy="16" r="7" fill="none" stroke="#fff" stroke-width="2.4"/><circle cx="16" cy="16" r="2" fill="#fff"/></svg>`,

  init() {
    for (const [k, name] of Object.entries(model.KINDS)) $("gl-kind").append(new Option(name, k));
    $("gl-kind").addEventListener("change", () => (showKind(), editMsg("")));
    $("gl-new").addEventListener("click", () => openEdit(null, null));
    $("gl-form").addEventListener("submit", saveEdit);
    $("gl-desc").addEventListener("keydown", (e) => e.key === "Enter" && (e.ctrlKey || e.metaKey) && saveEdit(e));
    $("gl-edit-cancel").addEventListener("click", () => $("gl-edit").close());
    $("gl-edit-x").addEventListener("click", () => $("gl-edit").close());
    model.subscribe(render);
    onOpen("goals", async (id) => {
      await model.start();
      for (const p of model.pathOf(id)) collapsed.delete(p.id); // unfold the branch it is in
      select(id);
    });
  },

  start: () => model.start(),

  show() {
    if (!selected) selected = model.childrenOf(null)[0]?.id ?? null;
    render(); // the tracker may have logged something since: the rules' days
  },
};
