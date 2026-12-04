/* notifications at the start of a routine block, while an NTab page is open (one page of the browser sends them:
   Web Lock "ntab-notify"). on or off per device: the "device" record "notify" { routine } */

import * as db from "../../shared/db.js";
import * as model from "./model.js";
import { openIn } from "../../shared/link.js";

let on = false;
let last = null; // { day, m }: the minute checked last; blocks starting after it and up to now are due

export const notifyOn = () => on;

async function loadPref() {
  on = !!(await db.getDevice("notify"))?.routine;
}

/* turns them on (asks the browser's permission) or off; returns a line to show, or null */
export async function setNotify(value) {
  if (value) {
    if (!("Notification" in window)) return "this browser has no notifications";
    let p = Notification.permission;
    if (p === "default") p = await Notification.requestPermission();
    if (p !== "granted") return "notifications are blocked for NTab in this browser: allow them in its site settings";
  }
  on = value;
  await db.updateDevice("notify", (r) => ({ ...(r ?? {}), routine: value }));
  return value ? "a notification comes when a block starts, while an NTab page is open" : null;
}

function show(b) {
  const { next } = model.nowNext(Date.now() + 60000);
  const time = `${model.hm(b.startMin)}–${model.hm(b.startMin + b.lengthMin)}`;
  const n = new Notification(`${b.icon ? `${b.icon} ` : ""}${b.name}`, {
    body: next && next.id !== b.id ? `${time} · next ${next.icon ? `${next.icon} ` : ""}${next.name} ${model.hm(next.startMin)}` : time,
    tag: `ntab-routine-${b.id}-${new Date().toDateString()}`,
    icon: "icons/icon-128.png",
  });
  n.onclick = () => {
    window.focus();
    openIn("routine");
    n.close();
  };
}

async function check() {
  if (!on || !("Notification" in window) || Notification.permission !== "granted") return (last = null);
  await model.start();
  const t = Date.now();
  const day = model.weekday(t);
  const m = model.minuteOfDay(t);
  if (!last || last.day !== day || m < last.m) last = { day, m: m - 1 };
  for (const b of model.blocksOf(day)) if (b.startMin > last.m && b.startMin <= m) show(b);
  last = { day, m };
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
