// Criteria 4 and 8 (R15): move a card between columns and places with the keyboard alone.
// Space picks up, the arrow keys move, Space drops, Escape cancels. Each step is announced.
import { columnNames, expect, liveText, tabTo, test } from '../fixtures';

test('move a card to another column and place by keyboard', async ({ page, request }) => {
  await page.goto('/pipeline');
  const name = (await columnNames(page, 'New'))[0];
  const qualified = await columnNames(page, 'Qualified');
  await tabTo(page, page.getByRole('button', { name: `Move ${name}`, exact: true }));

  await page.keyboard.press('Space');
  await expect.poll(() => liveText(page)).toContain(`Picked up ${name}. It is in New, place 1 of`);
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => liveText(page)).toContain(`${name} is now in Qualified, place 1 of ${qualified.length + 1}.`);
  await page.keyboard.press('ArrowDown');
  await expect.poll(() => liveText(page)).toContain(`${name} is now in Qualified, place 2 of ${qualified.length + 1}.`);
  await page.keyboard.press('Space');
  await expect.poll(() => liveText(page)).toContain(`${name} was dropped in Qualified, place 2 of ${qualified.length + 1}.`);

  await expect.poll(() => columnNames(page, 'Qualified')).toEqual([qualified[0], name, ...qualified.slice(1)]);
  // Focus comes back to the card, so the next move can start straight away.
  await expect(page.getByRole('button', { name: `Move ${name}`, exact: true })).toBeFocused();

  await page.reload();
  await expect.poll(() => columnNames(page, 'Qualified')).toEqual([qualified[0], name, ...qualified.slice(1)]);
  const deals = await (await request.get('/api/deals?q=' + encodeURIComponent(name))).json();
  const saved = deals.find((deal: { name: string }) => deal.name === name);
  expect(saved.stage).toBe('qualified');
  expect(saved.probability).toBe(25);
});

test('move a card up and down its column by keyboard', async ({ page }) => {
  await page.goto('/pipeline');
  const start = await columnNames(page, 'Proposal');
  await tabTo(page, page.getByRole('button', { name: `Move ${start[0]}`, exact: true }));
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowUp');
  await expect.poll(() => liveText(page)).toContain(`${start[0]} is now in Proposal, place 2 of ${start.length}.`);
  await page.keyboard.press('Space');
  await expect.poll(() => columnNames(page, 'Proposal')).toEqual([start[1], start[0], ...start.slice(2)]);
  await page.reload();
  await expect.poll(() => columnNames(page, 'Proposal')).toEqual([start[1], start[0], ...start.slice(2)]);
});

test('Escape cancels a keyboard move', async ({ page }) => {
  await page.goto('/pipeline');
  const before = await columnNames(page, 'Negotiation');
  const name = before[1];
  await tabTo(page, page.getByRole('button', { name: `Move ${name}`, exact: true }));
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowLeft');
  await expect.poll(() => columnNames(page, 'Proposal')).toContain(name);
  await page.keyboard.press('Escape');
  await expect.poll(() => liveText(page)).toContain(`Moving was cancelled. ${name} is back in Negotiation, place 2 of ${before.length}.`);
  await expect.poll(() => columnNames(page, 'Negotiation')).toEqual(before);
  await page.reload();
  await expect.poll(() => columnNames(page, 'Negotiation')).toEqual(before);
});
