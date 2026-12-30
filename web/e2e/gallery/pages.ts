import type { APIRequestContext, Page } from '@playwright/test';
import type { Who } from '../clinic.ts';

export interface Picture {
  file: string;
  who: Who;
  path: string | ((read: (path: string) => Promise<any>) => Promise<string>);
  text: string;
  /** Made-up answers for what needs someone at the door, or the work that fills a page. */
  before?: (page: Page, as: (who: Who) => Promise<APIRequestContext>) => Promise<unknown>;
  /** What to press before the picture. */
  then?: (page: Page) => Promise<unknown>;
  phone?: boolean;
  arabic?: boolean;
}
export type Section = [title: string, pictures: Picture[]];

export const reader = (request: APIRequestContext) => async (path: string) => (await request.get(`/api${path}`)).json();

const ticket = {
  key: '1.AAAAAAAAAAAAAAAAAAAAAA',
  number: 12,
  doctor: 'د. ليلى منصور',
  status: 'CHECKED_IN',
  before: 3,
  turn: { from: '2026-03-02T15:00:00.000Z', likely: '2026-03-02T15:10:00.000Z', to: '2026-03-02T15:25:00.000Z' },
  backBy: '2026-03-02T14:45:00.000Z',
};
const found = {
  patients: [
    { pass: 'one', name: 'ليان', visit: null },
    {
      pass: 'two',
      name: 'ياسين',
      visit: { startsAt: ticket.turn.from, doctor: ticket.doctor, isHere: false, opensAt: '2026-03-02T14:00:00.000Z' },
    },
  ],
  doctors: [
    { id: 3, name: 'د. ليلى منصور', wait: 20, isFull: false },
    { id: 1, name: 'د. سلمى الشريف', wait: 90, isFull: true },
  ],
};
const atTheDoor = (page: Page) => page.route('**/api/gate/find', (route) => route.fulfill({ json: found }));
const sayWho = async (page: Page) => {
  await page.getByRole('button', { name: 'Check in or take a turn' }).click();
  await page.getByLabel('The phone number the clinic has').fill('01001234567');
  await page.getByLabel('Day of birth').selectOption('17');
  await page.getByLabel('Month of birth').selectOption('5');
  await page.getByLabel('Year of birth').selectOption({ index: 3 });
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('heading', { name: 'ياسين' }).waitFor();
};
const turns = (page: Page) => page.route('**/api/turns/*', (route) => route.fulfill({ json: ticket }));
const bookYassin = async (page: Page) => {
  await page.getByRole('button', { name: 'Book a visit' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Search by name, phone or file number').fill('ياسين');
  await dialog.getByRole('listitem').getByRole('button').first().click();
  await dialog.getByLabel('Doctor').selectOption({ label: 'د. ليلى منصور' });
  await dialog.locator('.best button').first().waitFor();
};
type Before = NonNullable<Picture['before']>;
const send = async (request: APIRequestContext, method: 'post' | 'put', path: string, data: object) => {
  const answer = await request[method](`/api${path}`, { data });
  if (!answer.ok()) throw new Error(`${path}: ${answer.status()} ${await answer.text()}`);
  return answer;
};
/** Two pages of paper, drawn by the browser itself. */
const addFiles: Before = async (page, as) => {
  const doctor = await as('DOCTOR');
  await page.setContent('<h1>Dummy report</h1>');
  const file = { name: 'report.png', mimeType: 'image/png', buffer: await page.screenshot() };
  for (const [title, kind] of [
    ['تحليل صورة دم', 'LAB'],
    ['أشعة على الصدر', 'SCAN'],
  ]) {
    const answer = await doctor.post('/api/patients/1/files', { multipart: { title, kind, file } });
    if (!answer.ok()) throw new Error(await answer.text());
  }
};
const addTemplate: Before = async (_page, as) => {
  const medicines = await reader(await as('DOCTOR'))('/medicines');
  const [antibiotic, syrup] = ['amoxicillin', 'paracetamol'].map((name) =>
    medicines.find((one: { name: string }) => one.name === `Sample ${name}`),
  );
  const times = { timesPerDay: 3, durationDays: 5 };
  const doctor = await as('DOCTOR');
  await send(doctor, 'post', '/templates', {
    name: 'سخونية',
    items: [{ medicineId: syrup.id, amountPerKg: 12, ...times }],
  });
  await send(doctor, 'post', '/templates', {
    name: 'التهاب الأذن الوسطى',
    items: [
      { medicineId: antibiotic.id, amountPerKg: 15, ...times },
      { medicineId: syrup.id, amountPerKg: 12, ...times },
    ],
  });
};
/** The doctor finishes with one patient, who has not paid yet, and calls the next. */
const finishUnpaid: Before = async (_page, as) => {
  const doctor = await as('DOCTOR');
  const visits: { id: number; status: string; version: number }[] = await reader(doctor)('/visits');
  for (const [from, to] of [
    ['WITH_DOCTOR', 'COMPLETED'],
    ['CHECKED_IN', 'WITH_DOCTOR'],
  ]) {
    const { id, version } = visits.find(({ status }) => status === from)!;
    await send(doctor, 'post', `/visits/${id}/step`, { to, version });
  }
};
const askWhatItIs = async (page: Page) => {
  await page.getByRole('row').filter({ hasText: 'With the doctor' }).getByRole('link').first().click();
  await page.getByLabel('Symptoms').fill('إسهال وترجيع ومغص، لا يوجد سخونية');
  const answer = page.getByRole('group', { name: 'What it may be' });
  await answer.getByRole('button', { name: 'What could it be?' }).click();
  await answer.getByRole('listitem').first().waitFor();
};
/** The patient inside has a note, so a prescription can be written. */
const startNote: Before = async (_page, as) => {
  const doctor = await as('DOCTOR');
  const visits: { id: number; status: string }[] = await reader(doctor)('/visits');
  const { id } = visits.find(({ status }) => status === 'WITH_DOCTOR')!;
  await send(doctor, 'put', `/visits/${id}/consultation`, { symptoms: 'ألم في الحلق' });
};
const writeTwoThatHarm = async (page: Page) => {
  await page.getByRole('row').filter({ hasText: 'With the doctor' }).getByRole('link').first().click();
  await page.getByRole('button', { name: 'New prescription' }).click();
  await page.getByRole('button', { name: 'Add a medicine' }).click();
  for (const [index, label] of ['Sample simvastatin 20 mg', 'Sample clarithromycin 125 mg / 5 ml'].entries()) {
    const line = page.getByRole('group', { name: `Medicine ${index + 1}` });
    await line.getByLabel('Medicine', { exact: true }).selectOption({ label });
    await line.getByLabel('Amount each time').fill('1');
    await line.getByLabel('Times a day').fill('1');
    await line.getByLabel('Days').fill('5');
  }
  const warning = page.getByText('Never together:');
  await warning.waitFor();
  await warning.evaluate((element) => element.scrollIntoView({ block: 'center' }));
};

export const clinic: Section[] = [
  [
    'Coming in',
    [
      { file: 'sign-in', who: 'VISITOR', path: '/sign-in', text: 'Staff sign in' },
      { file: 'parent-sign-in', who: 'VISITOR', path: '/parent/sign-in', text: 'Families sign in with a code' },
      { file: 'gate', who: 'GATE', path: '/gate', text: 'The screen at the entrance' },
      {
        file: 'gate-found',
        who: 'GATE',
        path: '/gate',
        before: atTheDoor,
        then: sayWho,
        text: 'The entrance finds the visit, or gives a turn',
      },
      {
        file: 'turn',
        who: 'VISITOR',
        path: `/turn/${ticket.key}`,
        before: turns,
        text: 'Following the turn from home',
      },
      { file: 'queue', who: 'VISITOR', path: '/queue', text: 'The screen of the waiting room' },
      { file: 'play', who: 'VISITOR', path: '/play', text: 'A game for those who wait' },
      { file: 'play-pairs', who: 'VISITOR', path: '/play/pairs', text: 'A second game, with pairs' },
    ],
  ],
  [
    'Today and the visit',
    [
      { file: 'today', who: 'RECEPTION', path: '/today', text: 'Today at the reception, with expected turns' },
      { file: 'book', who: 'RECEPTION', path: '/today', then: bookYassin, text: 'Booking, with the best times first' },
      { file: 'today-doctor', who: 'DOCTOR', path: '/today', text: 'Today as the doctor sees it' },
      { file: 'visit', who: 'DOCTOR', path: '/visits/1', text: 'A finished visit, with its note and prescription' },
      { file: 'possible', who: 'DOCTOR', path: '/today', then: askWhatItIs, text: 'What the symptoms may be' },
      { file: 'warnings', who: 'DOCTOR', path: '/warnings', text: 'Growth that changes, and illnesses on the rise' },
      { file: 'warnings-nurse', who: 'NURSE', path: '/warnings', text: 'What the fridge will need' },
    ],
  ],
  [
    'A patient’s file',
    [
      { file: 'patients', who: 'RECEPTION', path: '/patients', text: 'Everyone, found by name, phone or number' },
      { file: 'patient', who: 'OWNER', path: '/patients/1', text: 'The first page of a file' },
      { file: 'patient-visits', who: 'OWNER', path: '/patients/1/visits', text: 'Visits' },
      { file: 'patient-health', who: 'DOCTOR', path: '/patients/1/health', text: 'Allergies and long illnesses' },
      { file: 'patient-vaccines', who: 'OWNER', path: '/patients/4/vaccines', text: 'Vaccines, and the catch-up plan' },
      {
        file: 'patient-growth',
        who: 'OWNER',
        path: '/patients/4/growth',
        text: 'Growth beside children of the same age',
      },
      { file: 'patient-history', who: 'OWNER', path: '/patients/1/history', text: 'Medical history' },
      { file: 'patient-files', who: 'OWNER', path: '/patients/1/files', before: addFiles, text: 'Files and pictures' },
    ],
  ],
  [
    'Vaccines and medicines',
    [
      { file: 'vaccines', who: 'OWNER', path: '/vaccines', text: 'Who is due for a vaccine' },
      { file: 'vaccines-stock', who: 'NURSE', path: '/vaccines/stock', text: 'Stock, by batch and end date' },
      { file: 'vaccines-schedule', who: 'OWNER', path: '/vaccines/schedule', text: 'The schedule' },
      { file: 'medicines', who: 'OWNER', path: '/medicines', text: 'Medicines' },
      { file: 'medicines-rules', who: 'OWNER', path: '/medicines/rules', text: 'Dose rules, approved by a doctor' },
      { file: 'medicines-pairs', who: 'OWNER', path: '/medicines/pairs', text: 'Medicines that harm together' },
      {
        file: 'medicines-warning',
        who: 'DOCTOR',
        path: '/today',
        before: startNote,
        then: writeTwoThatHarm,
        text: 'Two medicines that never go together, refused while they are written',
      },
      {
        file: 'medicines-mine',
        who: 'DOCTOR',
        path: '/medicines/mine',
        before: addTemplate,
        text: 'A doctor’s own ready prescriptions',
      },
    ],
  ],
  [
    'The owner',
    [
      { file: 'dashboard', who: 'OWNER', path: '/dashboard', text: 'The clinic in numbers' },
      { file: 'dashboard-doctors', who: 'OWNER', path: '/dashboard/doctors', text: 'Doctors' },
      {
        file: 'dashboard-owed',
        who: 'OWNER',
        path: '/dashboard/owed',
        before: finishUnpaid,
        text: 'Who still owes money',
      },
      { file: 'dashboard-team', who: 'OWNER', path: '/dashboard/team', text: 'The team' },
      {
        file: 'dashboard-predictions',
        who: 'OWNER',
        path: '/dashboard/predictions',
        text: 'How good the predictions are',
      },
      { file: 'money', who: 'RECEPTION', path: '/money', text: 'Payments of the day' },
      { file: 'money-report', who: 'OWNER', path: '/money/report', text: 'Money by month' },
      { file: 'money-ledger', who: 'OWNER', path: '/money/ledger', text: 'Other income and costs' },
      { file: 'messages', who: 'OWNER', path: '/messages', text: 'Reminders' },
      { file: 'staff', who: 'OWNER', path: '/staff', text: 'Staff and their hours' },
      { file: 'settings', who: 'OWNER', path: '/settings', text: 'Settings' },
      { file: 'log', who: 'OWNER', path: '/log', text: 'Who changed what' },
      { file: 'account', who: 'OWNER', path: '/account', text: 'My account, with a second step at sign-in' },
    ],
  ],
  [
    'Families at home',
    [
      { file: 'parent', who: 'PARENT', path: '/parent', phone: true, text: 'A parent’s first page' },
      { file: 'parent-patient', who: 'PARENT', path: '/parent/patients/1', phone: true, text: 'A child’s page' },
      {
        file: 'parent-arrive',
        who: 'PARENT',
        path: '/parent/arrive/1.2.AAAAAAAAAAAAAAAA',
        phone: true,
        before: (page) => page.route('**/api/portal/arrival*', (route) => route.fulfill({ json: found })),
        text: 'Checking in from their own phone',
      },
    ],
  ],
  [
    'On paper',
    [
      { file: 'print-receipt', who: 'OWNER', path: '/print/receipt/1', arabic: true, text: 'Receipt' },
      { file: 'print-prescription', who: 'OWNER', path: '/print/prescription/1', arabic: true, text: 'Prescription' },
      { file: 'print-vaccines', who: 'OWNER', path: '/print/vaccines/4', arabic: true, text: 'Vaccine card' },
      {
        file: 'verify',
        who: 'OWNER',
        path: async (read) => new URL((await read('/prescriptions/1/print')).link).pathname,
        text: 'What a pharmacist sees after scanning the prescription',
      },
    ],
  ],
  [
    'In Arabic, and on a phone',
    [
      { file: 'dashboard-ar', who: 'OWNER', path: '/dashboard', arabic: true, text: 'The numbers, in Arabic' },
      { file: 'today-ar', who: 'RECEPTION', path: '/today', arabic: true, text: 'Today, in Arabic' },
      { file: 'dashboard-phone', who: 'OWNER', path: '/dashboard', phone: true, text: 'The numbers on a phone' },
      { file: 'today-phone', who: 'RECEPTION', path: '/today', phone: true, text: 'Today on a phone' },
      {
        file: 'turn-phone',
        who: 'VISITOR',
        path: `/turn/${ticket.key}`,
        before: turns,
        phone: true,
        arabic: true,
        text: 'The turn on a phone',
      },
      {
        file: 'parent-ar',
        who: 'PARENT',
        path: '/parent',
        phone: true,
        arabic: true,
        text: 'A parent’s page, in Arabic',
      },
    ],
  ],
];

type Bed = { id: number; label: string; now: { admission: { id: number } } | null };
type Room = { id: number; beds: Bed[] };
type Read = (path: string) => Promise<any>;
/** A room with people, free beds and something to notice. */
const room = async (read: Read) => {
  const rooms: Room[] = (await read('/beds')).flatMap((ward: { rooms: Room[] }) => ward.rooms);
  const score = ({ beds }: Room) =>
    Math.min(beds.filter(({ now }) => now).length, 3) + Math.min(beds.filter(({ now }) => !now).length, 2);
  return rooms.toSorted((one, two) => score(two) - score(one))[0];
};
const roomPath = async (read: Read) => `/beds/room/${(await room(read)).id}`;
const stay = async (read: Read) => (await read('/admissions?status=ADMITTED'))[0];
const drag = async (page: Page) => {
  const { x, y, width, height } = (await page.locator('.beds li:has(.occupied) .drawn').first().boundingBox())!;
  await page.mouse.move(x + width / 2, y + height / 2);
  await page.mouse.down();
  await page.mouse.move(x + width / 2 + 60, y + height / 2 + 30, { steps: 5 });
  await page.locator('.tray').waitFor();
};
const writeResults: Before = async (_page, as) => {
  const [doctor, nurse] = [await as('DOCTOR'), await as('NURSE')];
  const { patient, id } = await stay(reader(doctor));
  const types: { id: number; nameEn: string }[] = await reader(doctor)('/lists/tests');
  const chosen = ['Potassium', 'Haemoglobin'].map((name) => types.find(({ nameEn }) => nameEn === name)!.id);
  await send(doctor, 'post', '/tests', { patientId: patient.id, admissionId: id, testTypeIds: chosen });
  const orders = await reader(nurse)(`/tests?patientId=${patient.id}&status=ORDERED`);
  for (const [name, value] of [
    ['Potassium', 6.8],
    ['Haemoglobin', 11.2],
  ] as const) {
    const one = orders.find(({ testType }: { testType: { nameEn: string } }) => testType.nameEn === name);
    await send(nurse, 'put', `/tests/${one.id}/result`, { value, version: one.version });
  }
};
const openBills: Before = async (page) => {
  const stays: { id: number; patient: { id: number } }[] = await reader(page.request)('/admissions?status=ADMITTED');
  for (const { id, patient } of stays.slice(0, 3))
    await send(page.request, 'post', '/bills', { patientId: patient.id, admissionId: id });
};
const setup = (file: string, text: string): Picture => ({
  file: `setup-${file}`,
  who: 'OWNER',
  path: `/setup/${file}`,
  text,
});

export const hospital: Section[] = [
  [
    'Beds and the ward',
    [
      { file: 'beds', who: 'NURSE', path: '/beds', text: 'Each room is a home' },
      { file: 'room', who: 'NURSE', path: roomPath, text: 'The beds of one room' },
      { file: 'room-drag', who: 'NURSE', path: roomPath, then: drag, text: 'Dragging a patient to another bed' },
      { file: 'timeline', who: 'NURSE', path: '/beds/timeline', text: 'Who is in each bed, and who comes next' },
      { file: 'beds-waiting', who: 'NURSE', path: '/beds/waiting', text: 'Who needs a bed, with the best one' },
      { file: 'beds-outlook', who: 'OWNER', path: '/beds/outlook', text: 'How full the wards will be' },
      { file: 'ward-work', who: 'NURSE', path: '/beds/work', text: 'What is due on the ward now' },
      { file: 'diseases', who: 'NURSE', path: '/beds/diseases', text: 'Major diseases, and rooms where they return' },
      {
        file: 'disease-case',
        who: 'NURSE',
        path: async (read) => `/beds/case/${(await read('/ward/diseases')).cases[0].id}`,
        text: 'Who may have caught it',
      },
      {
        file: 'bed-history',
        who: 'NURSE',
        path: async (read) => `/beds/bed/${(await read('/ward/diseases')).cases[0].bed.id}`,
        text: 'The history of one bed',
      },
      {
        file: 'stay',
        who: 'DOCTOR',
        path: async (read) => `/stays/${(await stay(read)).id}`,
        text: 'One stay: signs, medicines and notes',
      },
      {
        file: 'patient-care',
        who: 'DOCTOR',
        path: async (read) => `/patients/${(await stay(read)).patient.id}/care`,
        text: 'Everything the hospital did for one patient',
      },
    ],
  ],
  [
    'Emergency and tests',
    [
      { file: 'emergency', who: 'NURSE', path: '/emergency', text: 'The most urgent first' },
      {
        file: 'emergency-case',
        who: 'DOCTOR',
        path: async (read) => `/emergency/case/${(await read('/emergency')).waiting[0].id}`,
        text: 'One case',
      },
      { file: 'emergency-quality', who: 'DOCTOR', path: '/emergency/quality', text: 'How fast people were seen' },
      { file: 'tests', who: 'NURSE', path: '/tests', text: 'The laboratory' },
      { file: 'tests-imaging', who: 'DOCTOR', path: '/tests/imaging', text: 'Imaging' },
      {
        file: 'tests-unread',
        who: 'DOCTOR',
        path: '/tests/unread',
        before: writeResults,
        text: 'Results nobody has read yet',
      },
    ],
  ],
  [
    'Surgery',
    [
      { file: 'surgery', who: 'OWNER', path: '/surgery', text: 'Surgeries' },
      {
        file: 'surgery-plan',
        who: 'OWNER',
        path: '/surgery/plan',
        text: 'A plan for the theatres, made by the system',
      },
      { file: 'surgery-use', who: 'OWNER', path: '/surgery/use', text: 'How the theatres are used' },
      {
        file: 'surgery-one',
        who: 'NURSE',
        path: async (read) => `/surgeries/${(await read('/surgeries?status=REQUESTED'))[0].id}`,
        text: 'One surgery, with its safety checklist',
      },
    ],
  ],
  [
    'Bills and insurance',
    [
      { file: 'bills', who: 'OWNER', path: '/bills', before: openBills, text: 'Bills' },
      { file: 'bills-issued', who: 'OWNER', path: '/bills/issued', text: 'Issued, and still to be paid' },
      { file: 'bills-claims', who: 'OWNER', path: '/bills/claims', text: 'Claims to insurers' },
      {
        file: 'bill',
        who: 'OWNER',
        path: async (read) => `/bill/${(await read('/bills?status=ISSUED'))[0].id}`,
        text: 'One bill',
      },
      {
        file: 'print-bill',
        who: 'OWNER',
        path: async (read) => `/print/bill/${(await read('/bills?status=ISSUED'))[0].id}`,
        arabic: true,
        text: 'The bill on paper',
      },
    ],
  ],
  [
    'Set up for any place',
    [
      { file: 'setup', who: 'OWNER', path: '/setup', text: 'What this place is, its colours and its parts' },
      setup('departments', 'Departments'),
      setup('services', 'Services and prices'),
      setup('questions', 'Questions of its own'),
      setup('positions', 'Positions, and what each may do'),
      setup('rooms', 'Rooms and beds'),
      setup('theatres', 'Theatres'),
      setup('procedures', 'Surgeries it does'),
      setup('equipment', 'Shared equipment'),
      setup('tests', 'Tests it does'),
      setup('diseases', 'Diseases it follows'),
      setup('insurers', 'Insurers'),
    ],
  ],
  [
    'The hospital in Arabic, and on a phone',
    [
      { file: 'dashboard-hospital', who: 'OWNER', path: '/dashboard', text: 'The hospital in numbers' },
      { file: 'today-hospital', who: 'RECEPTION', path: '/today', text: 'Today, with departments' },
      { file: 'beds-ar', who: 'NURSE', path: '/beds', arabic: true, text: 'The rooms, in Arabic' },
      { file: 'room-ar', who: 'NURSE', path: roomPath, arabic: true, text: 'One room, in Arabic' },
      { file: 'room-phone', who: 'NURSE', path: roomPath, phone: true, text: 'One room on a phone' },
      { file: 'emergency-phone', who: 'NURSE', path: '/emergency', phone: true, text: 'Emergency on a phone' },
    ],
  ],
];
