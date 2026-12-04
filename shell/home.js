/* the home screen: the backup reminder, and the actions as tiles in their order; the last tile adds an action.
   a tile is dragged to another place (the mouse: press and move; a finger: hold, then move): the moved action gets a
   rank between its new neighbours (one record written) */

import { shownActions, subscribeActions, actionEl, iconEl, appOf, describe, getActions, saveActions } from "./actions.js";
import { openAddDialog, actionMenu } from "./action-form.js";
import { $, el } from "../shared/util.js";

const grid = $("home-grid");
const HOLD = 400; // ms a finger holds a tile before it can be dragged

let drag = null; // { id, tile, ghost, x, y, dx, dy, active, pointer, touch, timer, target, after }
let swallowClick = false; // the click after a drag must not open the tile
let dirty = false; // the actions changed during a drag: drawn when it ends

function tile(action) {
  const t = actionEl(action, "tile");
  t.title = appOf(action)?.name ?? describe(action);
  t.dataset.id = action.id;
  t.draggable = false; // a link would start the browser's own drag
  t.append(iconEl(action), el("span", "tile-name", action.name));
  t.addEventListener("contextmenu", (e) => {
    if (drag?.active || drag?.touch) return e.preventDefault(); // a long press of a finger is a drag here
    actionMenu(e, action);
  });
  return t;
}

function addTile() {
  const b = el("button", "tile tile-add");
  b.type = "button";
  b.title = "Add an action";
  b.append(el("span", "ico", "+"), el("span", "tile-name", "Add"));
  b.addEventListener("click", openAddDialog);
  return b;
}

function render() {
  if (drag?.active) return (dirty = true);
  dirty = false;
  grid.replaceChildren(...shownActions().map(tile), addTile());
}

/* ---------- drag to reorder ---------- */

function start() {
  drag.active = true;
  clearTimeout(drag.timer);
  const r = drag.tile.getBoundingClientRect();
  drag.ghost = drag.tile.cloneNode(true);
  drag.ghost.classList.add("tile-ghost");
  Object.assign(drag.ghost.style, { width: `${r.width}px`, height: `${r.height}px` });
  document.body.append(drag.ghost);
  drag.tile.classList.add("dragging");
  document.body.classList.add("tile-dragging");
  place(drag.x, drag.y);
}

function clearMarks() {
  grid.querySelectorAll(".drop-before, .drop-after").forEach((n) => n.classList.remove("drop-before", "drop-after"));
}

/* the ghost under the pointer; the tile it is over and on which side of it the dragged one goes */
function place(x, y) {
  drag.ghost.style.left = `${x - drag.dx}px`;
  drag.ghost.style.top = `${y - drag.dy}px`;
  clearMarks();
  drag.target = null;
  const over = document.elementFromPoint(x, y)?.closest("#home-grid .tile[data-id]");
  if (!over || over === drag.tile) return;
  const r = over.getBoundingClientRect();
  drag.target = over.dataset.id;
  drag.after = x > r.left + r.width / 2;
  over.classList.add(drag.after ? "drop-after" : "drop-before");
}

function onDown(e) {
  const t = e.target.closest("#home-grid .tile[data-id]");
  if (!t || (e.pointerType === "mouse" && e.button !== 0)) return;
  const r = t.getBoundingClientRect();
  drag = { id: t.dataset.id, tile: t, ghost: null, x: e.clientX, y: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, active: false, pointer: e.pointerId, touch: e.pointerType !== "mouse", timer: 0, target: null, after: false };
  if (drag.touch) drag.timer = setTimeout(() => drag && start(), HOLD);
}

function onMove(e) {
  if (!drag || e.pointerId !== drag.pointer) return;
  const far = Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 6;
  if (!drag.active) {
    if (!far) return;
    if (drag.touch) return cancel(); // a finger that moves before the hold scrolls the page
    start();
  }
  e.preventDefault();
  place(e.clientX, e.clientY);
}

function cancel() {
  if (!drag) return;
  clearTimeout(drag.timer);
  if (drag.active) {
    drag.ghost.remove();
    drag.tile.classList.remove("dragging");
    document.body.classList.remove("tile-dragging");
    clearMarks();
  }
  drag = null;
}

function onUp(e) {
  if (!drag || e.pointerId !== drag.pointer) return;
  const d = drag;
  const wasActive = d.active;
  cancel();
  if (!wasActive) return;
  swallowClick = true;
  setTimeout(() => (swallowClick = false), 0);
  if (d.target) {
    const list = getActions().filter((a) => a.id !== d.id);
    const moved = getActions().find((a) => a.id === d.id);
    const at = list.findIndex((a) => a.id === d.target) + (d.after ? 1 : 0);
    list.splice(at, 0, { ...moved, rank: null }); // a new rank between its neighbours
    saveActions(list).catch(console.error);
  } else if (dirty) render();
}

export function initHome() {
  subscribeActions(render);
  grid.addEventListener("pointerdown", onDown);
  window.addEventListener("pointermove", onMove, { passive: false });
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", (e) => drag && e.pointerId === drag.pointer && (cancel(), dirty && render()));
  window.addEventListener("keydown", (e) => e.key === "Escape" && drag?.active && (cancel(), dirty && render()));
  // a finger dragging a tile must not scroll the page
  window.addEventListener("touchmove", (e) => drag?.active && e.preventDefault(), { passive: false });
  grid.addEventListener("click", (e) => swallowClick && (e.preventDefault(), e.stopPropagation()), true);
  grid.addEventListener("dragstart", (e) => e.preventDefault());
}
