// Phone-only mode: turned on by a secret ?local=KEY link, nothing ever goes to Firestore, backup reminders.
const { test, expect, LIST, addItem, addTodo, tab, groceryNames } = require('../fixtures');

// the real key's fingerprint is in js/core.js; the tests swap in the fingerprint of a test key
const KEY = 'TESTKEY123';
const KEY_HASH = '1f0bcc7d75cfaf1cdc08ffbdad4916e146e2b2c7e627f9d7b5dd94857a37153b';
const DAY = 864e5;

/** a phone whose app knows the test key, opened at `path` */
async function open(phone, path, opts = {}) {
  const page = await phone({ ...opts, list: null });
  await page.context().route(/\/js\/core\.js/, async (r) => {
    const res = await r.fetch();
    const body = (await res.text()).replace(
      /const LOCAL_KEY_HASHES = \[[^\]]*\];/,
      `const LOCAL_KEY_HASHES = ['${KEY_HASH}'];`,
    );
    await r.fulfill({ response: res, body });
  });
  await page.goto(path);
  await page.waitForTimeout(300);
  return page;
}

test('the secret link turns on phone-only mode: everything stays on the phone, nothing reaches Firestore', async ({
  phone,
  cloud,
}) => {
  const a = await open(phone, `./?local=${KEY}`);
  await expect(a.locator('#main')).toBeVisible();
  await expect(a.locator('#sync')).toHaveText('this phone only');
  expect(new URL(a.url()).search).toBe(`?local=${KEY}`); // an iPhone home-screen app added from here starts the same
  await addItem(a, 'mælk');
  await tab(a, 'todos');
  await addTodo(a, 'Call the plumber');
  // new lists and notes don't ask shared or private
  await a.tap('#tlChips [data-tl="+"]');
  await expect(a.locator('#tlKindBox')).toBeHidden();
  await a.fill('#tlName', 'Gifts');
  await a.tap('#tlDlg [data-tt="note"]');
  await a.tap('#tlSave');
  await a.tap('#tdNote');
  await a.keyboard.type('Scarf');
  await expect(a.locator('#tdTip')).toHaveText('saved ✓');
  // the menu has nothing to share, no private code and no "leave"
  await a.tap('#menu');
  for (const s of ['#shareSec', '#privSec', '#leaveBtn']) await expect(a.locator(s)).toBeHidden();
  await expect(a.locator('#bkLocal')).toBeVisible();
  await expect(a.locator('#bkLast')).toHaveText('No backup yet.');
  await a.tap('#closeBtn');
  expect(Object.keys(cloud.docs)).toEqual([]);

  // still there after reopening, and a list link can't replace it
  await a.goto(`./?list=${LIST}`);
  await a.waitForTimeout(300);
  await expect(a.locator('#sync')).toHaveText('this phone only');
  expect(await groceryNames(a)).toEqual(['Mælk']);
  await tab(a, 'todos');
  await a.tap('#tlChips .chip >> text=Gifts');
  await expect(a.locator('#tdNote')).toHaveValue('Scarf');
  expect(Object.keys(cloud.docs)).toEqual([]);
});

test('a wrong key does nothing', async ({ phone }) => {
  const a = await open(phone, './?local=GUESSED');
  await expect(a.locator('#setup')).toBeVisible();
  await expect(a.locator('#main')).toBeHidden();
});

test('a phone that already has a list asks before switching, and starts empty', async ({ phone, cloud }) => {
  const a = await phone();
  await addItem(a, 'mælk');
  await expect.poll(() => cloud.list(`lists/${LIST}/items`).length).toBe(1);
  await a.context().route(/\/js\/core\.js/, async (r) => {
    const res = await r.fetch();
    const body = (await res.text()).replace(
      /const LOCAL_KEY_HASHES = \[[^\]]*\];/,
      `const LOCAL_KEY_HASHES = ['${KEY_HASH}'];`,
    );
    await r.fulfill({ response: res, body });
  });
  a.answers.push(false);
  await a.goto(`./?local=${KEY}`);
  await a.waitForTimeout(300);
  expect(a.dialogs.pop()).toContain('Use Home log on this phone only?');
  await expect(a.locator('#sync')).not.toHaveText('this phone only');
  expect(await groceryNames(a)).toEqual(['Mælk']);
  a.answers.push(true);
  await a.goto(`./?local=${KEY}`);
  await a.waitForTimeout(300);
  await expect(a.locator('#sync')).toHaveText('this phone only');
  expect(await groceryNames(a)).toEqual([]);
  expect(cloud.list(`lists/${LIST}/items`)).toHaveLength(1); // the shared list itself is untouched
});

test('backup reminder: shows when due, "Later" waits, exporting resets it, and it can be switched off', async ({
  phone,
}) => {
  const a = await open(phone, `./?local=${KEY}`);
  await expect(a.locator('#bkNag')).toBeHidden(); // first reminder two weeks after starting
  const due = { remind: true, next: Date.now() - 1000, last: 0 };
  await a.evaluate((s) => localStorage.setItem('cart-log.bk', JSON.stringify(s)), due);
  await a.reload();
  await expect(a.locator('#bkNag')).toBeVisible();
  await expect(a.locator('#bkNagTxt')).toHaveText('Your lists are only on this phone. No backup yet.');
  await a.tap('#bkLater');
  await expect(a.locator('#bkNag')).toBeHidden();
  const later = await a.evaluate(() => JSON.parse(localStorage.getItem('cart-log.bk')).next);
  expect(later - Date.now()).toBeGreaterThan(2.9 * DAY);

  // back up now: a file is downloaded and the next reminder is two weeks away
  await a.evaluate((s) => localStorage.setItem('cart-log.bk', JSON.stringify(s)), due);
  await a.reload();
  const [download] = await Promise.all([a.waitForEvent('download'), a.tap('#bkNow')]);
  expect(download.suggestedFilename()).toMatch(/^home-log-.*\.json$/);
  await expect(a.locator('#bkNag')).toBeHidden();
  const st = await a.evaluate(() => JSON.parse(localStorage.getItem('cart-log.bk')));
  expect(st.next - Date.now()).toBeGreaterThan(13.9 * DAY);
  expect(Date.now() - st.last).toBeLessThan(60000);

  // switched off in ⋯: no reminder even when due
  await a.tap('#menu');
  await expect(a.locator('#bkLast')).toContainText('Last backup:');
  await a.locator('#bkRemind').uncheck();
  await a.tap('#closeBtn');
  await a.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('cart-log.bk'));
    localStorage.setItem('cart-log.bk', JSON.stringify({ ...s, next: 0 }));
  });
  await a.reload();
  await expect(a.locator('#bkNag')).toBeHidden();
});
