import { phone, searchable } from '../src/common/arabic.js';
import { nameQuery, phoneStart } from '../src/families/search.js';
import { type Client, TestClinic } from './client.js';

const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');

describe('phase 2: families', () => {
  let clinic: TestClinic;
  let desk: Client;
  let nurse: Client;
  let doctor: Client;
  let made = 0;

  beforeAll(async () => {
    clinic = await TestClinic.open();
    [desk, nurse, doctor] = [await clinic.as('RECEPTION'), await clinic.as('NURSE'), await clinic.as('DOCTOR')];
  });
  afterAll(() => clinic.close());

  const family = (over: object = {}) => ({
    fullName: `طفل ${++made} التجربة`,
    birthDate: '2024-05-01',
    sex: 'MALE',
    evenIfRegistered: true,
    guardian: {
      relationship: 'MOTHER',
      person: { fullName: `أم ${made} التجربة`, phone: `0109000${String(made).padStart(4, '0')}` },
    },
    ...over,
  });
  const register = async (over: object = {}) => {
    const answer = await desk.post('/children', family(over));
    expect(answer.status).toBe(201);
    return (await desk.get(`/children/${answer.body.id}`)).body;
  };
  const upload = (client: Client, childId: number, bytes: Buffer, fields: Record<string, string> = {}) => {
    const mark = 'x-test-mark';
    const values = { kind: 'LAB', title: 'Blood test', ...fields };
    const body = Buffer.concat([
      ...Object.entries(values).map(([name, value]) =>
        Buffer.from(`--${mark}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`),
      ),
      Buffer.from(
        `--${mark}\r\nContent-Disposition: form-data; name="file"; filename="a.png"\r\nContent-Type: image/png\r\n\r\n`,
      ),
      bytes,
      Buffer.from(`\r\n--${mark}--\r\n`),
    ]);
    return client.send('POST', `/children/${childId}/files`, body, {
      'content-type': `multipart/form-data; boundary=${mark}`,
    });
  };

  it('P2-01 registers a child and guardian in one step, or neither', async () => {
    const child = await register();
    expect(child.guardians).toHaveLength(1);
    expect(child.guardians[0]).toMatchObject({
      primary: true,
      canConsent: true,
      phone: expect.stringMatching(/^\+20109000/),
    });

    const count = await clinic.database.child.count();
    const guardian = { relationship: 'MOTHER', person: { fullName: 'x', phone: 'not a phone' } };
    expect((await desk.post('/children', family({ guardian }))).body.fields).toEqual({ phone: 'not_a_phone' });
    expect(await clinic.database.child.count()).toBe(count);
  });

  it('P2-01 refuses a birth date in the future or too long ago', async () => {
    expect((await desk.post('/children', family({ birthDate: '2999-01-01' }))).body.fields).toEqual({
      birthDate: 'in_the_future',
    });
    expect((await desk.post('/children', family({ birthDate: '1990-01-01' }))).body.fields).toEqual({
      birthDate: 'too_old',
    });
    expect((await desk.post('/children', family({ birthDate: '2024-02-31' }))).body.fields).toHaveProperty('birthDate');
  });

  it('P2-02 links siblings to one guardian, and two guardians to one child', async () => {
    const first = await register();
    const guardianId = first.guardians[0].id;
    const second = await register({ guardian: { guardianId, relationship: 'MOTHER' } });
    expect(second.guardians[0].id).toBe(guardianId);

    const father = {
      relationship: 'FATHER',
      canConsent: false,
      person: { fullName: 'أب التجربة', phone: '01080000001' },
    };
    expect((await desk.post(`/children/${first.id}/guardians`, father)).status).toBe(201);
    expect((await desk.get(`/children/${first.id}`)).body.guardians).toHaveLength(2);
    expect((await desk.post(`/children/${first.id}/guardians`, { relationship: 'MOTHER', guardianId })).body.code).toBe(
      'already_exists',
    );

    const used = await desk.post(`/children/${first.id}/guardians`, father);
    expect(used).toMatchObject({
      status: 409,
      body: { code: 'phone_in_use', details: { guardian: { fullName: 'أب التجربة' } } },
    });
  });

  it('P2-03 changes the main guardian only to a linked one', async () => {
    const child = await register();
    const other = await register();
    const stranger = other.guardians[0].id;
    expect((await desk.patch(`/children/${child.id}/guardians/${stranger}`, { primary: true })).status).toBe(404);
    const { body } = await desk.post(`/children/${child.id}/guardians`, {
      guardianId: stranger,
      relationship: 'OTHER',
    });
    expect((await desk.patch(`/children/${child.id}/guardians/${body.id}`, { primary: true })).status).toBe(200);
    expect((await desk.send('DELETE', `/children/${child.id}/guardians/${stranger}`)).body.code).toBe(
      'is_primary_guardian',
    );
    expect((await desk.send('DELETE', `/children/${child.id}/guardians/${child.guardians[0].id}`)).status).toBe(204);
  });

  it('P2-04 warns before the same child is registered twice', async () => {
    const twin = { fullName: 'إياد سامي فؤاد', birthDate: '2023-03-03' };
    const child = await register(twin);
    const again = await desk.post('/children', family({ ...twin, fullName: 'اياد سامى', evenIfRegistered: false }));
    expect(again).toMatchObject({
      status: 409,
      body: { code: 'maybe_registered', details: { matches: [{ id: child.id }] } },
    });
    expect(
      (await desk.post('/children', family({ ...twin, fullName: 'زياد سامي فؤاد', evenIfRegistered: false }))).status,
    ).toBe(201);
    expect((await desk.post('/children', family(twin))).status).toBe(201);
  });

  it('P2-05 finds a child however the name, phone or number is typed', async () => {
    const guardian = { relationship: 'MOTHER', person: { fullName: 'فاطمة الزهراء', phone: '٠١٢ ٣٤٥٦ ٧٨٩٠' } };
    const child = await register({ fullName: 'أُسامة هُدى مُؤمن', guardian });
    const found = async (q: string) =>
      (await desk.get(`/children?size=100&q=${encodeURIComponent(q)}`)).body.map((row: { id: number }) => row.id);
    for (const q of [
      'اسامه',
      'أسامة هدي',
      'مومن اسام',
      'فاطمه الزهرا',
      '01234567890',
      '+20 123 456 7890',
      '0020123456',
      '٠١٢٣٤٥',
      String(child.id),
    ]) {
      expect([q, (await found(q)).includes(child.id)]).toEqual([q, true]);
    }
    for (const q of ['سامة', 'أسامة كريم', '01234567891', '%', '"+*', 'ا']) {
      expect([q, (await found(q)).includes(child.id)]).toEqual([q, false]);
    }
  });

  it('P2-05 turns typed text into safe search words', () => {
    expect(searchable('  مُحمّد   عَلِىّ ')).toBe('محمد علي');
    expect(nameQuery('+a "yasin" -(x) >omar')).toBe('+yasin* +omar*');
    expect(phone('010-1234-5678', '20')).toBe('+201012345678');
    expect(phone('12', '20')).toBeNull();
    expect(phoneStart('ياسين', '20')).toBeNull();
  });

  it('P2-05 pages through the list without repeating a child', async () => {
    const first = (await desk.get('/children?size=3')).body;
    const next = (await desk.get(`/children?size=3&before=${first[2].id}`)).body;
    expect(first).toHaveLength(3);
    expect(next[0].id).toBeLessThan(first[2].id);
  });

  it("P2-06 refuses to save over someone else's change", async () => {
    const child = await register();
    const save = (fullName: string) => desk.patch(`/children/${child.id}`, { fullName, version: child.version });
    const answers = await Promise.all([save('طفل أول'), save('طفل ثان')]);
    expect(answers.map(({ status }) => status).sort()).toEqual([200, 409]);
    const guardian = child.guardians[0];
    const move = (address: string) => desk.patch(`/guardians/${guardian.id}`, { address, version: guardian.version });
    expect((await move('1 st')).status).toBe(200);
    expect(await move('2 st')).toMatchObject({ status: 409, body: { code: 'changed_by_someone_else' } });
  });

  it('P2-07 archives and restores, and never deletes', async () => {
    const child = await register({ fullName: 'مؤرشف التجربة' });
    const listed = async (archived: boolean) =>
      (await desk.get(`/children?archived=${archived}&q=${encodeURIComponent('مؤرشف')}`)).body.length;
    expect((await desk.post(`/children/${child.id}/archive`, { archived: true, version: 0 })).status).toBe(200);
    expect([await listed(false), await listed(true)]).toEqual([0, 1]);
    expect((await desk.post(`/children/${child.id}/archive`, { archived: false, version: 1 })).status).toBe(200);
    expect([await listed(false), await listed(true)]).toEqual([1, 0]);
    expect((await desk.send('DELETE', `/children/${child.id}`)).status).toBe(404);
  });

  it('P2-08 records and withdraws consent, only from someone who may consent', async () => {
    const child = await register();
    const guardianId = child.guardians[0].id;
    const give = () => desk.post(`/children/${child.id}/consents`, { guardianId, purpose: 'REMINDERS' });
    const given = await give();
    expect(given.status).toBe(201);
    expect((await give()).body.code).toBe('already_given');
    expect((await desk.post(`/consents/${given.body.id}/withdraw`)).status).toBe(204);
    expect((await give()).status).toBe(201);
    const list = (await desk.get(`/children/${child.id}/consents`)).body;
    expect(list.map((row: { withdrawnAt: string | null }) => row.withdrawnAt === null)).toEqual([true, false]);
    expect(list[0].wordingVersion).toBe((await clinic.visitor().get('/consent-wording')).body.version);

    await desk.patch(`/children/${child.id}/guardians/${guardianId}`, { canConsent: false });
    expect((await desk.post(`/children/${child.id}/consents`, { guardianId, purpose: 'CARE_RECORD' })).body.code).toBe(
      'cannot_consent',
    );
    const stranger = (await register()).guardians[0].id;
    expect(
      (await desk.post(`/children/${child.id}/consents`, { guardianId: stranger, purpose: 'REMINDERS' })).status,
    ).toBe(404);
  });

  it('P2-09 stores only real pictures and PDFs within the size limit', async () => {
    const { id } = await register();
    const added = await upload(nurse, id, png);
    expect(added.status).toBe(201);
    const file = await nurse.get(`/files/${added.body.id}`);
    expect(file.headers).toMatchObject({ 'content-type': 'image/png', 'content-length': String(png.length) });
    expect(file.headers['content-security-policy']).toContain('sandbox');

    expect((await upload(nurse, id, Buffer.from('<script>alert(1)</script>'))).body.fields).toEqual({
      file: 'not_pdf_or_picture',
    });
    expect((await upload(nurse, id, Buffer.alloc(0))).body.fields).toEqual({ file: 'missing' });
    expect((await upload(nurse, id, png, { kind: 'NOTHING' })).body.fields).toHaveProperty('kind');
    expect((await upload(nurse, id, Buffer.concat([png, Buffer.alloc(10 * 1024 * 1024)]))).status).toBe(413);
    expect((await nurse.post(`/children/${id}/files`)).status).toBe(415);
    const stored = await clinic.database.attachment.findUniqueOrThrow({ where: { id: added.body.id } });
    expect(stored.path).not.toContain('a.png');
    await clinic.inDemo(async () => expect((await upload(nurse, id, png)).body.code).toBe('not_in_demo'));
  });

  it('P2-10 keeps medical files from reception', async () => {
    const { id } = await register();
    const lab = (await upload(doctor, id, png)).body.id;
    const paper = (await upload(desk, id, png, { kind: 'CONSENT', title: 'Signed consent' })).body.id;
    expect((await desk.get(`/files/${lab}`)).status).toBe(404);
    expect((await desk.post(`/files/${lab}/archive`)).status).toBe(404);
    expect((await desk.get(`/files/${paper}`)).status).toBe(200);
    expect((await desk.get(`/children/${id}/files`)).body.map((row: { id: number }) => row.id)).toEqual([paper]);
    expect((await doctor.get(`/children/${id}/files`)).body).toHaveLength(2);
    expect((await upload(desk, id, png, { kind: 'SCAN' })).status).toBe(403);
    expect((await doctor.post(`/files/${lab}/archive`)).status).toBe(204);
    expect((await doctor.get(`/files/${lab}`)).status).toBe(404);
  });

  it('P2-11 logs who opened a file, once per sitting', async () => {
    const { id } = await register();
    const file = (await upload(doctor, id, png)).body.id;
    await doctor.get(`/files/${file}`);
    await doctor.get(`/children/${id}`);
    await doctor.get(`/children/${id}`);
    const owner = await clinic.as('OWNER');
    const names = async (type: string, subject: number) =>
      (await owner.get(`/audit?type=${type}&id=${subject}`)).body
        .filter((row: { action: string }) => row.action === 'opened')
        .map((row: { actorName: string }) => row.actorName);
    expect(await names('Attachment', file)).toHaveLength(1);
    expect(new Set(await names('Child', id)).size).toBe(2);
    expect(await names('Child', id)).toHaveLength(2);
  });

  it('P2-12 adds allergies, ends them with a reason, or marks none known', async () => {
    const { id } = await register();
    expect((await nurse.get(`/children/${id}/allergies`)).body).toEqual({ reviewedAt: null, allergies: [] });
    expect((await nurse.post(`/children/${id}/allergies/reviewed`)).status).toBe(204);
    expect((await nurse.get(`/children/${id}/allergies`)).body.reviewedAt).not.toBeNull();

    const { families } = (await nurse.get('/allergy-choices')).body;
    const added = await nurse.post(`/children/${id}/allergies`, {
      substance: 'Penicillin',
      familyId: families[0].id,
      severity: 'SEVERE',
    });
    expect((await doctor.post(`/allergies/${added.body.id}/end`, { reason: '' })).body.fields).toHaveProperty('reason');
    expect((await doctor.post(`/allergies/${added.body.id}/end`, { reason: 'Tested, not allergic' })).status).toBe(204);
    expect((await doctor.post(`/allergies/${added.body.id}/end`, { reason: 'again' })).body.code).toBe('already_ended');
    expect((await nurse.get(`/children/${id}/allergies`)).body.allergies[0].endedReason).toBe('Tested, not allergic');
  });

  it('P2-13 lets each role change only what it may', async () => {
    const child = await register();
    expect((await nurse.patch(`/children/${child.id}`, { fullName: 'x', version: 0 })).status).toBe(403);
    expect((await doctor.post('/children', family())).status).toBe(403);
    expect((await desk.get(`/children/${child.id}/allergies`)).status).toBe(403);
    expect(child.health).toBeUndefined();
    const health = { chronicConditions: 'Asthma', currentMedicines: null, version: child.version };
    expect((await desk.patch(`/children/${child.id}/health`, health)).status).toBe(403);
    expect((await nurse.patch(`/children/${child.id}/health`, health)).status).toBe(200);
    expect((await doctor.get(`/children/${child.id}`)).body.health).toMatchObject({ chronicConditions: 'Asthma' });
  });
});
