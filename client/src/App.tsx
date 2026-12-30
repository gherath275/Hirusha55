import type { ReactElement } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { Toaster } from './components/ui';
import { AdminShell, PlayerShell, PublicShell } from './layouts';
import { ForgotPasswordPage, LoginPage, RegisterPage, ResetPasswordPage } from './pages/AuthPages';
import {
  AboutPage,
  HomePage,
  NotFoundPage,
  PublicEventDetailPage,
  PublicEventsPage,
  PublicFeedPage,
  PublicListsPage,
  PublicSupportPage,
} from './pages/PublicPages';
import {
  PlayerAccountPage,
  PlayerEventsPage,
  PlayerFeedPage,
  PlayerGuildPage,
  PlayerHome,
  PlayerListsPage,
  PlayerNotificationsPage,
  PlayerSoloPage,
  PlayerSupportPage,
  PlayerTeamPage,
} from './pages/PlayerPages';
import { AdminGateway } from './pages/admin/AdminAuth';
import { AdminAdminsPage, AdminLogsPage, AdminOverviewPage, AdminRequestsPage, AdminResetsPage, AdminSettingsPage, AdminSupportPage } from './pages/admin/AdminMasterPages';
import { AdminControlPage, AdminGuildsPage, AdminPlayersPage, AdminSoloPage, AdminTeamsPage } from './pages/admin/AdminOpsPages';
import { AdminCommentsPage, AdminEventsPage, AdminNotificationsPage, AdminPostsPage } from './pages/admin/AdminContentPages';

type AdminRouteDef = { path?: string; element: ReactElement };

const ADMIN_ROUTES: AdminRouteDef[] = [
  { element: <AdminOverviewPage /> },
  { path: 'requests', element: <AdminRequestsPage /> },
  { path: 'admins', element: <AdminAdminsPage /> },
  { path: 'control', element: <AdminControlPage /> },
  { path: 'players', element: <AdminPlayersPage /> },
  { path: 'solo', element: <AdminSoloPage /> },
  { path: 'teams', element: <AdminTeamsPage /> },
  { path: 'guilds', element: <AdminGuildsPage /> },
  { path: 'events', element: <AdminEventsPage /> },
  { path: 'posts', element: <AdminPostsPage /> },
  { path: 'comments', element: <AdminCommentsPage /> },
  { path: 'notifications', element: <AdminNotificationsPage /> },
  { path: 'resets', element: <AdminResetsPage /> },
  { path: 'support', element: <AdminSupportPage /> },
  { path: 'logs', element: <AdminLogsPage /> },
  { path: 'settings', element: <AdminSettingsPage /> },
];

function adminChildren() {
  return ADMIN_ROUTES.map((route) =>
    route.path ? (
      <Route key={route.path} path={route.path} element={route.element} />
    ) : (
      <Route key="index" index element={route.element} />
    ),
  );
}

export default function App() {
  return (
    <>
      <Toaster />
      <Routes>
        {/* Public site & player auth */}
        <Route element={<PublicShell />}>
          <Route path="/" element={<HomePage />} />
          <Route path="/events" element={<PublicEventsPage />} />
          <Route path="/events/:id" element={<PublicEventDetailPage />} />
          <Route path="/posts" element={<PublicFeedPage />} />
          <Route path="/lists" element={<PublicListsPage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/support" element={<PublicSupportPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
        </Route>

        {/* Player dashboard */}
        <Route path="/dashboard" element={<PlayerShell />}>
          <Route index element={<PlayerHome />} />
          <Route path="events" element={<PlayerEventsPage />} />
          <Route path="solo" element={<PlayerSoloPage />} />
          <Route path="duo" element={<PlayerTeamPage kind="DUO" />} />
          <Route path="squad" element={<PlayerTeamPage kind="SQUAD" />} />
          <Route path="guild" element={<PlayerGuildPage />} />
          <Route path="lists" element={<PlayerListsPage />} />
          <Route path="account" element={<PlayerAccountPage />} />
          <Route path="notifications" element={<PlayerNotificationsPage />} />
          <Route path="posts" element={<PlayerFeedPage />} />
          <Route path="support" element={<PlayerSupportPage />} />
        </Route>

        {/* Unified Admin Dashboard: one entry point, two administrator pages */}
        <Route path="/admin" element={<AdminGateway />} />
        <Route path="/admin/hiru" element={<AdminShell panel="MASTER" />}>
          {adminChildren()}
        </Route>
        <Route path="/admin/yt" element={<AdminShell panel="SUB" />}>
          {adminChildren()}
        </Route>

        <Route path="/home" element={<Navigate to="/" replace />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </>
  );
}
