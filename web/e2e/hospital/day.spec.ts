import { expect, type Locator, type Page, test } from '@playwright/test';
import { open, ready } from '../clinic.ts';

/** One patient through the whole hospital, by hand: the emergency door, the laboratory, a bed, a theatre and the bill. */
test.describe.configure({ mode: 'serial' });
test.describe('a patient through the hospital', () => {
  let desk: Page, nurse: Page, doctor: Page, owner: Page;
  /** Someone who waits for a surgery, and has no bed yet. */
  let patient = { id: 0, fullName: '' };
  let surgery = 0;
  let stay = '';
  const stranger = 'رجل بقميص أزرق';

  const press = (place: Page | Locator, name: string) => place.getByRole('button', { name, exact: true }).click();
  const box = (page: Page) => page.getByRole('dialog');
  const fill = async (place: Locator, values: Record<string, string>) => {
    for (const [label, value] of Object.entries(values)) await place.getByLabel(label, { exact: true }).fill(value);
  };

  test.beforeAll(async ({ browser }) => {
    [desk, nurse, doctor, owner] = await Promise.all(
      (['RECEPTION', 'NURSE', 'DOCTOR', 'OWNER'] as const).map((role) => open(browser, role)),
    );
    const requests = await (await owner.request.get('/api/surgeries?status=REQUESTED')).json();
    for (const one of requests.reverse()) {
      const query = new URLSearchParams({ q: one.patient.fullName, size: '6' });
      if ((await (await owner.request.get(`/api/patients?${query}`)).json()).length !== 1) continue;
      ({ patient, id: surgery } = one);
      break;
    }
    expect(surgery).toBeGreaterThan(0);
  });

  test('P16-03 someone unknown is registered at the door and sorted by a nurse, who is warned of a wrong level', async () => {
    await ready(desk, '/emergency');
    await press(desk, 'Register an arrival');
    await press(box(desk), 'We do not know who it is yet');
    await fill(box(desk), { 'Known for now as': stranger, Problem: 'إغماء' });
    await press(box(desk), 'Register an arrival');
    await expect(box(desk)).toHaveCount(0);
    // Reception sees who waits, and nothing it may not do.
    const seen = desk.getByRole('row').filter({ hasText: stranger });
    await expect(seen.getByText('Not sorted yet')).toBeVisible();
    await expect(seen.getByRole('button', { name: 'Sort by urgency' })).toHaveCount(0);

    await ready(nurse, '/emergency');
    await press(nurse.getByRole('row').filter({ hasText: stranger }), 'Sort by urgency');
    await box(nurse).getByLabel('Level', { exact: true }).selectOption({ label: 'Less urgent' });
    await fill(box(nurse), {
      'Breaths a minute': '27',
      'Oxygen %': '90',
      'Systolic pressure': '88',
      'Diastolic pressure': '55',
      Pulse: '134',
      'Temperature (°C)': '39.2',
    });
    await press(box(nurse), 'Save');
    await expect(box(nurse).getByText(/^The signs point to level \d/)).toBeVisible();
    await box(nurse).getByLabel('Level', { exact: true }).selectOption({ label: 'Life at risk' });
    await press(box(nurse), 'Save');
    await expect(box(nurse)).toHaveCount(0);
    // The most urgent stands first.
    await expect(nurse.getByRole('table').first().locator('tbody tr').first()).toContainText(stranger);
  });

  test('P16-04 the doctor takes the case, finds the file and orders a test, and the result comes back marked', async () => {
    await ready(doctor, '/emergency');
    await press(doctor.getByRole('row').filter({ hasText: stranger }), 'Start care');
    const line = doctor.getByRole('row').filter({ hasText: stranger });
    await expect(line.getByRole('button', { name: 'Close the case' })).toBeVisible();
    await press(line, 'Link to a file');
    await box(doctor).getByRole('searchbox').fill(patient.fullName);
    await box(doctor).getByRole('button', { name: patient.fullName }).click();
    await doctor.getByRole('link', { name: patient.fullName }).click();
    await press(doctor, 'Order tests');
    await box(doctor).getByLabel('Potassium').check();
    await press(box(doctor), 'Order tests');
    await expect(box(doctor)).toHaveCount(0);

    await ready(nurse, '/tests');
    const work = nurse.getByRole('row').filter({ hasText: patient.fullName }).filter({ hasText: 'Potassium' }).first();
    await press(work, 'Sample taken');
    await press(work, 'Write the result');
    await box(nurse)
      .getByLabel(/^Value/)
      .fill('6.8');
    await press(box(nurse), 'Save');
    await expect(box(nurse)).toHaveCount(0);

    await ready(doctor, '/tests/unread');
    const result = doctor.getByRole('row').filter({ hasText: patient.fullName });
    await expect(result.getByText('Dangerous')).toBeVisible();
    await press(result, 'I have read it');
    await expect(result).toHaveCount(0);
  });

  test('P16-05 from emergency to a bed that the system chose, and the ward records the signs', async () => {
    await ready(doctor, '/emergency');
    await press(doctor.getByRole('row').filter({ hasText: patient.fullName }), 'Close the case');
    await box(doctor).getByLabel('Outcome').selectOption({ label: 'Admitted to a ward' });
    await box(doctor).getByLabel('Ward', { exact: true }).selectOption({ label: 'Surgical ward' });
    await press(box(doctor), 'Close the case');
    await expect(box(doctor)).toHaveCount(0);

    await ready(nurse, '/beds/waiting');
    const line = nurse.getByRole('row').filter({ hasText: patient.fullName });
    await expect(line.getByText(/^Best/)).toBeVisible();
    stay = (await line.getByRole('link').getAttribute('href'))!;
    await press(line, 'Admit');
    await press(box(nurse), 'Admit');
    await expect(line).toHaveCount(0);

    await ready(nurse, stay);
    await expect(nurse.getByText('Inside', { exact: true })).toBeVisible();
    await press(nurse, 'Record signs');
    await fill(box(nurse), {
      'Breaths a minute': '16',
      'Oxygen %': '97',
      'Systolic pressure': '122',
      Pulse: '80',
      'Temperature (°C)': '36.9',
    });
    await press(box(nurse), 'Save');
    await expect(nurse.getByRole('table', { name: 'Vital signs' }).getByText('97%')).toBeVisible();

    // The patient's file lists this stay, and lists it once.
    await ready(nurse, `/patients/${patient.id}/care`);
    await expect(nurse.getByRole('table', { name: 'Stays' }).locator(`a[href="${stay}"]`)).toHaveCount(1);
  });

  test('P16-10 the map leads to a room, its beds have their colours, and a bed opens the patient', async () => {
    const wards = await (await nurse.request.get('/api/beds')).json();
    type Bed = { id: number; label: string; state: string; now: { admission: { patient: { id: number } } } | null };
    const rooms: { id: number; name: string; beds: Bed[] }[] = wards.flatMap((one: { rooms: object[] }) => one.rooms);
    const room = rooms.find(({ beds }) => beds.some(({ now }) => now) && beds.some((bed) => !bed.now))!;
    const taken = room.beds.find(({ now }) => now)!;
    const empty = room.beds.find(({ now }) => !now)!;

    await ready(nurse, '/beds');
    await nurse.locator(`a[href="/beds/room/${room.id}"]`).click();
    await expect(nurse.getByRole('heading', { level: 1 })).toHaveText(`Room ${room.name}`);
    const one = (page: Page, label: string) =>
      page.locator('.bed').filter({ has: page.getByText(`Bed ${label}`, { exact: true }) });
    const colour = (label: string) =>
      one(nurse, label)
        .locator('.blanket')
        .evaluate((blanket) => getComputedStyle(blanket).fill);

    for (const [state, paint] of [
      ['Broken', 'rgb(139, 151, 157)'],
      ['Removed', 'rgb(139, 151, 157)'],
      ['Maintenance', 'rgb(242, 182, 0)'],
      ['Cleaning', 'rgb(242, 182, 0)'],
      ['Free', 'rgb(31, 157, 97)'],
    ]) {
      await one(nurse, empty.label).click();
      await box(nurse).getByLabel('State of the bed').selectOption({ label: state });
      await press(box(nurse), 'Save');
      await expect(one(nurse, empty.label).getByText(state, { exact: true })).toBeVisible();
      expect(await colour(empty.label)).toBe(paint);
    }
    expect(await colour(taken.label)).toBe('rgb(211, 38, 79)');

    // The bed itself opens the patient, not only the name under it.
    await one(nurse, taken.label).locator('.bed-drawing').click();
    await expect(nurse).toHaveURL(new RegExp(`/patients/${taken.now!.admission.patient.id}$`));
    await ready(doctor, `/beds/room/${room.id}`);
    await one(doctor, taken.label).locator('.bed-drawing').click();
    await expect(doctor).toHaveURL(/\/history$/);
  });

  test('P16-11 a patient who gets worse is marked on the room and the bed, and reception sees no mark', async () => {
    const wards = await (await nurse.request.get('/api/beds')).json();
    const marked: { bedId: number }[] = await (await nurse.request.get('/api/ward/alerts')).json();
    type Bed = { id: number; label: string; now: { admission: { id: number } } | null };
    const rooms: { id: number; beds: Bed[] }[] = wards.flatMap((one: { rooms: object[] }) => one.rooms);
    const isMarked = ({ id }: Bed) => marked.some(({ bedId }) => bedId === id);
    const isWell = (bed: Bed) => bed.now !== null && !isMarked(bed);
    const room = rooms.find(({ beds }) => beds.some(isWell) && !beds.some(isMarked))!;
    const bed = room.beds.find(isWell)!;
    const home = (page: Page) => page.locator(`a[href="/beds/room/${room.id}"]`);
    const place = (page: Page) =>
      page.locator('.bed').filter({ has: page.getByText(`Bed ${bed.label}`, { exact: true }) });

    await ready(nurse, '/beds');
    await expect(home(nurse)).toBeVisible();
    await expect(home(nurse).locator('.alarm')).toHaveCount(0);
    const signs = (over: object) =>
      nurse.request.post(`/api/admissions/${bed.now!.admission.id}/signs`, {
        data: { respiration: 16, oxygen: 98, systolic: 120, pulse: 75, temperatureC: 37, ...over },
      });
    expect((await signs({ respiration: 27, oxygen: 90, consciousness: 'CONFUSED' })).status()).toBe(201);
    await ready(nurse, '/beds');
    await expect(home(nurse).locator('.alarm')).toHaveText('1');
    await home(nurse).click();
    await expect(place(nurse).locator('.alarm.danger')).toBeVisible();
    await expect(place(nurse).getByText('In danger now')).toBeAttached();

    await ready(desk, `/beds/room/${room.id}`);
    await expect(place(desk)).toBeVisible();
    // A bed that needs special cleaning is marked for everyone. What concerns a patient is not.
    await expect(desk.locator('.alarm:not(.germ)')).toHaveCount(0);

    expect((await signs({})).status()).toBe(201);
    await ready(nurse, `/beds/room/${room.id}`);
    await expect(place(nurse)).toBeVisible();
    await expect(place(nurse).locator('.alarm')).toHaveCount(0);
  });

  test('P16-12 a patient is dragged to another bed with a mouse, a finger or the button, and nobody moves by accident', async () => {
    type Bed = { id: number; label: string; now: { startsAt: string; admission: { id: number } } | null };
    type Room = { id: number; name: string; beds: Bed[] };
    const wards = async (): Promise<Room[]> =>
      (await (await nurse.request.get('/api/beds')).json()).flatMap((one: { rooms: Room[] }) => one.rooms);
    const offered = async (
      admission: number,
    ): Promise<{ id: number; label: string; room: { id: number; name: string } }[]> =>
      (await (await nurse.request.get(`/api/admissions/${admission}/beds`)).json()).beds;
    const where = async (admission: number) => {
      const room = (await wards()).find(({ beds }) => beds.some(({ now }) => now?.admission.id === admission))!;
      return room.beds.find(({ now }) => now?.admission.id === admission)!;
    };
    // Beds with a warning ask one more question, which P16-20 tries.
    const risks: { bedId: number }[] = await (await nurse.request.get('/api/beds/risks')).json();
    const risky = new Set(risks.map(({ bedId }) => bedId));
    // Someone with a bed that suits them in the same room, and another one elsewhere.
    let found: { room: Room; bed: Bed; near: string; far: string } | undefined;
    for (const room of await wards())
      for (const bed of room.beds) {
        if (found || !bed.now || risky.has(bed.id)) continue;
        const beds = (await offered(bed.now.admission.id)).filter(({ id }) => !risky.has(id));
        const [near, far] = [beds.find((one) => one.room.id === room.id), beds.find((one) => one.room.id !== room.id)];
        if (near && far) found = { room, bed, near: near.label, far: far.room.name };
      }
    const { room, bed, near, far } = found!;
    const admission = bed.now!.admission.id;
    const one = (label: string) =>
      nurse.locator('.beds li').filter({ has: nurse.getByText(`Bed ${label}`, { exact: true }) });
    const middle = async (place: Locator) => {
      const { x, y, width, height } = (await place.boundingBox())!;
      return { x: x + width / 2, y: y + height / 2 };
    };
    const address = `/beds/room/${room.id}`;
    await ready(nurse, address);
    await expect(one(bed.label).getByText(/^Since /)).toBeVisible();

    // Put back with Escape, and dropped on nothing: nobody moves, and the patient's page stays closed.
    const from = await middle(one(bed.label).locator('.drawn'));
    for (const putBack of [true, false]) {
      await nurse.mouse.move(from.x, from.y);
      await nurse.mouse.down();
      await nurse.mouse.move(from.x + 30, from.y + 10, { steps: 3 });
      await expect(nurse.locator('.tray')).toBeVisible();
      await expect(one(near)).toHaveClass(/fits/);
      if (putBack) await nurse.keyboard.press('Escape');
      await nurse.mouse.up();
      await expect(nurse.locator('.tray')).toHaveCount(0);
      await expect(box(nurse)).toHaveCount(0);
      await expect(nurse).toHaveURL(new RegExp(`${address}$`));
    }

    // On a phone the tray covers the free beds of this room, so the room is in the tray itself.
    const wide = nurse.viewportSize()!;
    await nurse.setViewportSize({ width: 390, height: 800 });
    const narrow = await middle(one(bed.label).locator('.drawn'));
    await nurse.mouse.move(narrow.x, narrow.y);
    await nurse.mouse.down();
    await nurse.mouse.move(narrow.x + 20, narrow.y + 10, { steps: 3 });
    await expect(nurse.locator('.tray .here')).toHaveText(room.name);
    await expect(nurse.locator('.tray .here')).toBeVisible();
    await nurse.keyboard.press('Escape');
    await nurse.mouse.up();
    await nurse.setViewportSize(wide);

    // To a bed in the same room with the mouse.
    const to = await middle(one(near).locator('.drawn'));
    await nurse.mouse.move(from.x, from.y);
    await nurse.mouse.down();
    await nurse.mouse.move(to.x, to.y, { steps: 8 });
    await expect(one(near)).toHaveClass(/over/);
    await nurse.mouse.up();
    await expect(box(nurse).getByLabel('To').locator('option:checked')).toContainText(`Bed ${near}`);
    expect((await where(admission)).label).toBe(bed.label);
    await press(box(nurse), 'Move');
    await expect(box(nurse)).toHaveCount(0);
    await expect(one(near).locator('.bed.occupied')).toBeVisible();
    await expect(one(bed.label).getByText('Cleaning', { exact: true })).toBeVisible();

    // To a home in the tray with a finger, after it has rested on the bed.
    const touch = await nurse.context().newCDPSession(nurse);
    const finger = (type: 'touchStart' | 'touchMove' | 'touchEnd', at?: { x: number; y: number }) =>
      touch.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [at] : [] });
    const start = await middle(one(near).locator('.drawn'));
    await finger('touchStart', start);
    await expect(nurse.locator('.tray')).toBeVisible();
    const home = nurse.locator('.tray li').filter({ has: nurse.getByText(far, { exact: true }) });
    const there = await middle(home);
    await finger('touchMove', { x: (start.x + there.x) / 2, y: (start.y + there.y) / 2 });
    await finger('touchMove', there);
    await expect(home).toHaveClass(/over/);
    await finger('touchEnd');
    await expect(box(nurse).getByLabel('To').locator('option:checked')).toContainText(`Room ${far}`);
    await press(box(nurse), 'Move');
    await expect(box(nurse)).toHaveCount(0);
    await expect(one(near).getByText('Cleaning', { exact: true })).toBeVisible();

    // Back with the button alone, from the keyboard, once the first bed is clean.
    expect((await nurse.request.put(`/api/beds/${bed.id}/state`, { data: { state: 'READY' } })).status()).toBe(204);
    const now = await where(admission);
    const last = (await wards()).find(({ beds }) => beds.some(({ id }) => id === now.id))!;
    await ready(nurse, `/beds/room/${last.id}`);
    await one(now.label)
      .getByRole('button', { name: /^Move / })
      .press('Enter');
    await box(nurse).getByLabel('To').selectOption(String(bed.id));
    await box(nurse).getByRole('button', { name: 'Move', exact: true }).press('Enter');
    await expect(box(nurse)).toHaveCount(0);
    expect((await where(admission)).id).toBe(bed.id);
  });

  test('P16-13 the timeline shows who is in each bed, who comes next, and where two stays clash', async () => {
    type InBed = { startsAt: string; endsAt: string; admission: { id: number } };
    type Bed = { id: number; now: InBed | null; next: InBed[] };
    const wards = await (await nurse.request.get('/api/beds')).json();
    const beds: Bed[] = wards.flatMap((one: { rooms: { beds: Bed[] }[] }) => one.rooms.flatMap((room) => room.beds));
    const { now, next } = beds.find((one) => one.now && one.next.length)!;
    const strip = (id: number) => nurse.locator(`.timeline a[href="/stays/${id}"]`);
    await ready(nurse, '/beds/timeline');
    await expect(strip(now!.admission.id)).toHaveClass('stay-in');
    await expect(strip(next[0].admission.id)).toHaveClass('stay-next');
    // Strips stand in the order of time, one after the other.
    const [one, two] = [
      (await strip(now!.admission.id).boundingBox())!,
      (await strip(next[0].admission.id).boundingBox())!,
    ];
    expect(two.x).toBeGreaterThanOrEqual(one.x + one.width - 1);

    const stayUntil = async (expectedTo: string) => {
      const path = `/api/admissions/${now!.admission.id}`;
      const { version } = await (await nurse.request.get(path)).json();
      expect((await nurse.request.patch(path, { data: { expectedTo, version } })).status()).toBe(204);
      await ready(nurse, '/beds/timeline');
    };
    await stayUntil(new Date(Date.parse(next[0].startsAt) + 2 * 86_400_000).toISOString());
    await expect(strip(next[0].admission.id)).toHaveClass('stay-clash');
    await expect(nurse.getByText(/^Beds promised before the present patient leaves: 1/)).toBeVisible();
    await stayUntil(now!.endsAt);
    await expect(strip(next[0].admission.id)).toHaveClass('stay-next');
    await strip(now!.admission.id).click();
    await expect(nurse).toHaveURL(new RegExp(`/stays/${now!.admission.id}$`));
  });

  test("P16-14 a doctor records a major disease, and the bed's history leads to everyone who was exposed", async () => {
    type InBed = { admission: { id: number; patient: { fullName: string } } };
    type Bed = { id: number; now: InBed | null };
    const wards = await (await nurse.request.get('/api/beds')).json();
    const rooms: { id: number; beds: Bed[] }[] = wards.flatMap((one: { rooms: object[] }) => one.rooms);
    const room = rooms.find(({ beds }) => beds.filter(({ now }) => now).length > 1)!;
    const [ill, beside] = room.beds.filter(({ now }) => now);
    await ready(doctor, `/stays/${ill.now!.admission.id}`);
    await press(doctor, 'Record a major disease');
    await box(doctor).getByLabel('Disease').selectOption({ label: 'COVID-19 (Through the air)' });
    await press(box(doctor), 'Save');
    await expect(box(doctor)).toHaveCount(0);

    await ready(nurse, `/beds/room/${room.id}`);
    await nurse.locator(`a[href="/beds/bed/${ill.id}"]`).click();
    await nurse.getByRole('link', { name: 'COVID-19' }).first().click();
    await expect(nurse.getByRole('heading', { level: 1 })).toContainText(ill.now!.admission.patient.fullName);
    const exposed = nurse.getByRole('table', { name: 'Who may have caught it' });
    await expect(exposed.getByText(beside.now!.admission.patient.fullName, { exact: true })).toBeVisible();

    await ready(nurse, '/beds/diseases');
    // The invented hospital has one room where the same disease keeps coming back.
    await expect(nurse.locator('.rooms .home')).toContainText(['Clostridioides difficile']);
    await ready(desk, `/beds/room/${room.id}`);
    await expect(desk.getByText('Bed history')).toHaveCount(0);
    await desk.goto('/beds/diseases');
    await expect(desk).toHaveURL(/\/beds$/);

    await press(doctor, 'Recorded by mistake');
    await box(doctor).getByLabel('Reason').fill('عينة خاطئة');
    await press(box(doctor), 'Recorded by mistake');
    await expect(doctor.getByText('No major disease recorded')).toBeVisible();
  });

  test('P16-22 the same information stands at the same height on every bed of a line', async () => {
    const wards: { rooms: { id: number; beds: { now: object | null }[] }[] }[] = await (
      await nurse.request.get('/api/beds')
    ).json();
    const mixed = wards
      .flatMap(({ rooms }) => rooms)
      .find(({ beds }) => beds.length > 2 && beds.some(({ now }) => now) && beds.some(({ now }) => !now))!;
    const wide = nurse.viewportSize()!;
    for (const language of ['English', 'العربية']) {
      for (const width of [360, 768, 1280]) {
        await nurse.setViewportSize({ width, height: 900 });
        await ready(nurse, `/beds/room/${mixed.id}`);
        await expect(nurse.locator('.beds li').first()).toBeVisible();
        const uneven = await nurse.locator('.beds li').evaluateAll((beds) => {
          const parts = [
            '.drawn',
            'strong',
            '.bed-state',
            '.bed-patient',
            'small',
            'small + small',
            '.button',
            '.bed-past',
          ];
          const top = (bed: Element, part: string) => bed.querySelector(part)?.getBoundingClientRect().top;
          return parts.filter((part) => {
            const lines = Map.groupBy(beds, (bed) => Math.round(bed.getBoundingClientRect().top));
            return [...lines.values()].some((line) => {
              const tops = line.map((bed) => top(bed, part)).filter((one) => one !== undefined);
              return Math.max(...tops) - Math.min(...tops) > 1;
            });
          });
        });
        expect(uneven, `${language} at ${width}`).toEqual([]);
      }
      await nurse.getByRole('button', { name: language === 'English' ? 'العربية' : 'English' }).click();
    }
    await nurse.setViewportSize(wide);
  });

  test('P16-20 a bed that may carry a disease is marked, needs a clear yes, and is safe again once disinfected', async () => {
    type Bed = {
      id: number;
      label: string;
      now: { admission: { id: number; patient: { fullName: string } } } | null;
    };
    type Room = { id: number; beds: Bed[] };
    type Risk = { bedId: number; kind: 'BED' | 'ROOM'; disease: object | null };
    const read = async (page: Page, path: string) => (await page.request.get(`/api${path}`)).json();
    const wards = await read(nurse, '/beds');
    const rooms: Room[] = wards.flatMap((one: { rooms: Room[] }) => one.rooms);
    const risks: Risk[] = await read(nurse, '/beds/risks');
    // Two patients in different rooms, where a bed beside the first one would suit the second.
    let found: { ill: Bed; other: Bed; from: Room; to: Room; bed: number } | undefined;
    for (const from of rooms)
      for (const other of from.beds) {
        if (found || !other.now || other.now.admission.patient.fullName === patient.fullName) continue;
        const { beds } = await read(nurse, `/admissions/${other.now.admission.id}/beds`);
        for (const one of beds as { id: number; room: { id: number } }[]) {
          const to = rooms.find(({ id }) => id === one.room.id)!;
          const ill = to.beds.find(({ now }) => now && now.admission.patient.fullName !== patient.fullName);
          if (found || to.id === from.id || !ill || risks.some(({ bedId }) => bedId === one.id)) continue;
          found = { ill, other, from, to, bed: one.id };
        }
      }
    const { ill, other, from, to, bed } = found!;
    const place = (label: string) =>
      nurse.locator('.beds li').filter({ has: nurse.getByText(`Bed ${label}`, { exact: true }) });

    await ready(doctor, `/stays/${ill.now!.admission.id}`);
    await press(doctor, 'Record a major disease');
    await box(doctor).getByLabel('Disease').selectOption({ label: 'COVID-19 (Through the air)' });
    await press(box(doctor), 'Save');
    await expect(box(doctor)).toHaveCount(0);

    // Reception learns that care is needed, and not which disease it is.
    const told: Risk[] = await read(desk, `/beds/risks?roomId=${to.id}`);
    expect(told.length).toBeGreaterThan(0);
    expect(told.every(({ disease }) => disease === null)).toBe(true);

    await ready(nurse, `/beds/room/${from.id}`);
    await place(other.label)
      .getByRole('button', { name: /^Move / })
      .click();
    await box(nurse).getByLabel('To').selectOption(String(bed));
    await expect(box(nurse).getByLabel('To').locator('option:checked')).toContainText('May carry a disease');
    await expect(box(nurse).getByText('Someone in this room has COVID-19 now.')).toBeVisible();
    await press(box(nurse), 'Move');
    await expect(box(nurse).getByText(/Read the warning, then confirm the choice/)).toBeVisible();
    await box(nurse).getByLabel('I know this, and choose this bed').check();
    await press(box(nurse), 'Move');
    await expect(box(nurse)).toHaveCount(0);

    // The ill patient leaves the room, and the disease may stay behind on the bed.
    await ready(nurse, `/beds/room/${to.id}`);
    await place(ill.label)
      .getByRole('button', { name: /^Move / })
      .click();
    const yes = box(nurse).getByLabel('I know this, and choose this bed');
    if (await yes.count()) await yes.check();
    await press(box(nurse), 'Move');
    await expect(box(nurse)).toHaveCount(0);
    await expect(place(ill.label).getByText('May carry a disease')).toBeAttached();
    await place(ill.label).getByRole('button').first().click();
    await box(nurse).getByLabel('The bed was fully disinfected just now').check();
    await press(box(nurse), 'Save');
    await expect(box(nurse)).toHaveCount(0);
    const left: Risk[] = await read(nurse, `/beds/risks?roomId=${to.id}`);
    expect(left.filter(({ bedId, kind }) => bedId === ill.id && kind === 'BED')).toEqual([]);
    await ready(nurse, `/beds/bed/${ill.id}`);
    await expect(nurse.getByText('Fully disinfected')).toBeVisible();

    await press(doctor, 'Recorded by mistake');
    await box(doctor).getByLabel('Reason').fill('عينة خاطئة');
    await press(box(doctor), 'Recorded by mistake');
    await expect(doctor.getByText('No major disease recorded')).toBeVisible();
  });

  test('P16-06 a surgery gets a time, and nobody passes the theatre door before the checklist is complete', async () => {
    // Tomorrow by the clinic's clock, also near midnight.
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(Date.now() + 86_400_000);
    const busy = await (await owner.request.get('/api/surgeries?status=IN_THEATRE')).json();
    const free = (await (await owner.request.get('/api/lists/theatres')).json()).find(
      ({ id }: { id: number }) => !busy.some((one: { theatre: { id: number } }) => one.theatre.id === id),
    );
    await ready(owner, `/surgeries/${surgery}`);
    await press(owner, 'Set the time');
    await box(owner).getByLabel('Theatre').selectOption({ label: free.name });
    await box(owner).getByLabel('Time').fill(`${day}T12:00`);
    await press(box(owner), 'Save');
    await expect(box(owner)).toHaveCount(0);

    await ready(nurse, `/surgeries/${surgery}`);
    await press(nurse, 'Enter the theatre');
    await expect(nurse.getByRole('alert')).toBeVisible();
    await expect(nurse.getByText('Booked', { exact: true })).toBeVisible();
    const pause = async (name: string) => {
      const part = nurse.getByRole('region', { name });
      for (const tick of await part.getByRole('checkbox').all()) await tick.check();
      await press(part, 'Confirm');
      await expect(part.getByText('Complete')).toBeVisible();
    };
    await pause('Before anaesthesia');
    await press(nurse, 'Enter the theatre');
    await expect(nurse.getByText('In the theatre', { exact: true }).first()).toBeVisible();
    await pause('Before the first cut');
    await pause('Before leaving the theatre');
    await press(nurse, 'Leave for recovery');
    await expect(nurse.getByText('In recovery', { exact: true })).toBeVisible();

    await ready(doctor, `/surgeries/${surgery}`);
    await press(doctor, 'Finish with a report');
    await box(doctor).getByLabel('Report').fill('تمت العملية دون مضاعفات');
    await press(box(doctor), 'Finish with a report');
    await expect(doctor.getByText('Finished', { exact: true })).toBeVisible();
  });

  test('P16-07 the patient goes home, the bed waits for cleaning, and the bill is issued and paid', async () => {
    await ready(doctor, stay);
    await press(doctor, 'Discharge');
    await box(doctor).getByLabel('Summary').fill('تحسنت الحالة');
    await press(box(doctor), 'Discharge');
    await expect(doctor.getByText('Left', { exact: true })).toBeVisible();
    await ready(nurse, '/beds');
    await expect(nurse.getByText('Cleaning or maintenance')).toBeVisible();

    await ready(desk, stay);
    await press(desk, 'Open a bill');
    await expect(desk).toHaveURL(/\/bill\/\d+$/);
    await expect(desk.getByRole('table', { name: 'Lines' }).getByRole('row')).not.toHaveCount(1);
    await press(desk, 'Issue the bill');
    await press(box(desk), 'Issue the bill');
    await expect(desk.getByText('Issued', { exact: true })).toBeVisible();
    await press(desk, 'Record the payment');
    await expect(desk.locator('dt:text-is("Left") + dd')).toHaveText('0');
  });

  test('P16-08 the owner shapes the place: a question of their own, a colour, and a part that is not used', async () => {
    await ready(owner, '/setup/questions');
    await press(owner, 'Add a question');
    await fill(box(owner), { 'Name in Arabic': 'فصيلة الكلب', 'Name in English': 'Has a pet' });
    await box(owner).getByLabel('Where it shows').selectOption({ label: 'The patient’s file' });
    // Reception reads it only when it is not medical.
    await box(owner).getByLabel('Medical: hidden from reception').uncheck();
    await press(box(owner), 'Save');
    await expect(owner.getByRole('row').filter({ hasText: 'Has a pet' })).toHaveCount(1);
    await ready(desk, `/patients/${patient.id}`);
    await desk.getByLabel('Has a pet').fill('Yes, a cat');
    await desk
      .getByRole('heading', { name: 'Your own questions' })
      .locator('../..')
      .getByRole('button', { name: 'Save' })
      .click();
    await expect(async () => {
      await ready(desk, `/patients/${patient.id}`);
      await expect(desk.getByLabel('Has a pet')).toHaveValue('Yes, a cat', { timeout: 2000 });
    }).toPass();

    await ready(owner, '/setup');
    const main = () => owner.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--main'));
    const before = await main();
    await expect(owner.locator('#menu a', { hasText: 'Vaccines' })).toHaveCount(1);
    await owner.getByLabel('Colour').selectOption({ label: 'Plum' });
    await owner.getByRole('checkbox', { name: 'Vaccines' }).uncheck();
    await owner.getByRole('checkbox', { name: 'Waiting-room games' }).uncheck();
    await press(owner, 'Save');
    await expect(owner.locator('html')).toHaveAttribute('data-colour', 'plum');
    expect(await main()).not.toBe(before);
    await expect(owner.locator('#menu a', { hasText: 'Vaccines' })).toHaveCount(0);
    await ready(nurse, '/today');
    await expect(nurse.locator('#menu a', { hasText: 'Vaccines' })).toHaveCount(0);
    expect((await nurse.request.get('/api/vaccines/late')).status()).toBe(403);

    await nurse.goto('/play');
    await expect(nurse).not.toHaveURL(/play/);

    // As it was, for the other tests.
    await owner.getByLabel('Colour').selectOption({ label: 'Teal' });
    await owner.getByRole('checkbox', { name: 'Vaccines' }).check();
    await owner.getByRole('checkbox', { name: 'Waiting-room games' }).check();
    await press(owner, 'Save');
    await expect(owner.locator('#menu a', { hasText: 'Vaccines' })).toHaveCount(1);
  });
});
