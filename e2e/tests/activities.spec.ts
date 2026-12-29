// Criterion 5 (R9 to R12): activities and stage changes in the timelines, newest first; a
// follow-up shows on the Dashboard until it is marked done.
import { type APIRequestContext, type Page } from '@playwright/test';
import { JANE, SAM, expect, test } from '../fixtures';

async function logActivity(page: Page, type: 'Note' | 'Call' | 'Email', description: string, followUp?: string) {
  await page.getByRole('button', { name: 'Log activity' }).click();
  const form = page.getByRole('dialog', { name: 'Log activity' });
  await form.getByLabel(type, { exact: true }).check();
  await form.getByLabel('Description').fill(description);
  if (followUp) await form.getByLabel('Follow-up date').fill(followUp);
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(form).toBeHidden();
}

function timeline(page: Page) {
  return page.getByRole('list', { name: 'Timeline, newest first' });
}

function inDays(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** A contact with a deal in New, both from the sample data. */
async function contactWithDeal(request: APIRequestContext) {
  const deals = await (await request.get('/api/deals?stage=new')).json();
  const deal = deals.find((item: { contact_id: number | null }) => item.contact_id !== null);
  return { deal, contactId: deal.contact_id as number };
}

test('log a note, call and email on a contact; the timeline shows them newest first', async ({ page, request }) => {
  const { contactId } = await contactWithDeal(request);
  await page.goto(`/contacts/${contactId}`);
  await logActivity(page, 'Note', 'First, a note');
  await logActivity(page, 'Call', 'Second, a call');
  await logActivity(page, 'Email', 'Third, an email');
  const entries = timeline(page).locator('li');
  await expect(entries.nth(0)).toContainText('Email sent');
  await expect(entries.nth(0)).toContainText('Third, an email');
  await expect(entries.nth(1)).toContainText('Call logged');
  await expect(entries.nth(2)).toContainText('Note added');
});

test('log activities on a deal, then a stage change shows at the top of its timeline and its contact’s', async ({ page, request }) => {
  const { deal, contactId } = await contactWithDeal(request);
  await page.goto(`/deals/${deal.id}`);
  await logActivity(page, 'Call', 'Called about the quote');
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  const form = page.getByRole('dialog', { name: `Edit ${deal.name}` });
  await form.getByLabel('Stage').selectOption('qualified');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(form).toBeHidden();
  const entries = timeline(page).locator('li');
  await expect(entries.nth(0)).toContainText('Moved from New to Qualified');
  await expect(entries.nth(1)).toContainText('Called about the quote');
  // Stage change entries cannot be edited.
  await expect(entries.nth(0).getByRole('button')).toHaveCount(0);

  await page.goto(`/contacts/${contactId}`);
  const first = timeline(page).locator('li').first();
  await expect(first).toContainText('Moved from New to Qualified');
  await expect(first.getByRole('link', { name: deal.name })).toBeVisible();
  // The call was logged on the deal, so it is not on the contact's timeline (decision 3).
  await expect(timeline(page)).not.toContainText('Called about the quote');
});

test('edit and delete an activity', async ({ page, request }) => {
  const { contactId } = await contactWithDeal(request);
  await page.goto(`/contacts/${contactId}`);
  await logActivity(page, 'Note', 'Typo in this note');
  await page.getByRole('button', { name: 'Edit activity: Typo in this note' }).click();
  const form = page.getByRole('dialog', { name: 'Edit activity' });
  await form.getByLabel('Description').fill('Fixed note');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(timeline(page).locator('li').first()).toContainText('Fixed note');
  await page.getByRole('button', { name: 'Delete activity: Fixed note' }).click();
  const confirm = page.getByRole('dialog', { name: 'Delete this activity?' });
  await expect(confirm).toContainText('Only the activity is deleted.');
  await confirm.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(timeline(page)).not.toContainText('Fixed note');
});

test('an activity shows who added it, and who last changed it once someone has', async ({ page, request, samPage }) => {
  const { contactId } = await contactWithDeal(request);
  await page.goto(`/contacts/${contactId}`);
  await logActivity(page, 'Note', 'Written by Jane');
  const added = timeline(page).locator('li', { hasText: 'Written by Jane' });
  await expect(added).toContainText(`Added by ${JANE.name}`);
  await expect(added).not.toContainText('Last changed by');

  await samPage.goto(`/contacts/${contactId}`);
  await samPage.getByRole('button', { name: 'Edit activity: Written by Jane' }).click();
  const form = samPage.getByRole('dialog', { name: 'Edit activity' });
  await form.getByLabel('Description').fill('Corrected by Sam');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(form).toBeHidden();

  // Both people see it.
  await page.reload();
  for (const reader of [samPage, page]) {
    const changed = timeline(reader).locator('li', { hasText: 'Corrected by Sam' });
    await expect(changed).toContainText(`Added by ${JANE.name}`);
    await expect(changed).toContainText(`Last changed by ${SAM.name}`);
  }
});

test('a follow-up shows on the Dashboard until it is marked done', async ({ page, request }) => {
  const { contactId } = await contactWithDeal(request);
  await page.goto(`/contacts/${contactId}`);
  await logActivity(page, 'Call', 'Ring back about the pilot', inDays(2));
  await expect(timeline(page).locator('li').first()).toContainText('Follow up by');

  await page.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name: 'Dashboard' }).click();
  const followUps = page.getByRole('region', { name: 'Follow-ups' });
  const item = followUps.locator('li', { hasText: 'Ring back about the pilot' });
  await expect(item).toContainText('Due in 2 days');
  await item.getByRole('checkbox', { name: 'Mark done: Ring back about the pilot' }).check();
  await expect(followUps).not.toContainText('Ring back about the pilot');
  await page.reload();
  await expect(page.getByRole('region', { name: 'Follow-ups' })).not.toContainText('Ring back about the pilot');

  // The activity stays in the timeline, marked done.
  await page.goto(`/contacts/${contactId}`);
  const entry = timeline(page).locator('li', { hasText: 'Ring back about the pilot' });
  await expect(entry.getByRole('checkbox', { name: 'Done' })).toBeChecked();
});

test('a follow-up more than seven days ahead is not on the Dashboard', async ({ page, request }) => {
  const { contactId } = await contactWithDeal(request);
  await page.goto(`/contacts/${contactId}`);
  await logActivity(page, 'Note', 'Far-off follow-up', inDays(8));
  await page.goto('/dashboard');
  await expect(page.getByRole('region', { name: 'Follow-ups' })).not.toContainText('Far-off follow-up');
});
