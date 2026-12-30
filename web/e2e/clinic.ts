import { expect, test as base, type Browser, type Page } from '@playwright/test';

export type Role = 'OWNER' | 'MANAGER' | 'DOCTOR' | 'NURSE' | 'RECEPTION';
export type Who = Role | 'PARENT' | 'VISITOR' | 'GATE';

/** Every page, and who opens it. The numbers belong to the invented clinic. */
export const pages: Record<Who, string[]> = {
  VISITOR: [
    '/sign-in',
    '/parent/sign-in',
    '/queue',
    '/play',
    '/play/pairs',
    '/verify/00000000-0000-4000-8000-000000000000',
  ],
  OWNER: [
    '/dashboard',
    '/dashboard/doctors',
    '/dashboard/owed',
    '/dashboard/team',
    '/dashboard/predictions',
    '/today',
    '/patients',
    '/patients/1',
    '/patients/1/visits',
    '/patients/1/health',
    '/patients/4/vaccines',
    '/patients/4/growth',
    '/patients/1/history',
    '/patients/1/files',
    '/visits/1',
    '/vaccines',
    '/vaccines/stock',
    '/vaccines/schedule',
    '/warnings',
    '/medicines',
    '/medicines/rules',
    '/medicines/pairs',
    '/medicines/mine',
    '/money',
    '/money/report',
    '/money/ledger',
    '/messages',
    '/staff',
    '/setup',
    '/setup/departments',
    '/setup/questions',
    '/setup/positions',
    '/settings',
    '/log',
    '/account',
    '/print/receipt/1',
    '/print/prescription/1',
    '/print/vaccines/4',
  ],
  MANAGER: ['/dashboard', '/money', '/staff', '/settings'],
  DOCTOR: ['/today', '/patients/1/health', '/visits/1'],
  NURSE: ['/today', '/vaccines/stock', '/warnings'],
  RECEPTION: ['/today', '/patients', '/money'],
  PARENT: ['/parent', '/parent/patients/1'],
  GATE: ['/gate'],
};

export const password = process.env.DUMMY_PASSWORD ?? '';
/** Everyone signs in once, in setup.ts, and each window starts from what that left. */
export const stateOf = (who: Who) => `/tmp/signed-in-${who}.json`;

/** A new browser window, already signed in, with the tour out of the way. */
export async function open(browser: Browser, who: Who, language: 'ar' | 'en' = 'en'): Promise<Page> {
  const context = await browser.newContext(who === 'VISITOR' ? {} : { storageState: stateOf(who) });
  await context.addInitScript((chosen) => {
    localStorage.setItem('clinic-tour-seen', '1');
    if (!localStorage.getItem('clinic-language')) localStorage.setItem('clinic-language', chosen);
  }, language);
  return context.newPage();
}

/** Closes a test's windows when it ends. Left open, they fill the memory until every page stalls. */
export const test = base.extend<{ tidy: void }>({
  tidy: [
    async ({ browser }, use) => {
      await use();
      await Promise.all(browser.contexts().map((context) => context.close()));
    },
    { auto: true },
  ],
});

/** Waits until the page has its heading and nothing is still loading. */
export async function ready(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await expect(page.locator('h1')).toBeVisible();
  await expect(page.getByText(/^(Loading…|جارٍ التحميل…)$/)).toHaveCount(0);
}
