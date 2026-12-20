import { PageLoading } from './components/common/Spinner.jsx';
import { lazy, Suspense, useEffect, useLayoutEffect, useState } from "react";

import { ProtectedRoute } from "./components/layout/ProtectedRoute.jsx";
import { AuthProvider, useAuth } from "./context/AuthContext.jsx";
import { CondominiumInformationProvider } from './context/CondominiumInformationContext.jsx';
import { ResidentNotificationProvider } from "./context/ResidentNotificationContext.jsx";
import { GuardCollectionsProvider } from './context/GuardCollectionsContext.jsx';
import { AccountsPage } from "./pages/AccountsPage.jsx";
import { AuditTrailPage } from "./pages/AuditTrailPage.jsx";
import { DashboardPage } from "./pages/DashboardPage.jsx";
import { preloadQuickActionArt } from "./components/landing/ParcelQuickActionArt.jsx";
import { LoginPage } from "./pages/LoginPage.jsx";
import { HelpContactPage } from "./pages/HelpContactPage.jsx";
import { ParcelManagementPage } from "./pages/ParcelManagementPage.jsx";
import { ParcelRegistrationPage } from "./pages/ParcelRegistrationPage.jsx";
import { ParcelLensPage } from "./pages/ParcelLensPage.jsx";
import { ProfilePage } from "./pages/ProfilePage.jsx";
import { PrivacyNoticePage } from "./pages/PrivacyNoticePage.jsx";
import { TermsOfUsePage } from "./pages/TermsOfUsePage.jsx";
import { SettingsPage } from "./pages/SettingsPage.jsx";
import { GuardVerifyCollectionPage } from "./pages/GuardVerifyCollectionPage.jsx";
import { ResidentCollectionPage } from "./pages/ResidentCollectionPage.jsx";
import { ResidentChatbot } from "./components/chatbot/ResidentChatbot.jsx";
import { ResidentDisputeDetailPage } from "./pages/ResidentDisputeDetailPage.jsx";
import { ResidentDisputesPage } from "./pages/ResidentDisputesPage.jsx";
import { StaffDisputesPage } from "./pages/StaffDisputesPage.jsx";
import { ResidentNotificationsPage } from "./pages/ResidentNotificationsPage.jsx";
import { RaiseDisputePage } from "./pages/RaiseDisputePage.jsx";
import { ActivateAccountPage, ResetPasswordPage, VerifyEmailChangePage } from "./pages/ResetPasswordPage.jsx";
import { getCurrentPath, replaceNavigate } from "./utils/navigation.js";
import { landingPathForRole } from "./utils/roleLanding.js";
import { signInDestination } from './utils/securityAlerts.js';
import { installNativeModalDismissal } from './utils/modalBehavior.js';

const LandingPage = lazy(() => import("./pages/LandingPage.jsx"));

const APP_PATHS = new Set([
  "/",
  "/explore",
  "/login",
  "/forgot-password",
  "/reset-password",
  "/activate",
  "/verify-email-change",
  "/profile",
  "/privacy",
  "/terms",
  "/help",
  "/accounts",
  "/audit-logs",
  "/dashboard",
  "/parcels",
  "/parcels/new",
  "/parcel-rooms",
  "/settings",
  "/parcel-lens",
  "/parcel-collection",
  "/notifications",
  "/chatbot",
  "/issues",
  "/issues/new",
  "/verify-collection"
]);

const DISPUTE_DETAIL_PATH = /^\/issues\/([0-9a-f-]{36})$/i;

function isKnownAppPath(path) {
  return APP_PATHS.has(path) || DISPUTE_DETAIL_PATH.test(path);
}

function PublicAuthRoute({ children, allowSignedIn = false }) {
  const { token, user, isCheckingSession } = useAuth();

  useEffect(() => {
    if (!allowSignedIn && !isCheckingSession && token && user) {
      replaceNavigate(signInDestination(user.role, window.location.search));
    }
  }, [allowSignedIn, token, user, isCheckingSession]);

  if (!allowSignedIn && isCheckingSession) {
    return <PageLoading label="Checking session" />;
  }

  if (!allowSignedIn && token && user) {
    return null;
  }

  return children;
}

function Router() {
  const canonicalPath = value => value === '/analytics' ? '/dashboard'
    : value.replace(/^\/disputes(?=\/|$)/, '/issues').replace(/^\/(?:parcel-trace(?:-[23])?|parcels\/photo-search)\/?$/, '/parcel-lens');
  const [currentPath, setPath] = useState(getCurrentPath());
  const path = canonicalPath(currentPath);
  const { token, user, isCheckingSession } = useAuth();

  // Start loading the guard dashboard's 3D artwork early (login screen or guard session), so it shows without a placeholder.
  useEffect(() => {
    if (isCheckingSession || (user && user.role !== 'GUARD')) return undefined;
    const start = () => { preloadQuickActionArt().catch(() => {}); };
    if (user) { start(); return undefined; }
    const idle = window.requestIdleCallback ? window.requestIdleCallback(start, { timeout: 2000 }) : window.setTimeout(start, 800);
    return () => (window.cancelIdleCallback ? window.cancelIdleCallback(idle) : window.clearTimeout(idle));
  }, [isCheckingSession, user]);

  useLayoutEffect(() => {
    function handleRouteChange() {
      const beforeChange = new CustomEvent('parcel-nexus:before-route-change', { cancelable: true });
      if (!window.dispatchEvent(beforeChange)) return;
      setPath(getCurrentPath());
    }

    window.addEventListener("popstate", handleRouteChange);
    return () => window.removeEventListener("popstate", handleRouteChange);
  }, []);

  useEffect(() => {
    if (path === '/chatbot' && !isCheckingSession && user?.role === 'RESIDENT') replaceNavigate('/dashboard?chatbot=open');
  }, [path, isCheckingSession, user?.role]);

  useEffect(() => {
    if (currentPath !== path) replaceNavigate(path + window.location.search + window.location.hash);
  }, [currentPath, path]);

  useEffect(() => {
    if (path === "/" && !isCheckingSession && token && user) {
      replaceNavigate(landingPathForRole(user.role));
    }
  }, [path, token, user, isCheckingSession]);

  useEffect(() => {
    if (!isKnownAppPath(path) && !isCheckingSession) {
      replaceNavigate(token && user ? landingPathForRole(user.role) : "/login");
    }
  }, [path, token, user, isCheckingSession]);

  useEffect(() => {
    if (path === "/dashboard" && !isCheckingSession && token && user?.role === "SUPER_ADMIN") {
      replaceNavigate('/accounts' + window.location.search + window.location.hash);
    }
  }, [path, token, user, isCheckingSession]);

  const personalSettingsRoute = (path === '/profile' && ['SUPER_ADMIN', 'ADMIN', 'RESIDENT', 'GUARD'].includes(user?.role))
    || (path === '/settings' && ['SUPER_ADMIN', 'RESIDENT', 'GUARD'].includes(user?.role));
  const personalSettingsHome = user?.role === 'SUPER_ADMIN' ? '/accounts' : '/dashboard';
  useEffect(() => {
    if (personalSettingsRoute && !isCheckingSession) replaceNavigate(`${personalSettingsHome}?account_settings=profile`);
  }, [personalSettingsRoute, personalSettingsHome, isCheckingSession]);

  if (personalSettingsRoute) return <ProtectedRoute>{user?.role === 'SUPER_ADMIN' ? <AccountsPage /> : <DashboardPage />}</ProtectedRoute>;
  if (path === '/dashboard' && !isCheckingSession && user?.role === 'SUPER_ADMIN') return null;

  if (path === "/explore" || (path === "/" && !isCheckingSession && !(token && user))) {
    return <Suspense fallback={<PageLoading label="Opening Parcel Nexus" />}><LandingPage /></Suspense>;
  }

  if (path === "/privacy") return <PrivacyNoticePage />;
  if (path === "/terms") return <TermsOfUsePage />;
  if (path === "/help") return <HelpContactPage />;

  if (path === "/login" || path === "/forgot-password") {
    const resetPassword = path === "/forgot-password";
    const afterActivation = new URLSearchParams(window.location.search).get("from") === "activation";
    return (
      <PublicAuthRoute allowSignedIn={resetPassword || afterActivation}>
        <LoginPage resetPassword={resetPassword} />
      </PublicAuthRoute>
    );
  }

  if (path === "/reset-password") {
    return <ResetPasswordPage />;
  }

  if (path === "/activate") {
    return <ActivateAccountPage />;
  }

  if (path === "/verify-email-change") {
    return <VerifyEmailChangePage />;
  }

  if (path === "/profile") {
    return (
      <ProtectedRoute>
        <ProfilePage />
      </ProtectedRoute>
    );
  }

  if (path === "/accounts") {
    return (
      <ProtectedRoute>
        <AccountsPage />
      </ProtectedRoute>
    );
  }

  if (path === "/audit-logs") {
    return (
      <ProtectedRoute allowedRoles={["SUPER_ADMIN", "ADMIN", "GUARD"]}>
        <AuditTrailPage />
      </ProtectedRoute>
    );
  }

  if (path === "/settings" || path === "/parcel-rooms") {
    return <ProtectedRoute allowedRoles={path === '/parcel-rooms' ? ['ADMIN'] : ['ADMIN', 'RESIDENT', 'GUARD']}><SettingsPage key={path} initialTab={path === '/parcel-rooms' ? 'rooms' : undefined} /></ProtectedRoute>;
  }

  if (path === "/parcel-lens") {
    return <ProtectedRoute allowedRoles={["ADMIN", "GUARD"]}><ParcelLensPage /></ProtectedRoute>;
  }

  if (path === "/dashboard") {
    return (
      <ProtectedRoute>
        <DashboardPage />
      </ProtectedRoute>
    );
  }

  if (path === "/parcels") {
    return (
      <ProtectedRoute>
        <ParcelManagementPage />
      </ProtectedRoute>
    );
  }

  if (path === "/parcels/new") {
    return (
      <ProtectedRoute>
        <ParcelRegistrationPage />
      </ProtectedRoute>
    );
  }

  if (path === "/parcel-collection") {
    return (
      <ProtectedRoute allowedRoles={["RESIDENT"]}>
        <ResidentCollectionPage />
      </ProtectedRoute>
    );
  }

  if (path === "/notifications") {
    return (
      <ProtectedRoute allowedRoles={["SUPER_ADMIN", "ADMIN", "GUARD", "RESIDENT"]}>
        <ResidentNotificationsPage />
      </ProtectedRoute>
    );
  }

  if (path === "/chatbot") {
    return (
      <ProtectedRoute allowedRoles={["RESIDENT"]}>
        {null}
      </ProtectedRoute>
    );
  }

  if (path === "/issues") {
    return (
      <ProtectedRoute allowedRoles={["RESIDENT", "GUARD", "ADMIN"]}>
        {user?.role === "RESIDENT" ? <ResidentDisputesPage /> : <StaffDisputesPage />}
      </ProtectedRoute>
    );
  }

  if (path === "/issues/new") {
    return (
      <ProtectedRoute allowedRoles={["RESIDENT", "ADMIN", "GUARD"]}>
        <RaiseDisputePage />
      </ProtectedRoute>
    );
  }

  const disputeDetailMatch = path.match(DISPUTE_DETAIL_PATH);
  if (disputeDetailMatch) {
    return (
      <ProtectedRoute allowedRoles={["RESIDENT"]}>
        <ResidentDisputeDetailPage disputeId={disputeDetailMatch[1]} />
      </ProtectedRoute>
    );
  }

  if (path === "/verify-collection") {
    return (
      <ProtectedRoute allowedRoles={["GUARD"]}>
        <GuardVerifyCollectionPage />
      </ProtectedRoute>
    );
  }

  return <PageLoading label={isCheckingSession ? "Checking session" : "Opening Parcel Nexus"} />;
}

function App() {
  useEffect(() => installNativeModalDismissal(), []);
  return (
    <CondominiumInformationProvider><AuthProvider>
      <ResidentNotificationProvider>
        <GuardCollectionsProvider><Router /><ResidentChatbot /></GuardCollectionsProvider>
      </ResidentNotificationProvider>
    </AuthProvider></CondominiumInformationProvider>
  );
}

export default App;
