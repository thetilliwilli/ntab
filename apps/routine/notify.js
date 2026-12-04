/* notifications while an NTab page is open (one page of the browser sends them: Web Lock "ntab-notify"): at the
   start of a routine block, at the start of a calendar task (not done). on or off per kind and device: the "device"
   record "notify" { routine, calendar } */

import * as db from "../../shared/db.js";
import * as model from "./model.js";
import * as board from "../board/model.js";
import { openIn } from "../../shared/link.js";
import { hm as clock } from "../../shared/time.js";

let pref = {};
let last = 0; // the time checked last: what starts after it and up to now is due

export const notifyOn = (kind = "routine") => !!pref[kind];

async function loadPref() {
  pref = (await db.getDevice("notify")) ?? {};
}

/* turns a kind on (asks the browser's permission) or off; returns a line to show, or null */
export async function setNotify(kind, value) {
  if (value) {
    if (!("Notification" in window)) return "this browser has no notifications";
    let p = Notification.permission;
    if (p === "default") p = await Notification.requestPermission();
    if (p !== "granted") return "notifications are blocked for NTab in this browser: allow them in its site settings";
  }
  await db.updateDevice("notify", (r) => {
    const { id, name, updatedAt, ...rest } = r ?? {};
    return { ...rest, [kind]: value };
  });
  await loadPref();
  return value ? `a notification comes when a ${kind === "calendar" ? "task" : "block"} starts, while an NTab page is open` : null;
}

function notify(title, body, tag, app) {
  const n = new Notification(title, { body, tag, icon: "icons/icon-128.png" });
  n.onclick = () => {
    window.focus();
    openIn(app);
    n.close();
  };
}

async function check() {
  const now = Date.now();
  // after a sleep (or the first time): only what started within the last minute
  const from = now - last > 5 * 60000 ? now - 60000 : last;
  last = now;
  if (!("Notification" in window) || Notification.permission !== "granted" || (!pref.routine && !pref.calendar)) return;
  if (pref.routine) {
    await model.start();
    const day = new Date(now).setHours(0, 0, 0, 0);
    for (const b of model.blocksOf(model.weekday(now))) {
      const at = day + b.startMin * 60000;
      if (at <= from || at > now) continue;
      const { next } = model.nowNext(now + 60000);
      const time = `${model.hm(b.startMin)}–${model.hm(b.startMin + b.lengthMin)}`;
      notify(`${b.icon ? `${b.icon} ` : ""}${b.name}`, next && next.id !== b.id ? `${time} · next ${next.icon ? `${next.icon} ` : ""}${next.name} ${model.hm(next.startMin)}` : time, `ntab-routine-${b.id}-${day}`, "routine");
    }
  }
  if (pref.calendar) {
    await board.start();
    for (const t of board.getTasks())
      if (t.startAt > from && t.startAt <= now && t.status !== "done")
        notify(`📅 ${t.name}`, `${clock(t.startAt)}–${clock(t.endAt ?? t.startAt + 36e5)}`, `ntab-task-${t.id}-${t.startAt}`, "calendar");
  }
}

export async function startNotifier() {
  await loadPref().catch(console.error);
  db.onChange(({ store }) => store === "device" && loadPref().catch(console.error));
  const lead = () =>
    new Promise(() => {
      check().catch(console.error);
      setInterval(() => check().catch(console.error), 15000);
    });
  if (navigator.locks) navigator.locks.request("ntab-notify", lead).catch(console.error);
  else lead();
}
