// Groceries tab: adding, amounts, the cart, the item database (catalog) and categories.
const { test, expect, LIST, addItem, groceryNames, cartNames } = require('../fixtures');

const items = (cloud) => cloud.list(`lists/${LIST}/items`);
const catalog = (cloud) => cloud.list(`lists/${LIST}/catalog`);

test('a known item lands in its category with its standard unit and syncs to the other phone', async ({
  phone,
  cloud,
}) => {
  const a = await phone();
  const b = await phone({ device: 'iPhone 13' });
  await addItem(a, '2 mælk');
  await addItem(a, 'æbler');
  await expect.poll(() => groceryNames(b)).toEqual(['Æbler', 'Mælk']); // fruit & veg comes before dairy
  const milk = items(cloud).find((i) => i.da === 'Mælk');
  expect(milk).toMatchObject({ cid: 'mælk', en: 'Milk', cat: 'mejeri', amt: 2, unit: 'l', done: false });
  expect(catalog(cloud).find((c) => c.id === 'mælk')).toMatchObject({ da: 'Mælk', n: 1 });
  await expect(a.locator('#cntG')).toHaveText('2');
});

test('on the list, the English name sits on its own line under the Danish one', async ({ phone }) => {
  const a = await phone();
  await addItem(a, 'gulerødder');
  const box = (sel) => a.locator(`#todo .item .txt ${sel}`).boundingBox();
  const [da, en] = [await box('.da'), await box('.en')];
  expect(await a.locator('#todo .item .en').textContent()).toBe('Carrots');
  expect(en.y).toBeGreaterThanOrEqual(da.y + da.height - 2);
  expect(Math.abs(en.x - da.x)).toBeLessThan(2);
});

test('search ignores æ/ø/å spelling and a suggestion adds the item', async ({ phone }) => {
  const a = await phone();
  await a.fill('#newItem', 'aebl');
  await expect(a.locator('#chips .sg').first()).toContainText('Æbler');
  await a.tap('#chips .sg >> nth=0');
  await expect.poll(() => groceryNames(a)).toEqual(['Æbler']);
  await a.fill('#newItem', 'loeg');
  await expect(a.locator('#chips .sg').first()).toContainText('Løg');
});

test('the amount steps with − / +, and items tick into the cart and clear out', async ({ phone, cloud }) => {
  const a = await phone();
  await addItem(a, 'mælk'); // 1 l
  const plus = a.locator('#todo [data-qp]');
  await plus.tap();
  await plus.tap();
  await expect(a.locator('#todo .qv b')).toHaveText('2');
  await a.locator('#todo [data-qm]').tap();
  await expect(a.locator('#todo .qv b')).toHaveText('1,5');
  expect(items(cloud)[0]).toMatchObject({ amt: 1.5, unit: 'l' });

  await a.tap('#todo .chk');
  await expect.poll(() => cartNames(a)).toEqual(['Mælk']);
  expect(items(cloud)[0].done).toBe(true);
  await expect(a.locator('#doneHead')).toBeVisible();
  a.answers.push(true);
  await a.tap('#clearDone');
  await expect.poll(() => items(cloud).length).toBe(0);
  expect(a.dialogs.pop()).toContain('Remove 1 item from the cart?');
});

test('adding an item that is in the cart moves it back to the list instead of duplicating it', async ({
  phone,
  cloud,
}) => {
  const a = await phone();
  await addItem(a, 'mælk');
  await a.tap('#todo .chk');
  await addItem(a, 'mælk');
  await expect.poll(() => groceryNames(a)).toEqual(['Mælk']);
  expect(items(cloud)).toHaveLength(1);
  await addItem(a, 'mælk'); // already on the list: ignored
  expect(items(cloud)).toHaveLength(1);
});

test('an unknown item goes under Andet, and setting it up creates a category and a database entry', async ({
  phone,
  cloud,
}) => {
  const a = await phone();
  await addItem(a, 'Saffranstråde');
  await expect.poll(() => items(cloud)[0]?.cat).toBe('andet');
  await a.tap('#todo .txt');
  await expect(a.locator('#catDlg')).toBeVisible();
  await a.fill('#cdEn', 'Saffron threads');
  await a.fill('#cdNewDa', 'Krydderiskab');
  await expect(a.locator('#cdHint')).toContainText('Will create category');
  await a.tap('#cdUnits [data-un="g"]');
  await a.fill('#cdAmt', '2');
  await a.tap('#cdSave');
  await expect
    .poll(() => cloud.list(`lists/${LIST}/cats`))
    .toEqual([
      expect.objectContaining({
        id: 'c_krydderiskab',
        da: 'Krydderiskab',
        color: expect.stringMatching(/^#[0-9a-fA-F]{6}$/),
      }),
    ]);
  expect(items(cloud)[0]).toMatchObject({
    da: 'Saffranstråde',
    en: 'Saffron threads',
    cat: 'c_krydderiskab',
    amt: 2,
    unit: 'g',
  });
  expect(catalog(cloud).find((c) => c.id === 'saffranstråde')).toMatchObject({
    cat: 'c_krydderiskab',
    amt: 2,
    unit: 'g',
  });
  // next time it's known: typed again after clearing, it goes straight into the new category
  await a.tap('#todo .txt');
  await a.tap('#cdDel');
  await addItem(a, 'saffranstråde');
  await expect.poll(() => items(cloud)[0]?.cat).toBe('c_krydderiskab');
});

test('“Forget item” removes a one-off item from the list and from the database', async ({ phone, cloud }) => {
  const a = await phone();
  await addItem(a, 'Engangsting');
  await expect.poll(() => catalog(cloud).length).toBe(1);
  await a.tap('#todo .txt');
  await a.tap('#cdForget');
  await expect.poll(() => items(cloud).length).toBe(0);
  expect(catalog(cloud)).toHaveLength(0);
});

test('the manager lists your own items and categories and can remove them', async ({ phone, cloud }) => {
  const a = await phone();
  await addItem(a, 'Hjemmelavet pesto');
  await a.tap('#menu');
  await a.tap('#mgrBtn');
  await expect(a.locator('#mgrList')).toContainText('Hjemmelavet pesto');
  await a.tap('#mgrList [data-md]');
  await expect.poll(() => catalog(cloud).length).toBe(0);
});

test('a note on an item (e.g. a size) shows as a tag on both phones and is gone the next time it is added', async ({
  phone,
  cloud,
}) => {
  const a = await phone();
  const b = await phone({ device: 'iPhone 13' });
  await addItem(a, 'bleer');
  await a.tap('#todo .item .txt');
  await expect(a.locator('#cdNoteBox')).toBeVisible();
  await expect(a.locator('#cdNote')).toHaveAttribute('maxlength', '20');
  await a.fill('#cdNote', '  Size   6 ');
  await a.tap('#cdSave');
  await expect.poll(() => items(cloud)[0]?.note).toBe('Size 6');
  await expect(b.locator('#todo .item .gnote')).toHaveText('Size 6');
  expect(await groceryNames(b)).toEqual(['Bleer']); // the name itself is unchanged
  // emptying the field removes it
  await a.tap('#todo .item .txt');
  await expect(a.locator('#cdNote')).toHaveValue('Size 6');
  await a.fill('#cdNote', '');
  await a.tap('#cdSave');
  await expect.poll(() => 'note' in items(cloud)[0]).toBe(false);
  // a note is for this shopping trip: bought, then added again, it starts without one
  await a.tap('#todo .item .txt');
  await a.fill('#cdNote', 'Size 6');
  await a.tap('#cdSave');
  await a.tap('#todo .chk');
  await expect(a.locator('#done .item .gnote')).toHaveText('Size 6'); // still shown in the cart
  await addItem(a, 'bleer');
  await expect.poll(() => items(cloud)[0]).toMatchObject({ done: false });
  expect('note' in items(cloud)[0]).toBe(false);
  await expect(a.locator('#todo .item .gnote')).toHaveCount(0);
});

test('an item can be edited from the manager: category, English name, standard amount; the list follows', async ({
  phone,
  cloud,
}) => {
  const a = await phone();
  await addItem(a, 'Drueagurker'); // unknown: lands under Andet
  await expect.poll(() => catalog(cloud).find((c) => c.id === 'drueagurker')?.cat).toBe('andet');
  await a.tap('#menu');
  await a.tap('#mgrBtn');
  await a.tap('#mgrList [data-me="drueagurker"]');
  await expect(a.locator('#cdTitle')).toHaveText('Edit item in the database');
  await expect(a.locator('#cdDa')).toHaveJSProperty('readOnly', true); // recipes point to it by this name
  await expect(a.locator('#cdNoteBox')).toBeHidden();
  await a.fill('#cdEn', 'Gherkins');
  await a.tap('#cdCats [data-cc="kolonial"]');
  await a.tap('#cdUnits [data-un="can"]');
  await a.tap('#cdSave');
  await expect
    .poll(() => catalog(cloud).find((c) => c.id === 'drueagurker'))
    .toMatchObject({ da: 'Drueagurker', en: 'Gherkins', cat: 'kolonial', unit: 'can' });
  await expect(a.locator('#mgrList [data-me="drueagurker"]')).toContainText('Gherkins');
  expect(items(cloud)[0]).toMatchObject({ cat: 'kolonial', en: 'Gherkins' }); // the one on the list moved too
  // an item dialog opened from the list afterwards can still rename
  await a.tap('#mgrClose');
  await a.tap('#todo .item .txt');
  await expect(a.locator('#cdDa')).toHaveJSProperty('readOnly', false);
});

test('the manager has a search: by name (æ/ø/å-proof, Danish or English) or by category', async ({ phone }) => {
  const a = await phone();
  for (const t of ['Drueagurker', 'Salsiccia', 'mælk']) await addItem(a, t);
  await a.tap('#menu');
  await a.tap('#mgrBtn');
  await expect(a.locator('#mgrSearch')).not.toBeFocused(); // no keyboard until it's tapped
  const shown = () => a.$$eval('#mgrList [data-me]', (e) => e.map((x) => x.querySelector('.da').textContent));
  await expect.poll(shown).toEqual(expect.arrayContaining(['Drueagurker', 'Salsiccia', 'Mælk']));
  await a.fill('#mgrSearch', 'maelk');
  await expect.poll(shown).toEqual(['Mælk']);
  await a.fill('#mgrSearch', 'milk');
  await expect.poll(shown).toEqual(['Mælk']);
  await a.fill('#mgrSearch', 'andet'); // everything still without a section
  await expect.poll(shown).toEqual(['Drueagurker', 'Salsiccia']);
  await a.fill('#mgrSearch', 'zzz');
  await expect(a.locator('#mgrList')).toContainText('No matches.');
  // opening it again starts with an empty search
  await a.tap('#mgrClose');
  await a.tap('#menu');
  await a.tap('#mgrBtn');
  await expect(a.locator('#mgrSearch')).toHaveValue('');
});

test('Share sends what is left to buy as text (not the cart), or copies it where there is no share sheet', async ({
  phone,
}) => {
  const a = await phone();
  await expect(a.locator('#gShare')).toBeHidden(); // nothing to buy
  await a.addInitScript(() => {
    window.__shared = [];
    navigator.share = async (d) => window.__shared.push(d);
  });
  await a.reload();
  for (const t of ['2 mælk', 'æbler', 'bleer']) await addItem(a, t);
  await a.tap('#todo .item:has-text("Bleer") .txt');
  await a.fill('#cdNote', 'Size 6');
  await a.tap('#cdSave');
  await addItem(a, 'kaffe');
  await a.tap('#todo .item:has-text("Kaffe") .chk'); // in the cart: left out
  await expect(a.locator('#gShare')).toHaveText('Share');
  await a.tap('#gShare');
  const text = (await a.evaluate(() => window.__shared))[0].text;
  expect(text.split('\n')[0]).toBe('Groceries');
  expect(text).toContain('• Mælk, 2 l');
  expect(text).toContain('• Æbler, ');
  expect(text).toContain('(Size 6)');
  expect(text).not.toContain('Kaffe');
  expect(text.indexOf('Æbler')).toBeLessThan(text.indexOf('Mælk')); // in the list's order: fruit before dairy

  // a phone without a share sheet: Copy
  const b = await phone({ device: 'iPhone 13' });
  await b.addInitScript(() => {
    delete Navigator.prototype.share;
    window.__copied = [];
    navigator.clipboard.writeText = async (t) => window.__copied.push(t);
  });
  await b.reload();
  await expect(b.locator('#gShare')).toHaveText('Copy');
  await b.tap('#gShare');
  await expect(b.locator('#gShare')).toHaveText('Copied ✓');
  expect((await b.evaluate(() => window.__copied))[0]).toBe(text);
});

test('the keyboard ✓ (Enter) in the item dialog saves, from the note or any other field', async ({ phone, cloud }) => {
  const a = await phone();
  await addItem(a, 'jordnøddesmør');
  await a.tap('#todo .item .txt');
  await a.fill('#cdNote', 'Coop');
  await a.press('#cdNote', 'Enter');
  await expect(a.locator('#catDlg')).toBeHidden();
  await expect.poll(() => items(cloud)[0]?.note).toBe('Coop');
  await a.tap('#todo .item .txt');
  await a.fill('#cdAmt', '3');
  await a.press('#cdAmt', 'Enter');
  await expect(a.locator('#catDlg')).toBeHidden();
  await expect.poll(() => items(cloud)[0]?.amt).toBe(3);
});
