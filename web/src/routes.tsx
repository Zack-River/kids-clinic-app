import type { ReactNode } from 'react';
import { createBrowserRouter, Navigate, Outlet } from 'react-router';
import { Allowed, StaffOnly, useCan } from './lib/session.tsx';
import type { Permission } from './lib/types.ts';
import { AccountPage } from './pages/account.tsx';
import { AuditPage } from './pages/audit.tsx';
import { ChildPage } from './pages/child.tsx';
import { ChildFiles } from './pages/child-files.tsx';
import { ChildGrowth } from './pages/child-growth.tsx';
import { ChildHealth } from './pages/child-health.tsx';
import { ChildHistory } from './pages/child-history.tsx';
import { ChildOverview } from './pages/child-overview.tsx';
import { ChildVaccines } from './pages/child-vaccines.tsx';
import { ChildVisits } from './pages/child-visits.tsx';
import { ChildrenPage } from './pages/children.tsx';
import { DashboardPage } from './pages/dashboard.tsx';
import { GatePage } from './pages/gate.tsx';
import { MedicinesPage } from './pages/medicines.tsx';
import { MessagesPage } from './pages/messages.tsx';
import { MoneyPage } from './pages/money.tsx';
import { QueuePage } from './pages/queue.tsx';
import { SettingsPage } from './pages/settings.tsx';
import { SignInPage } from './pages/sign-in.tsx';
import { StaffPage } from './pages/staff.tsx';
import { TodayPage } from './pages/today.tsx';
import { TurnPage } from './pages/turn.tsx';
import { VaccinesPage } from './pages/vaccines.tsx';
import { VerifyPage } from './pages/verify.tsx';
import { VisitPage } from './pages/visit.tsx';
import { WarningsPage } from './pages/warnings.tsx';
import { PlayPage } from './play/page.tsx';
import { ParentArrive } from './portal/arrive.tsx';
import { ParentChildPage } from './portal/child.tsx';
import { ParentHome } from './portal/home.tsx';
import { ParentShell } from './portal/shell.tsx';
import { ParentSignIn } from './portal/sign-in.tsx';
import { PrintPrescription } from './print/prescription.tsx';
import { PrintReceipt } from './print/receipt.tsx';
import { PrintVaccines } from './print/vaccines.tsx';
import { Shell } from './shell.tsx';

/** The owner starts from the numbers, everyone else from today's visits. */
const Home = () => <Navigate to={useCan()('report.read') ? '/dashboard' : '/today'} replace />;
const only = (to: Permission | Permission[], page: ReactNode) => <Allowed to={[to].flat()}>{page}</Allowed>;

export const router = createBrowserRouter([
  { path: 'sign-in', element: <SignInPage /> },
  { path: 'queue', element: <QueuePage /> },
  { path: 'gate', element: <GatePage /> },
  { path: 'turn/:key', element: <TurnPage /> },
  { path: 'play/:tab?', element: <PlayPage /> },
  { path: 'verify/:code', element: <VerifyPage /> },
  { path: 'parent/sign-in', element: <ParentSignIn /> },
  {
    path: 'parent',
    element: <ParentShell />,
    children: [
      { index: true, element: <ParentHome /> },
      { path: 'children/:id', element: <ParentChildPage /> },
      { path: 'arrive/:code', element: <ParentArrive /> },
    ],
  },
  {
    path: 'print',
    element: (
      <StaffOnly>
        <Outlet />
      </StaffOnly>
    ),
    children: [
      { path: 'receipt/:id', element: only('money.take', <PrintReceipt />) },
      { path: 'prescription/:id', element: only('medical', <PrintPrescription />) },
      { path: 'vaccines/:id', element: only('vaccine.read', <PrintVaccines />) },
    ],
  },
  {
    element: (
      <StaffOnly>
        <Shell />
      </StaffOnly>
    ),
    children: [
      { index: true, element: <Home /> },
      { path: 'dashboard/:tab?', element: only('report.read', <DashboardPage />) },
      { path: 'today', element: only('visit.read', <TodayPage />) },
      { path: 'visits/:id', element: only('visit.read', <VisitPage />) },
      { path: 'children', element: only('family.read', <ChildrenPage />) },
      {
        path: 'children/:id',
        element: only('family.read', <ChildPage />),
        children: [
          { index: true, element: <ChildOverview /> },
          { path: 'visits', element: <ChildVisits /> },
          { path: 'health', element: only('allergy', <ChildHealth />) },
          { path: 'vaccines', element: only('vaccine.read', <ChildVaccines />) },
          { path: 'growth', element: only('measure', <ChildGrowth />) },
          { path: 'history', element: only('medical', <ChildHistory />) },
          { path: 'files', element: <ChildFiles /> },
        ],
      },
      { path: 'vaccines/:tab?', element: only('vaccine.read', <VaccinesPage />) },
      { path: 'warnings', element: only(['measure', 'medical', 'stock.write'], <WarningsPage />) },
      { path: 'medicines/:tab?', element: only('catalogue.write', <MedicinesPage />) },
      { path: 'money/:tab?', element: only('money.take', <MoneyPage />) },
      { path: 'messages', element: only('message.read', <MessagesPage />) },
      { path: 'staff', element: only('staff.manage', <StaffPage />) },
      { path: 'settings', element: only('settings.manage', <SettingsPage />) },
      { path: 'log', element: only('audit.read', <AuditPage />) },
      { path: 'account', element: <AccountPage /> },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
]);
