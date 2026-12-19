// Notes tab: shared Home list, headings, drag order, folding, paste import, extra and private lists.
const { test, expect, LIST, addTodo, todoRows, dragTodo, paste, tab, touch } = require('../fixtures');

const shared = (cloud) => cloud.list(`lists/${LIST}/todos`);
const ordered = (docs) =>
  docs
    .filter((t) => !t.done)
    .sort((x, y) => x.order - y.order)
    .map((t) => (t.head ? '#' : '') + t.text);

test('add, edit in place, tick into Done, untick, delete and clear done', async ({ phone, cloud }) => {
  const a = await phone();
  await tab(a, 'todos');
  await expect(a.locator('#tdNew')).toHaveAttribute('placeholder', 'Add an item…');
  for (const t of ['Buy bulbs', 'Fix drawer', 'Call plumber']) await addTodo(a, t);
  await expect.poll(() => todoRows(a)).toEqual(['Buy bulbs', 'Fix drawer', 'Call plumber']);
  await expect(a.locator('#tdOpen .rn').first()).toHaveText('•');
  expect(shared(cloud).every((t) => !('list' in t))).toBe(true); // Home's to-dos have no list field

  await a.tap('#tdOpen .tdt >> text=Fix drawer');
  await a.keyboard.press('End');
  await a.keyboard.type(' in kitchen');
  await a.keyboard.press('Enter');
  await expect.poll(() => todoRows(a)).toEqual(['Buy bulbs', 'Fix drawer in kitchen', 'Call plumber']);

  await a.tap('#tdOpen .td:has-text("Buy bulbs") .tchk');
  await expect(a.locator('#tdDone .tdt')).toHaveText(['Buy bulbs']);
  await expect(a.locator('#tdN')).toHaveText(' · 2');
  await a.tap('#tdDone .tchk');
  await expect.poll(() => todoRows(a)).toContain('Buy bulbs');

  await a.tap('#tdOpen .td:has-text("Call plumber") .x');
  await expect.poll(() => shared(cloud).length).toBe(2);
  await a.tap('#tdOpen .td:has-text("Buy bulbs") .tchk');
  a.answers.push(true);
  await a.tap('#tdClear');
  await expect.poll(() => shared(cloud).map((t) => t.text)).toEqual(['Fix drawer in kitchen']);
});

test('headings: H adds one heading then switches back; bullets for items; deleting a heading asks first', async ({
  phone,
  cloud,
}) => {
  const a = await phone();
  await tab(a, 'todos');
  await a.tap('#tdNew');
  await a.tap('#tdHeadBtn');
  await expect(a.locator('#tdNew')).toHaveAttribute('placeholder', 'Add a heading…');
  await expect(a.locator('#tdNew')).toBeFocused(); // the keyboard stays up
  await addTodo(a, 'Kitchen');
  await expect(a.locator('#tdHeadBtn')).toHaveAttribute('aria-pressed', 'false');
  await addTodo(a, 'Fix drawer');
  await expect.poll(() => todoRows(a)).toEqual(['#Kitchen', 'Fix drawer']);
  expect(shared(cloud).find((t) => t.text === 'Kitchen')).toMatchObject({ head: true });
  await expect(a.locator('#tdN')).toHaveText(' · 1'); // headings don't count
  await expect(a.locator('.tab[data-tab="t"] .cnt')).toHaveCount(0); // no count on the Notes tab
  await expect(a.locator('#tdOpen .td.hd .tchk')).toHaveCount(0);

  a.answers.push(false);
  await a.tap('#tdOpen .td.hd .x');
  expect(a.dialogs.pop()).toContain('Delete the heading "Kitchen"? Its to-dos stay in the list.');
  await expect.poll(() => todoRows(a)).toEqual(['#Kitchen', 'Fix drawer']);
  a.answers.push(true);
  await a.tap('#tdOpen .td.hd .x');
  await expect.poll(() => todoRows(a)).toEqual(['Fix drawer']);
});

test('＋ on a heading adds items at the end of that section, unfolding it, and the other phone gets them there', async ({
  phone,
  cloud,
}) => {
  const a = await phone();
  const b = await phone({ device: 'iPhone 13' });
  await tab(a, 'todos');
  await tab(b, 'todos');
  await paste(a, '#tdNew', 'A\n- a1\nB\n- b1\nC\n- c1');
  await a.tap('#tdOpen .td.hd:has-text("B") .hcv'); // fold B
  await a.tap('#tdOpen .td.hd:has-text("B") .hadd');
  await expect(a.locator('#tdOpen .tadd-in')).toBeFocused();
  await expect(a.locator('#tdOpen .tadd-in')).toHaveAttribute('placeholder', 'Add to B…');
  await a.keyboard.type('b2');
  await a.keyboard.press('Enter');
  await expect(a.locator('#tdOpen .tadd-in')).toBeFocused(); // stays open for the next one
  await a.keyboard.type('b3');
  await a.keyboard.press('Enter');
  await expect.poll(() => todoRows(a)).toEqual(['#A', 'a1', '#B', 'b1', 'b2', 'b3', '#C', 'c1']);
  await expect.poll(() => todoRows(b)).toEqual(['#A', 'a1', '#B', 'b1', 'b2', 'b3', '#C', 'c1']);
  expect(ordered(shared(cloud))).toEqual(['#A', 'a1', '#B', 'b1', 'b2', 'b3', '#C', 'c1']);
  expect(shared(cloud).find((t) => t.text === 'b2')).not.toHaveProperty('head');
  // the last heading: items go at the very end
  await a.tap('#tdOpen .td.hd:has-text("C") .hadd');
  await a.keyboard.type('c2');
  await a.keyboard.press('Enter');
  await expect.poll(() => todoRows(a)).toEqual(['#A', 'a1', '#B', 'b1', 'b2', 'b3', '#C', 'c1', 'c2']);
  // tapping away with the line empty closes it
  await a.evaluate(() => document.activeElement.blur());
  await expect(a.locator('#tdOpen .tadd')).toHaveCount(0);
  await expect.poll(() => todoRows(a)).toEqual(['#A', 'a1', '#B', 'b1', 'b2', 'b3', '#C', 'c1', 'c2']);
});

test('the typing line under a heading keeps what is typed when the other phone changes the list, and drag still works', async ({
  phone,
}) => {
  const a = await phone();
  const b = await phone({ device: 'iPhone 13' });
  await tab(a, 'todos');
  await tab(b, 'todos');
  await paste(a, '#tdNew', 'A\n- a1\n- a2\nB\n- b1');
  await a.tap('#tdOpen .td.hd:has-text("A") .hadd');
  await a.keyboard.type('half-typed');
  await addTodo(b, 'from the other phone');
  await expect.poll(() => todoRows(a)).toContain('from the other phone');
  await expect(a.locator('#tdOpen .tadd-in')).toHaveValue('half-typed');
  await expect(a.locator('#tdOpen .tadd-in')).toBeFocused();
  await a.keyboard.press('Escape');
  await expect(a.locator('#tdOpen .tadd')).toHaveCount(0);
  await dragTodo(a, 'a1', 'b1', 'after');
  await expect.poll(() => todoRows(a)).toEqual(['#A', 'a2', '#B', 'b1', 'a1', 'from the other phone']);
});

test('a list holds up to 150 open to-dos (headings don’t count)', async ({ phone }) => {
  const a = await phone();
  await tab(a, 'todos');
  const lines = ['Big list', ...Array.from({ length: 149 }, (_, i) => `- item ${i + 1}`)];
  await paste(a, '#tdNew', lines.join('\n'));
  await expect(a.locator('#tdN')).toHaveText(' · 149');
  await expect(a.locator('#tdHint')).toHaveText('149 of 150');
  await addTodo(a, 'number 150');
  await expect(a.locator('#tdN')).toHaveText(' · 150');
  await expect(a.locator('#tdNew')).toBeDisabled();
  await expect(a.locator('#tdNew')).toHaveAttribute('placeholder', 'List is full (150). Tick or delete one first');
  // headings can still be added
  await a.tap('#tdHeadBtn');
  await expect(a.locator('#tdNew')).toBeEnabled();
  await addTodo(a, 'Another heading');
  await expect(a.locator('#tdN')).toHaveText(' · 150');
  // ticking one frees a place
  await a.tap('#tdOpen .td:has-text("item 1") .tchk >> nth=0');
  await expect(a.locator('#tdNew')).toBeEnabled();
});

test('pasting several lines adds headings and items; a bare "-" is skipped', async ({ phone }) => {
  const a = await phone();
  await tab(a, 'todos');
  await paste(
    a,
    '#tdNew',
    'Stevens\n-\n\nGiant Talon E\n- Bleed brakes\n- Add side bags\n• Change tires\nNS:\n* Bed brake pads ',
  );
  await expect
    .poll(() => todoRows(a))
    .toEqual(['#Stevens', '#Giant Talon E', 'Bleed brakes', 'Add side bags', 'Change tires', '#NS', 'Bed brake pads']);
  expect(a.dialogs.pop()).toBe('Add 3 headings and 4 to-dos to "Home"?');
  await expect(a.locator('#tdNew')).toHaveValue('');
});

test('hold and drag reorders an item and the other phone gets the same order', async ({ phone, cloud }) => {
  const a = await phone();
  const b = await phone({ device: 'iPhone 13' });
  await tab(a, 'todos');
  await tab(b, 'todos');
  for (const t of ['one', 'two', 'three', 'four']) await addTodo(a, t);
  await a.evaluate(() => document.activeElement.blur());
  await dragTodo(a, 'one', 'three', 'after');
  await expect.poll(() => todoRows(a)).toEqual(['two', 'three', 'one', 'four']);
  await expect.poll(() => todoRows(b)).toEqual(['two', 'three', 'one', 'four']);
  expect(ordered(shared(cloud))).toEqual(['two', 'three', 'one', 'four']);
});

test('dragging a heading moves its whole section; loose items stay on top; items move between sections', async ({
  phone,
  cloud,
}) => {
  const a = await phone();
  await tab(a, 'todos');
  await paste(a, '#tdNew', '- loose\nA\n- a1\n- a2\nB\n- b1\nC\n- c1\n- c2');
  await expect.poll(() => todoRows(a)).toEqual(['loose', '#A', 'a1', 'a2', '#B', 'b1', '#C', 'c1', 'c2']);
  await a.evaluate(() => document.activeElement.blur());

  // the heading stays under the finger while its section is folded away
  const from = await a.evaluate(() => {
    const r = [...document.querySelectorAll('#tdOpen .td.hd')]
      .find((e) => e.textContent.includes('C'))
      .getBoundingClientRect();
    return { x: r.x + r.width / 3, y: r.y + r.height / 2 };
  });
  const t = await touch(a);
  await t.start(from.x, from.y);
  await a.waitForTimeout(600);
  const lifted = await a.evaluate(() => {
    const el = document.querySelector('.td.lift');
    const r = el.getBoundingClientRect();
    return { y: r.y + r.height / 2, label: el.querySelector('.hdn').textContent };
  });
  expect(lifted.label).toBe('+2 to-dos');
  expect(Math.abs(lifted.y - from.y)).toBeLessThan(3);
  await t.end();
  await a.waitForTimeout(700);

  await dragTodo(a, 'C', 'A', 'before');
  await expect.poll(() => todoRows(a)).toEqual(['loose', '#C', 'c1', 'c2', '#A', 'a1', 'a2', '#B', 'b1']);
  await dragTodo(a, 'A', 'b1', 'after');
  await expect.poll(() => todoRows(a)).toEqual(['loose', '#C', 'c1', 'c2', '#B', 'b1', '#A', 'a1', 'a2']);
  await dragTodo(a, 'b1', 'a1', 'before');
  await expect.poll(() => todoRows(a)).toEqual(['loose', '#C', 'c1', 'c2', '#B', '#A', 'b1', 'a1', 'a2']);
  await expect.poll(() => ordered(shared(cloud))).toEqual(['loose', '#C', 'c1', 'c2', '#B', '#A', 'b1', 'a1', 'a2']);
});

test('after a drop, a stray tap on the input does not pop up the keyboard', async ({ phone }) => {
  const a = await phone();
  await tab(a, 'todos');
  for (const t of ['one', 'two']) await addTodo(a, t);
  await a.evaluate(() => document.activeElement.blur());
  const from = await a.evaluate(() => {
    const r = document.querySelector('#tdOpen .td .tdt').getBoundingClientRect();
    return { x: r.x + 20, y: r.y + r.height / 2 };
  });
  const t = await touch(a);
  await t.start(from.x, from.y);
  await a.waitForTimeout(600);
  await t.move(from.x, from.y + 60);
  await t.end();
  await a.waitForTimeout(80);
  const box = await a.locator('#tdNew').boundingBox();
  await a.mouse.click(box.x + 20, box.y + 10);
  await expect(a.locator('#tdNew')).not.toBeFocused();
  await a.waitForTimeout(700);
  await a.tap('#tdNew');
  await expect(a.locator('#tdNew')).toBeFocused();
});

test('folding a heading hides its items on this phone only and is remembered', async ({ phone }) => {
  const a = await phone();
  const b = await phone({ device: 'iPhone 13' });
  await tab(a, 'todos');
  await tab(b, 'todos');
  await paste(a, '#tdNew', 'A\n- a1\nB\n- b1\n- b2\n- b3\nC\n- c1');
  await a.tap('#tdOpen .td.hd:has-text("B") .hcv');
  await expect.poll(() => todoRows(a)).toEqual(['#A', 'a1', '#▸B', '#C', 'c1']);
  await expect(a.locator('#tdOpen .td.hd.closed .hcn')).toHaveText('3');
  await expect.poll(() => todoRows(b)).toEqual(['#A', 'a1', '#B', 'b1', 'b2', 'b3', '#C', 'c1']);
  await a.reload();
  await expect.poll(() => todoRows(a)).toEqual(['#A', 'a1', '#▸B', '#C', 'c1']);
  // an item dragged past a folded section hops over it whole
  await a.evaluate(() => document.activeElement.blur());
  await dragTodo(a, 'a1', 'C', 'after');
  await expect.poll(() => todoRows(a)).toEqual(['#A', '#▸B', '#C', 'a1', 'c1']);
  // adding an item to a folded last section unfolds it
  await a.tap('#tdOpen .td.hd:has-text("C") .hcv');
  await addTodo(a, 'c2');
  await expect.poll(() => todoRows(a)).toEqual(['#A', '#▸B', '#C', 'a1', 'c1', 'c2']);
  await a.tap('#tdOpen .td.hd:has-text("B") .hcv');
  await expect.poll(() => todoRows(a)).toEqual(['#A', '#B', 'b1', 'b2', 'b3', '#C', 'a1', 'c1', 'c2']);
});

test('a private list lives under this phone’s own code and never reaches the other phone', async ({ phone, cloud }) => {
  const a = await phone();
  const b = await phone({ device: 'iPhone 13' });
  await tab(a, 'todos');
  await tab(b, 'todos');
  await a.tap('#tlChips .chip.add');
  await expect(a.locator('#tlDlg')).toBeVisible();
  await expect(a.locator('#tlHead')).toBeFocused(); // no keyboard on open
  await a.fill('#tlName', 'Bike fleet');
  await a.tap('#tlEmo [data-te="🚲"]');
  await expect(a.locator('#tlDlg [data-tk="priv"]')).toHaveClass(/sel/); // private is the default
  await a.tap('#tlSave');
  await expect(a.locator('#tlChips .chip.on')).toHaveText('🚲 Bike fleet 🔒');
  for (const t of ['Bleed brakes', 'New grips']) await addTodo(a, t);
  const me = await a.evaluate(() => JSON.parse(localStorage.getItem('cart-log.me')));
  expect(me).toMatch(/^[A-Z2-9]{8}$/);
  expect(me).not.toBe(LIST);
  await expect
    .poll(() =>
      cloud
        .list(`lists/${me}/todos`)
        .map((t) => t.text)
        .sort(),
    )
    .toEqual(['Bleed brakes', 'New grips']);
  expect(cloud.list(`lists/${me}/meta`)).toEqual([
    expect.objectContaining({ kind: 'tl', name: 'Bike fleet', emoji: '🚲' }),
  ]);
  expect(JSON.stringify(cloud.keys(`lists/${LIST}/`).map((k) => cloud.docs[k]))).not.toContain('Bike fleet');
  await expect(b.locator('#tlChips .chip')).toHaveText(['🏠 Home', '＋ New']);
  // the private code shows only in the menu
  await a.tap('#menu');
  await expect(a.locator('#meShow')).toHaveText(me);
  await a.evaluate(() => document.querySelector('#dlg').close());

  // restore on a new phone with the code
  const c = await phone();
  await tab(c, 'todos');
  c.answers.push(me);
  await c.tap('#menu');
  await c.tap('#meBtn');
  await c.evaluate(() => document.querySelector('#dlg').close());
  await expect(c.locator('#tlChips .chip')).toHaveText(['🏠 Home', '🚲 Bike fleet 🔒', '＋ New']);
});

test('shared extra lists: create, rename (chip and card title), delete with its to-dos', async ({ phone, cloud }) => {
  const a = await phone();
  const b = await phone({ device: 'iPhone 13' });
  await tab(a, 'todos');
  await tab(b, 'todos');
  await a.tap('#tlChips .chip.add');
  await a.fill('#tlName', 'Weekend');
  await a.tap('#tlDlg [data-tk="shared"]');
  await a.tap('#tlEmo [data-te="🌱"]');
  await a.tap('#tlSave');
  await addTodo(a, 'Rake leaves');
  await expect(b.locator('#tlChips .chip')).toHaveText(['🏠 Home', '🌱 Weekend', '＋ New']);
  const doc = shared(cloud).find((t) => t.text === 'Rake leaves');
  expect(doc.list).toMatch(/^tl_/);

  // card title: Home shows "To do" until renamed; renaming syncs
  await a.tap('#tlChips .chip >> text=Home');
  await expect(a.locator('#tdTitle')).toHaveText('To do');
  a.answers.push('House projects');
  await a.tap('#tdTitle');
  await expect(b.locator('#tdTitle')).toHaveText('House projects');
  // renaming the chip keeps the title
  await a.tap('#tlChips .chip.on');
  await a.fill('#tlName', 'Hjem');
  await a.tap('#tlSave');
  await expect(b.locator('#tlChips .chip').first()).toHaveText('🏠 Hjem');
  await expect(b.locator('#tdTitle')).toHaveText('House projects');
  a.answers.push('');
  await a.tap('#tdTitle');
  await expect(a.locator('#tdTitle')).toHaveText('To do');

  await b.tap('#tlChips .chip >> text=Weekend');
  await b.tap('#tlChips .chip.on');
  b.answers.push(true);
  await b.tap('#tlDel');
  await expect(a.locator('#tlChips .chip')).toHaveText(['🏠 Hjem', '＋ New']);
  await expect.poll(() => shared(cloud).some((t) => t.text === 'Rake leaves')).toBe(false);
});

test('a link becomes a short, tappable link that asks before opening, and ✎ edits its text and address', async ({
  phone,
  cloud,
}) => {
  const a = await phone();
  await a.context().route(/^https:\/\/(www\.)?ikea\.com\//, (r) => r.fulfill({ contentType: 'text/html', body: 'ok' }));
  await tab(a, 'todos');
  await addTodo(a, 'https://www.ikea.com/dk/da/p/billy-bogreol-hvid-00263850/');
  await addTodo(a, 'javascript:alert(1)'); // never a link
  await expect.poll(() => todoRows(a)).toEqual(['ikea.com/dk/da/p/billy-bogreol-hvid…', 'javascript:alert(1)']);
  await expect(a.locator('#tdOpen a.tlink')).toHaveCount(1);
  const doc = () => shared(cloud).find((t) => t.url);
  expect(doc()).toMatchObject({
    text: 'ikea.com/dk/da/p/billy-bogreol-hvid…',
    url: 'https://www.ikea.com/dk/da/p/billy-bogreol-hvid-00263850/',
  });

  // Cancel: nothing opens, and the row doesn't go into editing
  a.answers.push(false);
  await a.tap('#tdOpen a.tlink');
  await expect.poll(() => a.dialogs.length).toBe(1);
  expect(a.dialogs[0]).toContain('Open this link?');
  expect(a.dialogs[0]).toContain('https://www.ikea.com/dk/da/p/billy-bogreol-hvid-00263850/');
  await expect(a.locator('#tdOpen textarea')).toHaveCount(0);
  expect(a.context().pages()).toHaveLength(1);
  // OK: the page opens
  const popup = a.context().waitForEvent('page');
  a.answers.push(true);
  await a.tap('#tdOpen a.tlink');
  await (await popup).waitForURL('https://www.ikea.com/dk/da/p/billy-bogreol-hvid-00263850/');

  // ✎: new text shown, then removing the link makes it a plain to-do
  await a.tap('#tdOpen [data-le]');
  await expect(a.locator('#lkDlg')).toBeVisible();
  await expect(a.locator('#lkUrl')).toHaveValue('https://www.ikea.com/dk/da/p/billy-bogreol-hvid-00263850/');
  await a.fill('#lkText', 'Billy shelf');
  await a.fill('#lkUrl', 'not a link');
  await a.tap('#lkSave');
  await expect(a.locator('#lkHint')).toContainText('doesn’t look like a web link');
  await a.fill('#lkUrl', 'https://ikea.com/billy');
  await a.tap('#lkSave');
  await expect(a.locator('#lkDlg')).toBeHidden();
  await expect(a.locator('#tdOpen a.tlink')).toHaveText('Billy shelf');
  await expect.poll(() => doc()).toMatchObject({ text: 'Billy shelf', url: 'https://ikea.com/billy' });
  await a.tap('#tdOpen [data-le]');
  await a.fill('#lkUrl', '');
  await a.tap('#lkSave');
  await expect(a.locator('#tdOpen a.tlink')).toHaveCount(0);
  await expect.poll(() => shared(cloud).some((t) => 'url' in t)).toBe(false);
  await expect.poll(() => todoRows(a)).toEqual(['Billy shelf', 'javascript:alert(1)']);
});

test('words around a link stay as the text, and older to-dos with a link inside the text show it as a link', async ({
  phone,
  cloud,
}) => {
  cloud.docs[`lists/${LIST}/todos/old`] = {
    id: 'old',
    text: 'Recipe at https://a.dk/soup today',
    done: false,
    order: 1000,
    ts: 1,
  };
  const a = await phone();
  await tab(a, 'todos');
  await expect(a.locator('#tdOpen a.tlink')).toHaveText('a.dk/soup');
  await expect.poll(() => todoRows(a)).toEqual(['Recipe at a.dk/soup today']);
  await addTodo(a, 'Shelf: https://ikea.com/x');
  await expect.poll(() => shared(cloud).find((t) => t.url)).toMatchObject({ text: 'Shelf', url: 'https://ikea.com/x' });
  await expect(a.locator('#tdOpen a.tlink').nth(1)).toHaveText('Shelf');
  // tapping beside the text of a link item still edits its text and keeps the link
  const cell = a.locator('#tdOpen .tdt').nth(1),
    box = await cell.boundingBox();
  await cell.tap({ position: { x: box.width - 6, y: box.height / 2 } });
  await a.keyboard.press('End');
  await a.keyboard.type(' (white)');
  await a.keyboard.press('Enter');
  await expect
    .poll(() => shared(cloud).find((t) => t.url))
    .toMatchObject({ text: 'Shelf (white)', url: 'https://ikea.com/x' });
});

test('Share sends the open to-dos as text to the share sheet, or copies them where there is none', async ({
  phone,
}) => {
  const a = await phone();
  await a.addInitScript(() => {
    window.__shared = [];
    navigator.share = async (d) => window.__shared.push(d);
  });
  await a.reload();
  await tab(a, 'todos');
  await expect(a.locator('#tdShare')).toBeHidden(); // nothing to share yet
  for (const t of ['Socks', 'Shelf: https://ikea.com/x', 'Done already']) await addTodo(a, t);
  await a.tap('#tdOpen .td:has-text("Done already") .tchk');
  await a.tap('#tdShare');
  await expect
    .poll(() => a.evaluate(() => window.__shared))
    .toEqual([{ text: 'To do\n\n• Socks\n• Shelf: https://ikea.com/x' }]);

  const b = await phone({ device: 'iPhone 13' });
  await b.evaluate(() => {
    delete Navigator.prototype.share;
    window.__copied = [];
    navigator.clipboard.writeText = async (t) => window.__copied.push(t);
  });
  await tab(b, 'todos');
  await expect(b.locator('#tdShare')).toHaveText('Copy');
  await b.tap('#tdShare');
  await expect(b.locator('#tdShare')).toHaveText('Copied ✓');
  expect(await b.evaluate(() => window.__copied)).toEqual(['To do\n\n• Socks\n• Shelf: https://ikea.com/x']);
  await expect(b.locator('#tdShare')).toHaveText('Copy');
});

// ---------- notes ----------
const meta = (cloud) => cloud.list(`lists/${LIST}/meta`);

test('a shared note: made from ＋ New, typed on one phone, read and edited on the other, shared, deleted', async ({
  phone,
  cloud,
}) => {
  const a = await phone();
  const b = await phone({ device: 'iPhone 13' });
  await tab(a, 'todos');
  await tab(b, 'todos');
  await a.tap('#tlChips [data-tl="+"]');
  await expect(a.locator('#tlHead')).toHaveText('New list or note');
  await a.fill('#tlName', 'Gift ideas');
  await a.tap('#tlDlg [data-tt="note"]');
  await a.tap('#tlDlg [data-tk="shared"]');
  await a.tap('#tlSave');
  await expect(a.locator('#tdNote')).toBeVisible();
  await expect(a.locator('#tdForm')).toBeHidden(); // no add-item box on a note
  await expect(a.locator('#tdShare')).toBeHidden(); // nothing to share yet
  await expect
    .poll(() => meta(cloud).find((m) => m.name === 'Gift ideas'))
    .toMatchObject({ kind: 'tl', type: 'note', body: '' });

  await a.tap('#tdNote');
  await a.keyboard.type('Mor\n- Scarf');
  await expect(a.locator('#tdTip')).toHaveText('saving…');
  await expect(a.locator('#tdTip')).toHaveText('saved ✓');
  await expect.poll(() => meta(cloud).find((m) => m.type === 'note')?.body).toBe('Mor\n- Scarf');

  // the other phone sees it, and can add to it
  await b.tap('#tlChips .chip >> text=Gift ideas');
  await expect(b.locator('#tdNote')).toHaveValue('Mor\n- Scarf');
  await b.locator('#tdNote').focus();
  await b.keyboard.press('Control+End');
  await b.keyboard.type('\n- Book');
  await b.locator('#tdTitle').tap(); // leaving the text saves at once
  b.answers.push(false); // (the title tap asks for a new title: cancel)
  await expect.poll(() => meta(cloud).find((m) => m.type === 'note')?.body).toBe('Mor\n- Scarf\n- Book');
  await expect(a.locator('#tdNote')).toHaveValue('Mor\n- Scarf\n- Book');

  // a list stays a list next to it
  await a.tap('#tlChips .chip >> text=Home');
  await expect(a.locator('#tdForm')).toBeVisible();
  await expect(a.locator('#tdNote')).toBeHidden();
  await a.tap('#tlChips .chip >> text=Gift ideas');

  // share sends the title and the text
  await a.evaluate(() => {
    window.__copied = [];
    navigator.clipboard.writeText = async (t) => window.__copied.push(t);
  });
  await a.tap('#tdShare');
  await expect.poll(() => a.evaluate(() => window.__copied)).toEqual(['Gift ideas\n\nMor\n- Scarf\n- Book']);

  // editing it can't change its type; deleting asks first
  await a.tap('#tlChips .chip.on');
  await expect(a.locator('#tlHead')).toHaveText('Edit note');
  await expect(a.locator('#tlTypeBox')).toBeHidden();
  await a.fill('#tlName', 'Gifts');
  await a.tap('#tlSave');
  await expect
    .poll(() => meta(cloud).find((m) => m.type === 'note'))
    .toMatchObject({ name: 'Gifts', body: 'Mor\n- Scarf\n- Book' });
  await a.tap('#tlChips .chip.on');
  await expect(a.locator('#tlDel')).toHaveText('Delete note');
  a.answers.push(true);
  await a.tap('#tlDel');
  expect(a.dialogs.pop()).toBe('Delete the note "Gifts"?');
  await expect.poll(() => meta(cloud).some((m) => m.type === 'note')).toBe(false);
  await expect(b.locator('#tlChips .chip')).toHaveText(['🏠 Home', '＋ New']);
});

test('while typing in a note, a change from the other phone doesn’t replace the text', async ({ phone, cloud }) => {
  cloud.docs[`lists/${LIST}/meta/tl_n`] = {
    id: 'tl_n',
    kind: 'tl',
    name: 'Plans',
    emoji: '📝',
    ts: 1,
    type: 'note',
    body: 'One',
  };
  const a = await phone();
  await tab(a, 'todos');
  await a.tap('#tlChips .chip >> text=Plans');
  await a.locator('#tdNote').focus();
  await a.keyboard.press('Control+End');
  await a.keyboard.type(' two');
  // the other phone saves meanwhile (cloud write straight into this phone's fake SDK)
  await a.evaluate(() =>
    window.__fakeApply('lists/TESTLIST/meta/tl_n', {
      id: 'tl_n',
      kind: 'tl',
      name: 'Plans',
      emoji: '📝',
      ts: 1,
      type: 'note',
      body: 'Other',
    }),
  );
  await expect(a.locator('#tdNote')).toHaveValue('One two');
  await expect.poll(() => cloud.docs['lists/TESTLIST/meta/tl_n'].body).toBe('One two'); // last save wins
});

test('a private note stays under this phone’s own code', async ({ phone, cloud }) => {
  const a = await phone();
  await tab(a, 'todos');
  await a.tap('#tlChips [data-tl="+"]');
  await a.fill('#tlName', 'Codes');
  await a.tap('#tlDlg [data-tt="note"]');
  await a.tap('#tlSave'); // private is the default
  await a.tap('#tdNote');
  await a.keyboard.type('Door 1234');
  await expect.poll(() => cloud.keys('lists/').filter((k) => k.includes('/meta/tl_')).length).toBe(1);
  const key = cloud.keys('lists/').find((k) => k.includes('/meta/tl_'));
  expect(key.startsWith(`lists/${LIST}/`)).toBe(false);
  await expect.poll(() => cloud.docs[key].body).toBe('Door 1234');
});

test('a list turns into a note: open to-dos become its text, done ones are dropped, on both phones', async ({
  phone,
  cloud,
}) => {
  const a = await phone();
  const b = await phone({ device: 'iPhone 13' });
  await tab(a, 'todos');
  await tab(b, 'todos');
  // Home and notes have no such button
  await a.tap('#tlChips .chip.on');
  await expect(a.locator('#tlToNote')).toBeHidden();
  await a.tap('#tlCancel');
  await a.tap('#tlChips [data-tl="+"]');
  await a.fill('#tlName', 'Wishlist');
  await a.tap('#tlDlg [data-tk="shared"]');
  await a.tap('#tlSave');
  for (const t of ['Socks', 'Shelf: https://ikea.com/x', 'Old thing']) await addTodo(a, t);
  await a.tap('#tdNew');
  await a.tap('#tdHeadBtn');
  await addTodo(a, 'Books');
  await addTodo(a, 'Dune');
  await a.tap('#tdOpen .td:has-text("Old thing") .tchk');
  await expect.poll(() => shared(cloud).filter((t) => t.list).length).toBe(5);

  await a.tap('#tlChips .chip.on');
  await expect(a.locator('#tlToNote')).toBeVisible();
  a.answers.push(true);
  await a.tap('#tlToNote');
  expect(a.dialogs.pop()).toBe(
    'Turn "Wishlist" into a note?\n\nIts to-dos become lines of text (the 1 done one is left out). A note can\'t be turned back into a list.',
  );
  await expect(a.locator('#tdNote')).toHaveValue('- Socks\n- Shelf: https://ikea.com/x\n\nBooks\n- Dune');
  await expect.poll(() => meta(cloud).find((m) => m.name === 'Wishlist')).toMatchObject({ type: 'note' });
  expect(shared(cloud).filter((t) => t.list)).toEqual([]);
  await b.tap('#tlChips .chip >> text=Wishlist');
  await expect(b.locator('#tdNote')).toHaveValue('- Socks\n- Shelf: https://ikea.com/x\n\nBooks\n- Dune');
  // a note can't go back
  await a.tap('#tlChips .chip.on');
  await expect(a.locator('#tlToNote')).toBeHidden();
});
