// Criterion 11 (R27): two people add and change an organization, a contact and a deal. Each detail
// page shows who added it and who last changed it.
import { type Page } from '@playwright/test';
import { JANE, SAM, expect, test } from '../fixtures';

const RECORDS = [
  { kind: 'organization', list: '/organizations', extra: null },
  { kind: 'contact', list: '/contacts', extra: null },
  { kind: 'deal', list: '/deals', extra: { label: 'Value, USD', value: '9000' } },
];

/** Today as the page writes it, such as "2 Dec 2026". */
function today() {
  const parts = new Date().toDateString().split(' '); // Wed Dec 02 2026
  return `${Number(parts[2])} ${parts[1]} ${parts[3]}`;
}

async function rename(page: Page, from: string, to: string) {
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  const form = page.getByRole('dialog', { name: `Edit ${from}` });
  await form.getByLabel('Name').fill(to);
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(form).toBeHidden();
}

for (const { kind, list, extra } of RECORDS) {
  test(`${kind}: shows who added it and who last changed it`, async ({ page, samPage }) => {
    // Jane adds it.
    await page.goto(list);
    await page.getByRole('button', { name: `Add ${kind}` }).click();
    const form = page.getByRole('dialog', { name: `Add ${kind}` });
    await form.getByLabel('Name').fill('Added By Jane');
    if (extra) await form.getByLabel(extra.label).fill(extra.value);
    await form.getByRole('button', { name: 'Save' }).click();
    await expect(form).toBeHidden();
    await page.getByRole('link', { name: 'Added By Jane', exact: true }).click();
    const details = page.getByRole('region', { name: 'Details' });
    await expect(details).toContainText(`Added by ${JANE.name} on ${today()}`);
    await expect(details).not.toContainText('Last changed by');

    // Sam changes it, and both of them see that.
    await samPage.goto(new URL(page.url()).pathname);
    await rename(samPage, 'Added By Jane', 'Changed By Sam');
    await page.reload();
    for (const reader of [samPage, page]) {
      await expect(reader.getByRole('heading', { level: 1 })).toHaveText('Changed By Sam');
      const shown = reader.getByRole('region', { name: 'Details' });
      await expect(shown).toContainText(`Added by ${JANE.name} on ${today()}`);
      await expect(shown).toContainText(`Last changed by ${SAM.name} on ${today()}`);
    }

    // Jane changes it last. It is still the record that Jane added.
    await rename(page, 'Changed By Sam', 'Changed By Jane');
    await expect(details).toContainText(`Added by ${JANE.name} on`);
    await expect(details).toContainText(`Last changed by ${JANE.name} on`);
    await expect(details).not.toContainText(SAM.name);

    // Sample records name nobody real.
    await page.goto(`${list}/1`);
    await expect(details).toContainText('Added by Sample data on');
  });
}
