import { expect, type Page, test } from '@playwright/test';
import { open, ready } from './clinic.ts';

/** One visit, from the parent's request to the owner's numbers. Each person has their own browser. */
test.describe.configure({ mode: 'serial' });
test.describe('the story of a visit', () => {
  const patient = 'ياسين أحمد محمود';
  let parent: Page, desk: Page, nurse: Page, doctor: Page, owner: Page, wall: Page;
  let visit = '';
  const finished = async () => Number(await owner.locator('dt:text-is("Finished") + dd').innerText());
  let before = 0;

  test.beforeAll(async ({ browser }) => {
    [parent, desk, nurse, doctor, owner, wall] = await Promise.all([
      open(browser, 'PARENT'),
      open(browser, 'RECEPTION'),
      open(browser, 'NURSE'),
      open(browser, 'DOCTOR'),
      open(browser, 'OWNER'),
      open(browser, 'VISITOR'),
    ]);
    await Promise.all([ready(wall, '/queue'), ready(desk, '/today'), ready(owner, '/dashboard')]);
    before = await finished();
  });

  test('P8-03 a parent asks for a visit and reception confirms it', async () => {
    await ready(parent, '/parent');
    await parent.getByRole('link', { name: patient }).click();
    await parent.getByRole('button', { name: 'Ask for a visit' }).click();
    const form = parent.getByRole('dialog');
    await form.getByLabel('Doctor').selectOption({ label: 'د. ليلى منصور' });
    await expect(form.getByLabel('Time').locator('option')).not.toHaveCount(0);
    await form.getByLabel('What is the matter?').fill('سخونية منذ أمس');
    await form.getByRole('button', { name: 'Ask for a visit' }).click();
    await expect(form).toHaveCount(0);
    await expect(parent.getByRole('row').filter({ hasText: 'Requested' })).toHaveCount(1);

    await desk.reload();
    const request = desk.getByRole('row').filter({ hasText: 'سخونية منذ أمس' });
    await request.getByRole('button', { name: 'Confirm' }).click();
    await expect(request).toHaveCount(0);
  });

  test('P8-04 the waiting-room screen shows an arrival without a refresh', async () => {
    const line = desk.getByRole('row').filter({ hasText: patient });
    visit = (await line.getByRole('link').getAttribute('href'))!;
    await line.getByRole('button', { name: 'Arrived' }).click();
    const turn = await line.locator('.turn').innerText();
    await expect(wall.locator('.waiting b').filter({ hasText: new RegExp(`^${turn}$`) })).toHaveCount(1);
    await expect(wall.locator('body')).not.toContainText(patient);

    await ready(doctor, '/today');
    // The doctor finishes with the patient who is inside, then calls the next one.
    await doctor
      .getByRole('row')
      .filter({ hasText: 'With the doctor' })
      .getByRole('button', { name: 'Finish' })
      .click();
    await doctor.getByRole('row').filter({ hasText: patient }).getByRole('button', { name: 'Call in' }).click();
    await expect(wall.locator('.now b')).toHaveText(turn);
  });

  test('P16-21 the doctor asks what the symptoms may be, takes one answer, and a sign of danger stops the list', async () => {
    await ready(doctor, visit);
    const symptoms = doctor.getByLabel('Symptoms');
    const answer = doctor.getByRole('group', { name: 'What it may be' });
    await symptoms.fill('إسهال وترجيع ومغص، لا يوجد سخونية');
    await answer.getByRole('button', { name: 'What could it be?' }).click();
    await expect(answer.getByText(/^Symptoms understood: .*Not present: Fever/)).toBeVisible();
    await expect(answer.getByText(/Only a suggestion, the doctor decides/)).toBeVisible();
    await expect(answer.getByRole('listitem').first()).toContainText('%');
    // Nothing is written until the doctor chooses.
    await expect(doctor.getByLabel('Main diagnosis')).toHaveValue('');
    await answer.getByRole('button', { name: /^Use / }).first().click();
    await expect(doctor.getByLabel('Main diagnosis')).toHaveValue('Stomach bug');

    await symptoms.fill('سخونية مع تشنجات');
    await answer.getByRole('button', { name: 'What could it be?' }).click();
    await expect(answer.getByText(/A sign of danger, see the patient at once/)).toBeVisible();
    await expect(answer.getByRole('listitem')).toHaveCount(0);
  });

  test('P8-03 the nurse measures and the doctor writes the note', async () => {
    await ready(nurse, visit);
    await nurse.getByLabel('Weight (kg)').fill('22');
    await nurse.getByLabel('Temperature (°C)').fill('38.4');
    await nurse.getByRole('button', { name: 'Save' }).click();
    await expect(nurse.getByText('منى سعيد', { exact: true }).first()).toBeVisible();
    await expect(nurse.getByText('Doctor’s note')).toHaveCount(0);

    await ready(doctor, visit);
    await expect(doctor.getByText('Allergies:')).toBeVisible();
    await doctor.getByLabel('Symptoms').fill('سخونية منذ أمس');
    await doctor.getByLabel('Main diagnosis').fill('نزلة برد');
    await doctor
      .getByRole('heading', { name: 'Doctor’s note' })
      .locator('../..')
      .getByRole('button', { name: 'Save' })
      .click();
    await expect(doctor.getByRole('button', { name: 'New prescription' })).toBeVisible();
  });

  test('P8-05 a dose above the limit warns at once and is saved only with a reason', async () => {
    await doctor.getByRole('button', { name: 'New prescription' }).click();
    const line = doctor.getByRole('group', { name: 'Medicine 1' });
    await line.getByLabel('Medicine', { exact: true }).selectOption({ label: 'Sample paracetamol 120 mg / 5 ml' });
    await line.getByLabel('Amount each time').fill('30');
    await line.getByLabel('Times a day').fill('4');
    await line.getByLabel('Days').fill('3');
    await expect(line.getByText('Dose above the limit:')).toBeVisible();
    await doctor.getByLabel('I have read the child’s allergies').check();
    await doctor.getByRole('button', { name: 'Save the prescription' }).click();
    const reason = line.getByLabel('Why do you prescribe it despite the warning?');
    await expect(reason).toHaveAttribute('aria-invalid', 'true');

    // A safe dose needs no reason.
    await line.getByLabel('Amount each time').fill('10');
    await expect(line.getByText('Dose above the limit:')).toHaveCount(0);
    await line.getByLabel('Amount each time').fill('30');
    await reason.fill('تجربة التحذير');
    await doctor.getByRole('button', { name: 'Save the prescription' }).click();
    await expect(doctor.getByText('Despite the warning: تجربة التحذير')).toBeVisible();
  });

  test('P8-05 an older answer that arrives last does not hide the warning', async () => {
    await doctor.getByRole('button', { name: 'New prescription' }).click();
    const line = doctor.getByRole('group', { name: 'Medicine 1' });
    await line.getByLabel('Medicine', { exact: true }).selectOption({ label: 'Sample paracetamol 120 mg / 5 ml' });
    await line.getByLabel('Times a day').fill('4');
    await line.getByLabel('Days').fill('3');

    const check = '**/prescriptions/check';
    const isSafe = (body: string | null) => body?.includes('"amountPerDose":10,') ?? false;
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await doctor.route(check, async (route) => {
      const response = await route.fetch();
      if (isSafe(route.request().postData())) await held;
      await route.fulfill({ response });
    });
    const safe = doctor.waitForRequest((request) => request.url().endsWith('/check') && isSafe(request.postData()));
    await line.getByLabel('Amount each time').fill('10');
    await safe;
    await line.getByLabel('Amount each time').fill('30');
    await expect(line.getByText('Dose above the limit:')).toBeVisible();
    const old = doctor.waitForResponse((response) => isSafe(response.request().postData()));
    release();
    await (await old).finished();
    await doctor.waitForTimeout(300);
    await expect(line.getByText('Dose above the limit:')).toBeVisible();
    await doctor.unroute(check);
    await doctor.getByRole('button', { name: 'Close' }).click();
  });

  test('P8-05 an allergy stops the prescription completely', async () => {
    await doctor.getByRole('button', { name: 'New prescription' }).click();
    const line = doctor.getByRole('group', { name: 'Medicine 1' });
    await line.getByLabel('Medicine', { exact: true }).selectOption({ label: 'Sample amoxicillin 125 mg / 5 ml' });
    await line.getByLabel('Amount each time').fill('8');
    await line.getByLabel('Times a day').fill('3');
    await line.getByLabel('Days').fill('5');
    await line.getByLabel('Reason for the antibiotic').fill('تجربة');
    await expect(line.getByText('Recorded allergy:')).toBeVisible();
    await doctor.getByLabel('I have read the child’s allergies').check();
    await doctor.getByRole('button', { name: 'Save the prescription' }).click();
    await expect(doctor.getByText('This cannot be prescribed')).toBeVisible();
    await doctor.getByRole('button', { name: 'Close' }).click();
  });

  test('P16-23 two medicines that never go together are stopped, and the doctor adds a pair', async () => {
    await doctor.getByRole('button', { name: 'New prescription' }).click();
    await doctor.getByRole('button', { name: 'Add a medicine' }).click();
    for (const [index, label] of ['Sample simvastatin 20 mg', 'Sample clarithromycin 125 mg / 5 ml'].entries()) {
      const line = doctor.getByRole('group', { name: `Medicine ${index + 1}` });
      await line.getByLabel('Medicine', { exact: true }).selectOption({ label });
      await line.getByLabel('Amount each time').fill('1');
      await line.getByLabel('Times a day').fill('1');
      await line.getByLabel('Days').fill('3');
    }
    const second = doctor.getByRole('group', { name: 'Medicine 2' });
    await expect(second.getByText('Never together:')).toBeVisible();
    await expect(second.getByText('A risk of muscle damage')).toBeVisible();
    await second.getByLabel('Reason for the antibiotic').fill('تجربة');
    await doctor.getByLabel('I have read the child’s allergies').check();
    await doctor.getByRole('button', { name: 'Save the prescription' }).click();
    await expect(doctor.getByText('these two medicines are never given together')).toBeVisible();
    await doctor.getByRole('button', { name: 'Close' }).click();

    const page = await doctor.context().newPage();
    await ready(page, '/medicines/pairs');
    await page.getByRole('button', { name: 'New warning' }).click();
    const form = page.getByRole('dialog');
    await form.getByLabel('First medicine').selectOption({ label: 'paracetamol' });
    await form.getByLabel('Second medicine').selectOption({ label: 'warfarin' });
    await form.getByLabel('Risk in Arabic').fill('تجربة');
    await form.getByLabel('Risk in English').fill('Only a try');
    await form.getByLabel('Source').fill('Test');
    await form.getByRole('button', { name: 'Save' }).click();
    const row = page.getByRole('row').filter({ hasText: 'Only a try' });
    await row.getByRole('button', { name: 'Approve' }).click();
    await expect(row.getByRole('button', { name: 'Approve' })).toHaveCount(0);
    await page.close();
  });

  test('P8-03 the note is signed, the fee is paid and the owner sees it', async () => {
    await doctor.getByRole('button', { name: 'Sign the note' }).click();
    await doctor.getByRole('dialog').getByRole('button', { name: 'Sign the note' }).click();
    await expect(doctor.getByText('Signed', { exact: true })).toBeVisible();
    await doctor.getByRole('button', { name: 'Finish' }).click();
    await expect(doctor.locator('.page-head').getByText('Finished')).toBeVisible();

    await ready(desk, visit);
    await expect(desk.getByText('Doctor’s note')).toHaveCount(0);
    await desk.getByRole('button', { name: 'Record the payment' }).click();
    await expect(desk.getByText('Paid in full')).toBeVisible();
    await desk.getByRole('link', { name: 'Receipt' }).click();
    await expect(desk.locator('h1')).toHaveText(/^Receipt \d+$/);
    await expect(desk.locator('.sheet')).toContainText(patient);

    await ready(owner, '/dashboard');
    // The patient who was inside before, and this one.
    expect(await finished()).toBe(before + 2);
  });
});
