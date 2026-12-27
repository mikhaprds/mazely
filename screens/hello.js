// The line at the top of Home: a greeting for the time of day, or a bit of encouragement.
// It changes each time the app starts, and when a greeting no longer fits the time.
const GREETINGS = {
  morning: ['Good morning', 'Morning. Coffee first.', 'New day, clean slate'],
  afternoon: ['Good afternoon', 'Halfway through the day'],
  evening: ['Good evening', 'That’s the day done'],
  night: ['Up late', 'Good night, almost'],
};
const CHEERS = [
  'Small steps count', 'One peso at a time', 'Slow and steady', 'So far, so good',
  'You’ve got this', 'Doing just fine', 'Future you says thanks',
];
export const partOfDay = hour => (hour < 5 || hour >= 22 ? 'night' : hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening');

const LAST = 'hello'; // so the same line doesn't show twice in a row
const last = () => { try { return localStorage.getItem(LAST); } catch { return null; } };
const remember = line => { try { localStorage.setItem(LAST, line); } catch { /* It may repeat then. */ } };
const pick = list => list[Math.floor(Math.random() * list.length)];

// Half of the time it's a greeting.
export function chooseLine(part, before) {
  const list = Math.random() < .5 ? GREETINGS[part] : CHEERS;
  return pick(list.filter(line => line !== before));
}

let shown = null;
export function hello(hour = new Date().getHours()) {
  const part = partOfDay(hour);
  if (!shown || (shown.part !== part && !CHEERS.includes(shown.line))) {
    shown = { part, line: chooseLine(part, last()) };
    remember(shown.line);
  }
  return `<p class="hello">${shown.line}</p>`;
}
