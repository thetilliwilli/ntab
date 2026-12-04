/* links between apps: a record of one app opens in another ("open this task", "open this goal"). an app registers
   how it opens its records (onOpen, in its init); the shell sets how a screen comes to the front (setGo) */

let go = () => {};
const openers = new Map();

export const setGo = (fn) => (go = fn);
export const onOpen = (app, fn) => openers.set(app, fn);

/* brings the app to the front and opens arg in it (what arg is, the app says) */
export function openIn(app, arg) {
  go(app);
  openers.get(app)?.(arg);
}
