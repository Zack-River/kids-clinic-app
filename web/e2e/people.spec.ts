import { expect, test } from '@playwright/test';
import { open, ready } from './clinic.ts';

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
    'Medicines',
    'Money',
    'Messages',
    'Staff',
    'Settings',
    'Log',
  ],
  Manager: [
    'Dashboard',
    'Today’s visits',
    'Children',
    'Vaccines',
    'Medicines',
    'Money',
    'Messages',
    'Staff',
    'Settings',
    'Log',
  ],
  Doctor: ['Today’s visits', 'Children', 'Vaccines', 'Medicines'],
  Nurse: ['Today’s visits', 'Children', 'Vaccines'],
  Reception: ['Today’s visits', 'Children', 'Vaccines', 'Money', 'Messages'],
};
for (const [role, menu] of Object.entries(menus)) {
  test(`P8-02 one click enters as ${role}, who sees only their own pages`, async ({ browser }) => {
    const page = await open(browser, 'VISITOR');
    await ready(page, '/sign-in');
    await page.getByRole('button', { name: role, exact: true }).click();
    await expect(page.locator('#menu a')).toHaveText(menu);
    // A page of someone else sends them home.
    if (!menu.includes('Staff')) {
      await page.goto('/staff');
      await expect(page).not.toHaveURL(/staff/);
      await expect(page.locator('h1')).toBeVisible();
    }
  });
}

test('P8-02 one click enters as a parent, who sees only their own children', async ({ browser }) => {
  const page = await open(browser, 'VISITOR');
  await ready(page, '/sign-in');
  await page.getByRole('button', { name: 'Parent', exact: true }).click();
  await expect(page.locator('.children a')).toHaveCount(2);
  await page.goto('/today');
  await expect(page).toHaveURL(/\/parent$/);
  await page.goto('/parent/children/3');
  await expect(page.getByRole('alert')).toHaveText(/Not found/);
});

test('P8-06 a wrong field is marked beside the field, and the cursor goes there', async ({ browser }) => {
  const page = await open(browser, 'RECEPTION');
  await ready(page, '/children');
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
  await page.getByRole('button', { name: 'Nurse', exact: true }).click();
  await expect(page.locator('h1')).toHaveText('Children');
});

test('P8-12 the tour runs to its end, can be skipped, and does not come back', async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.request.post('/api/auth/demo', { data: { role: 'NURSE' } });
  await page.goto('/today');
  const tour = page.getByRole('region', { name: 'جولة سريعة' });
  await expect(tour).toContainText('خطوة 1 من 3');
  await tour.getByRole('button', { name: 'تخطي الجولة' }).click();
  await expect(tour).toHaveCount(0);
  await page.reload();
  await expect(page.locator('h1')).toBeVisible();
  await expect(tour).toHaveCount(0);

  await page.getByRole('button', { name: 'الجولة' }).click();
  await tour.getByRole('button', { name: 'التالي' }).click();
  await tour.getByRole('button', { name: 'التالي' }).click();
  await expect(tour).toContainText('خطوة 3 من 3');
  await tour.getByRole('button', { name: 'ابدأ' }).click();
  await expect(tour).toHaveCount(0);
});

test('P9-03 the owner sees a warning when the backups stop', async ({ browser }) => {
  const page = await open(browser, 'OWNER');
  await page.route('**/api/reports/system', (route) =>
    route.fulfill({ json: { backup: { state: 'late', last: '2026-01-05T02:00:00.000Z' } } }),
  );
  await ready(page, '/dashboard');
  await expect(page.getByRole('alert')).toHaveText('There is no recent backup. The last one: 5 Jan 2026');
});
