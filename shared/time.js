/* dates and times as the app shows them everywhere: YYYY-MM-DD and 24-hour HH:MM, whatever the locale. a task's day
   in the calendar is a date string "YYYY-MM-DD" (a day, not a moment: the same day in any time zone) */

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

/* "2026-11-17", "20261117" or "2026-1-7" -> "2026-11-17"; null if it isn't a date */
export function parseDate(s) {
  const d = /^(\d{4})-?(\d{1,2})-?(\d{1,2})$/.exec(String(s).trim());
  if (!d) return null;
  const [y, mo, da] = [d[1], d[2], d[3]].map(Number);
  const at = new Date(y, mo - 1, da);
  return at.getFullYear() === y && at.getMonth() === mo - 1 && at.getDate() === da ? ymd(at) : null;
}
