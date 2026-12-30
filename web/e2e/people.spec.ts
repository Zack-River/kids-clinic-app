import { expect, type Page } from '@playwright/test';
import { open, password, ready, stateOf, test } from './clinic.ts';

async function signIn(page: Page, username: string): Promise<void> {
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

test('P8-01 one switch changes the words and the direction, and is remembered', async ({ browser }) => {
  const page = await open(browser, 'OWNER', 'ar');
  await ready(page, '/dashboard');
  const html = page.locator('html');
  await expect(html).toHaveAttribute('dir', 'rtl');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('لوحة المتابعة');
  await page.getByRole('button', { name: 'English' }).click();
  await expect(html).toHaveAttribute('dir', 'ltr');
  await expect(html).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Dashboard');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Dashboard');
});

const menus = {
  Owner: [
    'Dashboard',
    'Today’s visits',
    'Children',
    'Vaccines',
    'Early warnings',
    'Medicines',
    'Money',
    'Messages',
    'Staff',
    'Set up',
    'Settings',
    'Log',
  ],
  Manager: [
    'Dashboard',
    'Today’s visits',
    'Children',
    'Vaccines',
    'Early warnings',
    'Medicines',
    'Money',
    'Messages',
    'Staff',
    'Set up',
    'Settings',
    'Log',
  ],
  Doctor: ['Today’s visits', 'Children', 'Vaccines', 'Early warnings', 'Medicines'],
  Nurse: ['Today’s visits', 'Children', 'Vaccines', 'Early warnings'],
  Reception: ['Today’s visits', 'Children', 'Vaccines', 'Money', 'Messages'],
};
for (const [role, menu] of Object.entries(menus)) {
  test(`P8-02 ${role} signs in with a password and sees only their own pages`, async ({ browser }) => {
    const page = await open(browser, 'VISITOR');
    await ready(page, '/sign-in');
    await signIn(page, role.toLowerCase());
    await expect(page.locator('#menu a')).toHaveText(menu);
    // A page of someone else sends them home.
    if (!menu.includes('Staff')) {
      await page.goto('/staff');
      await expect(page).not.toHaveURL(/staff/);
      await expect(page.locator('h1')).toBeVisible();
    }
  });
}

test('P8-02 a parent signs in with a code from reception and sees only their own patients', async ({ browser }) => {
  const desk = await open(browser, 'RECEPTION');
  const { id, phone } = (await (await desk.request.get('/api/patients/1')).json()).guardians[0];
  const { code } = await (await desk.request.post(`/api/guardians/${id}/portal-code`)).json();

  const page = await open(browser, 'VISITOR');
  await ready(page, '/parent/sign-in');
  // Asking for another code would end the one from reception.
  await page.getByRole('button', { name: 'I have a code' }).click();
  await page.getByLabel('Phone').fill(phone);
  await page.getByLabel('The 6-digit code').fill(code);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.locator('.patients a')).toHaveCount(2);
  await page.goto('/today');
  await expect(page).toHaveURL(/\/parent$/);
  await page.goto('/parent/patients/3');
  await expect(page.getByRole('alert')).toHaveText(/Not found/);
});

test('P8-06 a wrong field is marked beside the field, and the cursor goes there', async ({ browser }) => {
  const page = await open(browser, 'RECEPTION');
  await ready(page, '/patients');
  await page.getByRole('button', { name: 'Register a child' }).click();
  const form = page.getByRole('dialog');
  await form.getByLabel('Full name of the child').fill('طفل تجربة');
  await form.getByLabel('Phone', { exact: true }).fill('12');
  await form.getByRole('button', { name: 'Save' }).click();
  const birth = form.getByLabel('Birth date');
  await expect(birth).toHaveAttribute('aria-invalid', 'true');
  await expect(birth).toBeFocused();
  await expect(birth).toHaveAccessibleDescription('This is needed');
  await expect(form.getByLabel('Guardian’s name')).toHaveAccessibleDescription('This is needed');
  await expect(form.getByLabel('Full name of the child')).not.toHaveAttribute('aria-invalid');
});

test('P8-06 a wrong sign-in says so and keeps the name', async ({ browser }) => {
  const page = await open(browser, 'VISITOR');
  await ready(page, '/sign-in');
  await page.getByLabel('Username').fill('nobody');
  await page.getByLabel('Password').fill('not the password');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('The username or password is wrong.');
  await expect(page.getByLabel('Username')).toHaveValue('nobody');
});

test('P8-07 an ended session goes to sign-in, then back to the same page', async ({ browser }) => {
  const page = await open(browser, 'NURSE');
  await ready(page, '/vaccines');
  await page.context().clearCookies();
  await page.getByRole('link', { name: 'Children', exact: true }).click();
  await expect(page).toHaveURL(/sign-in/);
  await expect(page.getByText('Your session has ended')).toBeVisible();
  await signIn(page, 'nurse');
  await expect(page.locator('h1')).toHaveText('Children');
});

test('P8-12 the tour runs to its end, can be skipped, and does not come back', async ({ browser }) => {
  const context = await browser.newContext({ storageState: stateOf('NURSE') });
  const page = await context.newPage();
  await page.goto('/today');
  const tour = page.getByRole('region', { name: 'جولة سريعة' });
  await expect(tour).toContainText('خطوة 1 من 4');
  await tour.getByRole('button', { name: 'تخطي الجولة' }).click();
  await expect(tour).toHaveCount(0);
  await page.reload();
  await expect(page.locator('h1')).toBeVisible();
  await expect(tour).toHaveCount(0);

  await page.getByRole('button', { name: 'الجولة' }).click();
  await tour.getByRole('button', { name: 'التالي' }).click();
  await tour.getByRole('button', { name: 'التالي' }).click();
  await tour.getByRole('button', { name: 'التالي' }).click();
  await expect(tour).toContainText('خطوة 4 من 4');
  await tour.getByRole('button', { name: 'ابدأ' }).click();
  await expect(tour).toHaveCount(0);
});

test('P8-16 the tour folds away when a page is opened, and goes on from the same step', async ({ browser }) => {
  const context = await browser.newContext({ storageState: stateOf('NURSE') });
  const page = await context.newPage();
  await page.goto('/today');
  const tour = page.getByRole('region', { name: 'جولة سريعة' });
  await tour.getByRole('button', { name: 'التالي' }).click();
  await expect(tour).toContainText('خطوة 2 من 4');
  await page.getByRole('link', { name: 'التطعيمات', exact: true }).click();
  await expect(tour).not.toContainText('خطوة');
  await expect(page.locator('a.spot')).toHaveCount(0);
  expect((await tour.boundingBox())!.height).toBeLessThan(80);
  await tour.getByRole('button', { name: 'أكمل الجولة' }).click();
  await expect(tour).toContainText('خطوة 2 من 4');
  await page.getByRole('link', { name: 'الأطفال', exact: true }).click();
  await page.reload();
  await expect(page.locator('h1')).toBeVisible();
  await expect(tour).toHaveCount(0);
  await context.close();
});

test('P9-03 the owner sees a warning when the backups stop', async ({ browser }) => {
  const page = await open(browser, 'OWNER');
  await page.route('**/api/reports/system', (route) =>
    route.fulfill({ json: { backup: { state: 'late', last: '2026-01-05T02:00:00.000Z' } } }),
  );
  await ready(page, '/dashboard');
  await expect(page.getByRole('alert')).toHaveText('There is no recent backup. The last one: 5 Jan 2026');
});

test('P8-03 reception opens a waiting reminder in WhatsApp, with the words ready', async ({ browser }) => {
  const page = await open(browser, 'RECEPTION');
  await ready(page, '/messages');
  await page.getByLabel('State').selectOption('WAITING');
  const link = page.getByRole('link', { name: 'Open in WhatsApp' }).first();
  await expect(link).toHaveAttribute('href', /^https:\/\/wa\.me\/\d{8,15}\?text=.{20,}$/);
});
