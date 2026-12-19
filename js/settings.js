// Joining, sharing and leaving a list, the settings menu, private-code restore, updates and starter dishes.
// ---------- list setup / sharing ----------
const inviteLink = () => location.origin + location.pathname + '?list=' + listCode;
const isInstalledApp = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
// in the browser, keep ?list=CODE in the address so adding to the home screen (iPhone) takes the list along
function keepCodeInUrl() {
  // in the browser the address keeps what this phone needs, so an iPhone home-screen app added from it starts the same
  const q = localOnly
    ? load('cl_localKey', '')
      ? '?local=' + load('cl_localKey', '')
      : ''
    : listCode
      ? '?list=' + listCode
      : '';
  history.replaceState(null, '', location.pathname + (q && !isInstalledApp() ? q : ''));
}

// ---------- phone-only mode ----------
async function sha256Hex(text) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
/** a ?local=KEY link: if KEY is one of ours, this phone switches to phone-only mode (asks first if it has a list) */
async function tryPhoneOnly(key) {
  if (!key || (localOnly && load('cl_localKey', '') === key)) return;
  let h = '';
  try {
    h = await sha256Hex(key);
  } catch {}
  if (!LOCAL_KEY_HASHES.includes(h)) return; // not a key of ours: nothing happens
  if (localOnly) return save('cl_localKey', key), keepCodeInUrl();
  if (
    listCode &&
    !confirm(
      'Use Home log on this phone only? This phone leaves its shared list (the list itself stays for others) and starts empty. Nothing is synced: back up with ⋯ → Export data.',
    )
  )
    return keepCodeInUrl();
  unsubscribers.forEach((u) => u());
  unsubscribers = [];
  clearLocalListData();
  privateCode = '';
  privateTodos = [];
  privateMeta = {};
  save('cl_me', '');
  save('cl_ptodos', []);
  save('cl_pmeta', {});
  localOnly = true;
  save('cl_local', true);
  save('cl_localKey', key);
  listCode = PHONE_ONLY_CODE;
  save('cl_code', listCode);
  save('cl_bk', { remind: true, next: Date.now() + BACKUP_EVERY, last: 0 });
  keepCodeInUrl();
  render();
  connect();
}

// ---------- backup reminder (phone-only mode) ----------
const backupState = () => ({ remind: true, next: 0, last: 0, ...load('cl_bk', {}) });
function drawBackupNag() {
  const st = backupState();
  $('#bkNag').hidden = !localOnly || !backupDue(Date.now(), st);
  if (!$('#bkNag').hidden)
    $('#bkNagTxt').textContent =
      `Your lists are only on this phone. ${st.last ? `Last backup: ${new Date(st.last).toLocaleDateString()}.` : 'No backup yet.'}`;
}
function backupDone() {
  if (!localOnly) return;
  save('cl_bk', { ...backupState(), last: Date.now(), next: Date.now() + BACKUP_EVERY });
  drawBackupNag();
}
$('#bkNow').onclick = () => exportData();
$('#bkLater').onclick = () => {
  save('cl_bk', { ...backupState(), next: Date.now() + BACKUP_SNOOZE });
  drawBackupNag();
};
$('#bkRemind').addEventListener('change', () => {
  save('cl_bk', { ...backupState(), remind: $('#bkRemind').checked });
  drawBackupNag();
});
function clearLocalListData() {
  items = [];
  todos = [];
  dishes = [];
  listMeta = {};
  save('cl_dishes', []);
  save('cl_meta', {});
  catalog = {};
  customCategories = {};
  save('cl_todos', []);
  save('cl_items', []);
  save('cl_shared', {});
  save('cl_cats', {});
}
function joinList(code) {
  code = normalizeListCode(code);
  if (code.length < 4) return alert('Enter the list code');
  listCode = code;
  save('cl_code', code);
  clearLocalListData();
  keepCodeInUrl();
  connect();
  render();
}
$('#create').onclick = () => {
  joinList(generateCode());
  addDishes(WELCOME_ITEMS, WELCOME_DISHES);
};
$('#join').onclick = () => joinList($('#joinCode').value);
$('#joinCode').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') joinList(e.target.value);
});
function drawPrivateCode() {
  $('#meShow').hidden = !privateCode;
  $('#meShow').textContent = privateCode;
  $('#meInfo').textContent = privateCode
    ? "Private lists are stored under this phone's own code. Keep it to get them back on a new phone (Restore there). Don't share it."
    : 'None yet. Make one in Notes with ＋ New → Private.';
}
$('#meBtn').onclick = () => {
  const v = normalizeListCode(prompt('Private code from your other phone', '') || '');
  if (!v) return;
  if (v.length < 6 || v === listCode) return alert("That doesn't look like a private code.");
  if (
    privateCode &&
    privateCode !== v &&
    !confirm('Switch to that private code? Private lists on this phone stay under the old code ' + privateCode + '.')
  )
    return;
  privateCode = v;
  save('cl_me', privateCode);
  privateTodos = [];
  privateMeta = {};
  save('cl_ptodos', []);
  save('cl_pmeta', {});
  connect();
  drawPrivateCode();
  renderTodos();
};
// compare the version on the server (cache name in sw.js) with this copy; if newer, drop this app's caches and reload
$('#updBtn').onclick = async () => {
  const btn = $('#updBtn'),
    cur = $('#ver').textContent.replace(/^v/, '');
  btn.textContent = 'Checking…';
  btn.disabled = true;
  let latest = null;
  try {
    const t = await (await fetch('sw.js?check=' + Date.now(), { cache: 'no-store' })).text();
    latest = versionFromServiceWorker(t);
  } catch {}
  btn.textContent = 'Check for updates';
  btn.disabled = false;
  if (!latest) return alert("Couldn't reach the server. Check the connection and try again.");
  if (latest === cur) return alert(`You're on the latest version (v${cur}).`);
  if (!confirm(`Version v${latest} is available (you have v${cur}). Update now?`)) return;
  btn.textContent = 'Updating…';
  btn.disabled = true;
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) await reg.update();
  } catch {}
  try {
    for (const k of await caches.keys()) if (k.startsWith('cart-log-')) await caches.delete(k);
  } catch {}
  location.reload();
};
$('#menu').onclick = () => {
  // phone-only: nothing to share, no private code, and leaving would erase everything
  ['#shareSec', '#privSec', '#leaveBtn'].forEach((s) => ($(s).hidden = localOnly));
  $('#bkLocal').hidden = !localOnly;
  if (localOnly) {
    const st = backupState();
    $('#bkRemind').checked = st.remind !== false;
    $('#bkLast').textContent = st.last ? `Last backup: ${new Date(st.last).toLocaleString()}` : 'No backup yet.';
  }
  $('#codeShow').textContent = listCode;
  drawPrivateCode();
  $('#shareBtn').hidden = !navigator.share;
  $('#dlg').showModal();
};
$('#closeBtn').onclick = () => $('#dlg').close();
$('#mgrBtn').onclick = () => {
  $('#dlg').close();
  $('#mgrSearch').value = '';
  drawManager();
  $('#mgrDlg').showModal();
  $('#mgrTitle').focus(); // not the search box: the keyboard only opens when it's tapped
};
$('#mgrClose').onclick = () => $('#mgrDlg').close();
// starter dishes (dishes-pack.json) and the welcome dish: add dishes ({name,serves,ingredients:[{da,en,amt,unit}]}) plus any missing items to the database; nothing saved is changed
function addDishes(newItems, list) {
  for (const it of newItems) {
    const cid = itemKey(it.da);
    if (!itemDatabase()[cid])
      saveCatalogEntry({
        id: cid,
        da: it.da,
        en: it.en,
        cat: it.cat,
        amt: it.amt,
        unit: it.unit,
        n: 0,
        at: Date.now(),
      });
  }
  list.forEach((d, i) =>
    saveDish({
      id: newId(),
      name: d.name,
      serves: d.serves || 2,
      ts: Date.now() + i,
      ingredients: d.ingredients.map((g) => {
        const cid = itemKey(g.da),
          e = itemDatabase()[cid],
          u = e ? standardAmount(e).unit : g.unit,
          c = amountInUnit(g.amt, g.unit, u);
        return {
          cid,
          da: e ? e.da : g.da,
          en: e ? e.en : g.en,
          amt: c != null ? c : g.amt,
          unit: c != null ? u : g.unit,
        };
      }),
    }),
  );
}
// every brand-new list starts with one classic in its recipes (lists you join keep what they have)
const WELCOME_ITEMS = [
  { da: 'Ladyfingers', en: 'Ladyfingers', cat: 'kolonial', unit: 'pack', amt: 1 },
  { da: 'Vaniljecreme', en: 'Custard', cat: 'mejeri', unit: 'pack', amt: 1 },
];
const WELCOME_DISHES = [
  {
    name: "Rachel's trifle",
    serves: 8,
    ingredients: [
      { da: 'Ladyfingers', en: 'Ladyfingers', amt: 1, unit: 'pack' },
      { da: 'Marmelade', en: 'Jam', amt: 1, unit: 'pack' },
      { da: 'Vaniljecreme', en: 'Custard', amt: 2, unit: 'pack' },
      { da: 'Hindbær', en: 'Raspberries', amt: 250, unit: 'g' },
      { da: 'Hakket oksekød', en: 'Ground beef', amt: 500, unit: 'g' },
      { da: 'Frosne ærter', en: 'Frozen peas', amt: 1, unit: 'pack' },
      { da: 'Løg', en: 'Onions', amt: 0.2, unit: 'kg' },
      { da: 'Bananer', en: 'Bananas', amt: 1, unit: 'bunch' },
      { da: 'Piskefløde', en: 'Whipping cream', amt: 5, unit: 'dl' },
    ],
  },
];
var starterPack = null;
async function loadStarterPack() {
  if (!starterPack)
    try {
      starterPack = await (await fetch('dishes-pack.json', { cache: 'no-cache' })).json();
    } catch {}
  return starterPack;
}
// in the Dishes tab: a button that says how many starter dishes this list doesn't have yet (hidden when none)
function updateStarterButton() {
  const b = $('#packBtn2');
  if (!starterPack || !listCode) {
    b.hidden = true;
    return;
  }
  const n = starterPack.dishes.filter((d) => !findDishByName(d.name)).length;
  b.hidden = !n;
  b.textContent = `＋ Add ${n} starter dishes with recipes`;
}
loadStarterPack().then(updateStarterButton);
$('#packBtn2').onclick = () => $('#packBtn').onclick();
$('#packBtn').onclick = async () => {
  if (!(await loadStarterPack())) return alert("Couldn't load the starter dishes. Check the connection and try again.");
  const todo = starterPack.dishes.filter((d) => !findDishByName(d.name));
  if (!todo.length) return alert('All starter dishes are already in this list.');
  if (
    !confirm(
      `Add ${todo.length} dishes with recipes (for 2) to this list? Dishes you already have are kept as they are.`,
    )
  )
    return;
  addDishes(starterPack.items, todo);
  $('#dlg').close();
  setTab('d', 1);
  $('#dsHint').textContent = `Added ${todo.length} dishes. Tap one to see its recipe.`;
  setTimeout(() => ($('#dsHint').textContent = ''), 6000);
};
