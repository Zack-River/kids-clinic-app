import type { ReactNode } from 'react';
import { createBrowserRouter, Navigate, Outlet } from 'react-router';
import { Allowed, StaffOnly, useCan } from './lib/session.tsx';
import type { Permission } from './lib/types.ts';
import { AccountPage } from './pages/account.tsx';
import { AuditPage } from './pages/audit.tsx';
import { care, PatientPage } from './pages/patient.tsx';
import { PatientFiles } from './pages/patient-files.tsx';
import { PatientGrowth } from './pages/patient-growth.tsx';
import { PatientHealth } from './pages/patient-health.tsx';
import { PatientHistory } from './pages/patient-history.tsx';
import { PatientOverview } from './pages/patient-overview.tsx';
import { PatientVaccines } from './pages/patient-vaccines.tsx';
import { PatientVisits } from './pages/patient-visits.tsx';
import { PatientsPage } from './pages/patients.tsx';
import { PatientCare } from './pages/patient-care.tsx';
import { BedsPage } from './pages/beds.tsx';
import { BedHistoryPage, DiseaseCasePage } from './pages/diseases.tsx';
import { RoomPage } from './pages/room.tsx';
import { BillPage, BillsPage } from './pages/bills.tsx';
import { CasePage, EmergencyPage } from './pages/emergency.tsx';
import { SetupPage } from './pages/setup.tsx';
import { StayPage } from './pages/stay.tsx';
import { SurgeriesPage } from './pages/surgeries.tsx';
import { SurgeryPage } from './pages/surgery.tsx';
import { TestsPage } from './pages/tests.tsx';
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
import { ParentPatientPage } from './portal/patient.tsx';
import { ParentHome } from './portal/home.tsx';
import { ParentShell } from './portal/shell.tsx';
import { ParentSignIn } from './portal/sign-in.tsx';
import { PrintBill } from './print/bill.tsx';
import { PrintPrescription } from './print/prescription.tsx';
import { PrintReceipt } from './print/receipt.tsx';
import { PrintVaccines } from './print/vaccines.tsx';
import { Shell } from './shell.tsx';
import { Broken } from './ui/broken.tsx';

/** The owner starts from the numbers, everyone else from today's visits. */
const Home = () => <Navigate to={useCan()('report.read') ? '/dashboard' : '/today'} replace />;
const only = (to: Permission | Permission[], page: ReactNode) => <Allowed to={[to].flat()}>{page}</Allowed>;

export const router = createBrowserRouter([
  {
    errorElement: <Broken />,
    children: [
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
          { path: 'patients/:id', element: <ParentPatientPage /> },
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
          { path: 'bill/:id', element: only('bill.write', <PrintBill />) },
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
          { path: 'patients', element: only('family.read', <PatientsPage />) },
          {
            path: 'patients/:id',
            element: only('family.read', <PatientPage />),
            children: [
              { index: true, element: <PatientOverview /> },
              { path: 'visits', element: <PatientVisits /> },
              { path: 'health', element: only('allergy', <PatientHealth />) },
              { path: 'vaccines', element: only('vaccine.read', <PatientVaccines />) },
              { path: 'growth', element: only('measure', <PatientGrowth />) },
              { path: 'history', element: only('medical', <PatientHistory />) },
              { path: 'files', element: <PatientFiles /> },
              { path: 'care', element: only(care, <PatientCare />) },
            ],
          },
          { path: 'emergency/:tab?', element: only('er.arrive', <EmergencyPage />) },
          { path: 'emergency/case/:id', element: only('er.care', <CasePage />) },
          { path: 'beds/:tab?', element: only('bed.read', <BedsPage />) },
          { path: 'beds/room/:id', element: only('bed.read', <RoomPage />) },
          { path: 'beds/bed/:id', element: only('ward', <BedHistoryPage />) },
          { path: 'beds/case/:id', element: only('ward', <DiseaseCasePage />) },
          { path: 'stays/:id', element: only('bed.read', <StayPage />) },
          { path: 'surgery/:tab?', element: only('surgery.read', <SurgeriesPage />) },
          { path: 'surgeries/:id', element: only('surgery.read', <SurgeryPage />) },
          { path: 'tests/:tab?', element: only('test.read', <TestsPage />) },
          { path: 'bills/:tab?', element: only('bill.write', <BillsPage />) },
          { path: 'bill/:id', element: only('bill.write', <BillPage />) },
          { path: 'vaccines/:tab?', element: only('vaccine.read', <VaccinesPage />) },
          { path: 'warnings', element: only(['measure', 'medical', 'stock.write'], <WarningsPage />) },
          { path: 'medicines/:tab?', element: only('catalogue.write', <MedicinesPage />) },
          { path: 'money/:tab?', element: only('money.take', <MoneyPage />) },
          { path: 'messages', element: only('message.read', <MessagesPage />) },
          { path: 'staff', element: only('staff.manage', <StaffPage />) },
          { path: 'setup/:tab?', element: only('settings.manage', <SetupPage />) },
          { path: 'settings', element: only('settings.manage', <SettingsPage />) },
          { path: 'log', element: only('audit.read', <AuditPage />) },
          { path: 'account', element: <AccountPage /> },
          { path: '*', element: <Navigate to="/" replace /> },
        ],
      },
    ],
  },
]);
