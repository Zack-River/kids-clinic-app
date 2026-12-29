import { type Client, TestClinic } from './client.js';

/**
 * One family's visit through every part of the system, in order.
 * Each phase adds its step, so a later phase that breaks an earlier one fails here.
 */
describe('the whole story', () => {
  let clinic: TestClinic;
  let owner: Client;
  let reception: Client;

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
});
