import { type APIRequestContext, expect } from '@playwright/test';
import { open, type Role, test } from '../clinic.ts';
import { fitsEverySize, looksRight } from '../looks.ts';

/** The pages of a hospital, for whoever opens them. The numbers of the records are looked up. */
async function pagesOf(role: Role, request: APIRequestContext): Promise<string[]> {
  const read = async (path: string) => (await request.get(`/api${path}`)).json();
  const rooms = async () => (await read('/beds')).flatMap((ward: { rooms: { id: number }[] }) => ward.rooms);
  if (role === 'OWNER') {
    const [[surgery], [bill]] = [await read('/surgeries?status=REQUESTED'), await read('/bills?status=ISSUED')];
    const tabs = 'departments services questions positions rooms theatres procedures equipment tests diseases insurers';
    return [
      '/setup',
      ...tabs.split(' ').map((tab) => `/setup/${tab}`),
      '/beds',
      ...(await rooms()).slice(0, 2).map(({ id }: { id: number }) => `/beds/room/${id}`),
      '/beds/timeline',
      '/beds/waiting',
      '/beds/outlook',
      '/surgery',
      '/surgery/plan',
      '/surgery/use',
      `/surgeries/${surgery.id}`,
      '/bills',
      '/bills/issued',
      '/bills/claims',
      `/bill/${bill.id}`,
      `/print/bill/${bill.id}`,
      `/patients/${bill.patient.id}`,
      `/patients/${bill.patient.id}/care`,
      '/today',
      '/staff',
      '/dashboard',
    ];
  }
  if (role === 'RECEPTION') return ['/emergency', '/beds', '/patients'];
  const [stay] = await read('/admissions?status=ADMITTED');
  const { cases } = await read('/ward/diseases');
  if (role === 'NURSE')
    return [
      '/beds/diseases',
      `/beds/bed/${cases[0].bed.id}`,
      `/beds/case/${cases[0].id}`,
      '/beds/work',
      '/tests',
      '/emergency',
      `/stays/${stay.id}`,
    ];
  const { waiting } = await read('/emergency');
  return [
    `/stays/${stay.id}`,
    `/patients/${stay.patient.id}/care`,
    '/emergency/quality',
    `/emergency/case/${waiting[0].id}`,
    '/tests/imaging',
    '/tests/unread',
  ];
}

for (const role of ['OWNER', 'RECEPTION', 'NURSE', 'DOCTOR'] as const) {
  test(`P16-01 each hospital page of ${role} is accessible, has one heading and fits`, async ({ browser }) => {
    test.setTimeout(240_000);
    const page = await open(browser, role, 'ar');
    const faults: string[] = [];
    page.on('pageerror', (error) => faults.push(`${page.url()}: ${error.message}`));
    page.on('response', (answer) => {
      if ([404, 405].includes(answer.status()) && answer.url().includes('/api/') && !answer.url().includes('/verify/'))
        faults.push(`${page.url()}: ${answer.url()} is missing`);
    });
    for (const path of await pagesOf(role, page.request)) await looksRight(page, path);
    expect(faults).toEqual([]);
  });
  for (const language of ['ar', 'en'] as const) {
    test(`P16-02 the hospital pages of ${role} fit every size in ${language}`, async ({ browser }) => {
      test.setTimeout(400_000);
      const page = await open(browser, role, language);
      for (const path of await pagesOf(role, page.request)) await fitsEverySize(page, path);
    });
  }
}
