import { expect, test } from '@playwright/test';
import { open, ready } from './clinic.ts';

const papers = {
  '/print/receipt/1': ['إيصال 1', 'ياسين أحمد محمود', '250'],
  '/print/prescription/1': ['روشتة 1', 'Sample paracetamol 120 mg / 5 ml', 'نزلة برد'],
  '/print/vaccines/4': ['بطاقة التطعيمات', 'آدم كريم حسن', 'MMR'],
};
for (const [path, texts] of Object.entries(papers)) {
  test(`P8-11 ${path} prints on one clean sheet`, async ({ browser }) => {
    const page = await open(browser, 'OWNER', 'ar');
    await ready(page, path);
    await page.emulateMedia({ media: 'print' });
    for (const text of texts) await expect(page.locator('.sheet')).toContainText(text);
    await expect(page.locator('.sheet button').first()).toBeHidden();
    await expect(page.locator('.demo-bar')).toBeHidden();
    // The paper itself still says it is a demo.
    await expect(page.locator('.sheet footer')).toContainText('ليست نصيحة طبية');
    const paper = (await page.pdf({ format: 'A4', preferCSSPageSize: true })).toString('latin1');
    expect(paper.match(/\/Type \/Page\b(?!s)/g)).toHaveLength(1);
  });
}

test('P8-11 the code on a prescription opens the page a pharmacist needs', async ({ browser }) => {
  const page = await open(browser, 'OWNER');
  const { link } = await (await page.request.get('/api/prescriptions/1/print')).json();
  const visitor = await open(browser, 'VISITOR');
  await ready(visitor, new URL(link).pathname);
  await expect(visitor.getByText('A true prescription, not dispensed yet')).toBeVisible();
  await expect(visitor.locator('body')).not.toContainText('ياسين');
});
