import { expect, type Page } from '@playwright/test';
import { open, ready, test } from './clinic.ts';

const at = (minutes: number) => new Date(Math.ceil(Date.now() / 300_000) * 300_000 + minutes * 60_000).toISOString();

/** A doctor who runs late. Made up here, because the other tests move the real day along. */
async function late(page: Page) {
  const move = (visitId: number, fullName: string) => ({
    visitId,
    version: 0,
    patient: { id: visitId, fullName },
    guardian: { fullName: 'ولي أمر', phone: '+201900000199' },
    startsAt: at(60 + visitId),
    newStartsAt: at(90 + visitId),
  });
  await page.route('**/api/day/plans', (route) =>
    route.fulfill({
      json: [
        {
          doctor: { id: 3, name: 'ليلى منصور', title: 'د.' },
          before: { waiting: 210.4 },
          after: { waiting: 95.6 },
          moves: [move(5, 'طفل يوافق'), move(20, 'طفل يرفض')],
        },
      ],
    }),
  );
}

test('P10-16 reception calls the families, and only those who agree get the new time', async ({ browser }) => {
  const page = await open(browser, 'RECEPTION');
  await late(page);
  let sent: { moves: { visitId: number; startsAt: string }[] } | undefined;
  await page.route('**/api/visits/move-all', (route) => {
    sent = route.request().postDataJSON();
    return route.fulfill({ status: 204 });
  });
  await ready(page, '/today');
  await expect(page.getByText('All families together wait 96 minutes instead of 210, after 2 calls.')).toBeVisible();
  await page.getByRole('button', { name: 'Call the families' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('link', { name: '+201900000199' })).toHaveCount(2);
  await dialog.getByRole('checkbox', { name: /طفل يرفض/ }).uncheck();
  await dialog.getByRole('button', { name: 'Save the new times (1)' }).click();
  await expect(dialog).toHaveCount(0);
  expect(sent!.moves.map(({ visitId }) => visitId)).toEqual([5]);
});

test('P10-16 staff see the expected turns of today', async ({ browser }) => {
  const page = await open(browser, 'DOCTOR');
  await ready(page, '/today');
  await expect(page.locator('td .when').first()).toHaveText(/^between .+ and .+$/);
  await expect(page.getByRole('heading', { name: 'When does each doctor finish?' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Call the families' })).toHaveCount(0);
});

test('P10-16 the best times are one press away, and an extra patient goes beside a taken one', async ({ browser }, {
  project,
}) => {
  const page = await open(browser, 'RECEPTION');
  await ready(page, '/today');
  await page.getByRole('button', { name: 'Book a visit' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Search by name, phone or file number').fill('ياسين');
  await dialog.getByRole('listitem').getByRole('button').first().click();
  // The doctor works on this weekday in every week. Both sizes share one clinic, so each books its own week.
  const day = await dialog.getByLabel('Date').inputValue();
  const later = new Date(Date.parse(day) + (project.name === 'phone' ? 14 : 7) * 86_400_000).toISOString().slice(0, 10);
  await dialog.getByLabel('Doctor').selectOption({ label: 'د. ليلى منصور' });
  await dialog.getByLabel('Date').fill(later);
  const best = dialog.locator('.best button');
  await expect(best).toHaveCount(3);
  await expect(best.nth(1)).toContainText(/waits \d+ min, others \+\d+ min/);
  await best.nth(1).click();
  const time = dialog.getByLabel('Time', { exact: true });
  const chosen = await time.locator('option:checked').innerText();
  await expect(best.nth(1)).toContainText(chosen);
  await expect(dialog.getByRole('checkbox')).toHaveCount(0);

  await dialog.getByRole('button', { name: 'Book a visit' }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole('button', { name: 'Book a visit' }).click();
  await dialog.getByLabel('Search by name, phone or file number').fill('مريم');
  await dialog.getByRole('listitem').getByRole('button').first().click();
  await dialog.getByLabel('Doctor').selectOption({ label: 'د. ليلى منصور' });
  await dialog.getByLabel('Date').fill(later);
  await dialog.getByRole('checkbox', { name: 'Add beside a time that is taken' }).check();
  await expect(time.locator('option').filter({ hasText: chosen })).toHaveCount(1);
  await time.selectOption({ label: (await time.locator('option').filter({ hasText: chosen }).innerText()).trim() });
  await dialog.getByRole('button', { name: 'Book a visit' }).click();
  await expect(dialog).toHaveCount(0);
  await page.locator('.filters').getByLabel('Date').fill(later);
  await expect(page.getByText(`${chosen} · extra`)).toBeVisible();
});

test('P10-16 the warnings name the patient, the illness and the vaccine', async ({ browser }) => {
  const doctor = await open(browser, 'DOCTOR');
  await ready(doctor, '/warnings');
  const drift = doctor.getByRole('table', { name: 'Children leaving their own growth curve' });
  await expect(drift.getByText('Falling').first()).toBeVisible();
  await expect(doctor.getByRole('table', { name: 'Illnesses on the rise this week' })).toContainText('نزلة معوية');
  await expect(doctor.getByRole('heading', { name: 'What the fridge will need' })).toHaveCount(0);

  const nurse = await open(browser, 'NURSE');
  await ready(nurse, '/warnings');
  await expect(nurse.getByRole('table', { name: 'What the fridge will need' }).getByRole('row')).not.toHaveCount(1);
  await expect(nurse.getByRole('heading', { name: 'Illnesses on the rise this week' })).toHaveCount(0);

  const desk = await open(browser, 'RECEPTION');
  await desk.goto('/warnings');
  await expect(desk).toHaveURL(/\/today$/);
});

test('P10-16 the catch-up plan says why each dose is on its day', async ({ browser }) => {
  const page = await open(browser, 'NURSE');
  await page.route('**/api/patients/*/vaccines/plan', (route) =>
    route.fulfill({
      json: {
        visits: [
          { on: '2027-01-10', doses: [{ vaccineId: 1, vaccine: 'MMR', doseNumber: 1, why: 'live', batch: 'B-7' }] },
          { on: '2027-03-10', doses: [{ vaccineId: 2, vaccine: 'DTP', doseNumber: 2, why: 'joined', batch: null }] },
        ],
        isProven: true,
        plainVisits: 3,
        extraWait: 6,
      },
    }),
  );
  await ready(page, '/patients/4/vaccines');
  const plan = page.locator('.card').filter({ has: page.getByRole('heading', { name: 'Catch-up plan' }) });
  await expect(plan).toContainText('Visits: 2 instead of 3');
  await expect(plan).toContainText('No better plan exists');
  await expect(plan).toContainText('four weeks after the last live vaccine · Batch B-7');
  await expect(plan).toContainText('together with others, to save a visit');
});

test('P10-16 the owner reads how far the predictions can be trusted', async ({ browser }) => {
  const page = await open(browser, 'OWNER');
  await ready(page, '/dashboard/predictions');
  await expect(page.locator('dt:text-is("Average error") + dd')).toHaveText(/minutes?$/);
  await expect(page.locator('dt:text-is("Error when counting booked lengths") + dd')).toHaveText(/minutes?$/);
  await expect(page.getByRole('heading', { name: 'Who may not come?' })).toBeVisible();
});

test('P10-16 a parent sees at home when to come', async ({ browser }) => {
  const page = await open(browser, 'PARENT', 'ar');
  await page.route('**/api/portal/today', (route) =>
    route.fulfill({
      json: [
        {
          visitId: 1,
          patient: 'ياسين أحمد محمود',
          doctor: 'د. ليلى منصور',
          queueNumber: null,
          status: 'SCHEDULED',
          startsAt: at(60),
          turn: { from: at(70), likely: at(80), to: at(95) },
        },
      ],
    }),
  );
  await ready(page, '/parent');
  await expect(page.getByRole('heading', { name: 'زيارات اليوم' })).toBeVisible();
  await expect(page.locator('.turns .when')).toHaveText(/^بين .+ و.+$/);
});
