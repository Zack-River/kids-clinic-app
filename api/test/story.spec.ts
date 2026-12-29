import { type Client, TestClinic } from './client.js';

/**
 * One family's visit through every part of the system, in order.
 * Each phase adds its step, so a later phase that breaks an earlier one fails here.
 */
describe('the whole story', () => {
  let clinic: TestClinic;
  let owner: Client;
  let reception: Client;
  let nurse: Client;
  let childId: number;
  let guardianId: number;

  beforeAll(async () => {
    clinic = await TestClinic.open();
  });
  afterAll(() => clinic.close());

  it('phase 1: the owner opens the clinic and adds a receptionist', async () => {
    owner = await clinic.as('OWNER');
    await owner.patch('/clinic/settings', { clinic_name: 'Story Clinic', visit_fee: 300 });
    const added = await owner.post('/staff', { role: 'RECEPTION', name: 'Story Desk', username: 'story.desk' });
    reception = clinic.visitor('10.9.0.1');
    await reception.post('/auth/sign-in', { username: 'story.desk', password: added.body.password });
    await reception.post('/auth/password', { current: added.body.password, next: 'orange river stone' });
    expect((await reception.get('/auth/me')).body).toMatchObject({ role: 'RECEPTION', mustChangePassword: false });
  });

  it('phase 2: reception registers a family with its consent, and the nurse notes an allergy', async () => {
    const guardian = { relationship: 'MOTHER', person: { fullName: 'Story Mother', phone: '01011112222' } };
    const child = { fullName: 'Story Child', birthDate: '2024-06-01', sex: 'FEMALE', guardian };
    childId = (await reception.post('/children', child)).body.id;
    guardianId = (await reception.get(`/children/${childId}`)).body.guardians[0].id;
    for (const purpose of ['CARE_RECORD', 'REMINDERS']) {
      expect((await reception.post(`/children/${childId}/consents`, { guardianId, purpose })).status).toBe(201);
    }
    nurse = await clinic.as('NURSE');
    const { families } = (await nurse.get('/allergy-choices')).body;
    await nurse.post(`/children/${childId}/allergies`, { substance: 'Penicillin', familyId: families[0].id });
    expect((await owner.get(`/audit?type=Child&id=${childId}`)).body.length).toBeGreaterThan(4);
  });
});
