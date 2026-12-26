// Saves everything on this device only, in the browser's own database.
const open = () => new Promise((ok, no) => {
  // The app's first name. Renaming this would lose everything already saved.
  const r = indexedDB.open('kinsenas', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('kv');
  r.onsuccess = () => ok(r.result);
  r.onerror = () => no(r.error);
});
let db;
export async function load() {
  db = await open();
  return new Promise((ok, no) => {
    const r = db.transaction('kv').objectStore('kv').get('state');
    r.onsuccess = () => ok(r.result ? JSON.parse(r.result) : null);
    r.onerror = () => no(r.error);
  });
}
export async function save(json) {
  db ??= await open();
  return new Promise((ok, no) => {
    const t = db.transaction('kv', 'readwrite');
    t.objectStore('kv').put(json, 'state');
    t.oncomplete = () => ok();
    t.onerror = t.onabort = () => no(t.error);
  });
}
