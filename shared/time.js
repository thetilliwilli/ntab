/* dates and times as the app shows them everywhere: YYYY-MM-DD and 24-hour HH:MM, whatever the locale */

const pad = (n) => String(n).padStart(2, "0");
export const DAY = 864e5;

export const ymd = (t) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
export const hm = (t) => {
  const d = new Date(t);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
export const startOfDay = (t) => new Date(t).setHours(0, 0, 0, 0);
/* the same time of day, n days later (calendar days: right across a DST change) */
export const addDays = (t, n) => {
  const d = new Date(t);
  d.setDate(d.getDate() + n);
  return d.getTime();
};
/* Monday of the week */
export const startOfWeek = (t) => addDays(startOfDay(t), -((new Date(t).getDay() + 6) % 7));

/* "2026-11-17" or "20261117" and "7:20", "07:20", "720", "7.20" -> local time in ms, NaN if it isn't one */
export function parseDateTime(date, time) {
  const d = /^(\d{4})-?(\d{1,2})-?(\d{1,2})$/.exec(String(date).trim());
  const t = /^(\d{1,2})[:.]?(\d{2})$/.exec(String(time).trim());
  if (!d || !t) return NaN;
  const [y, mo, da, h, mi] = [d[1], d[2], d[3], t[1], t[2]].map(Number);
  const at = new Date(y, mo - 1, da, h, mi);
  return at.getFullYear() === y && at.getMonth() === mo - 1 && at.getDate() === da && h < 24 && mi < 60 ? at.getTime() : NaN;
}
