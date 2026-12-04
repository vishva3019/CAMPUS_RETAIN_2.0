import { lazy, Suspense, useCallback, useState, type ReactNode } from "react";
import { Navigate, Route, Routes } from "react-router";
import { ShieldOff } from "lucide-react";
import { WelcomeSplash } from "./components/WelcomeSplash";
import { Layout } from "./components/Layout";
import { Empty } from "./components/ui";
import { SessionProvider, STAFF_PERMS, useSession } from "./lib/session";

const Activity = lazy(() => import("./pages/Activity").then((m) => ({ default: m.Activity })));
const Dashboard = lazy(() => import("./pages/Dashboard").then((m) => ({ default: m.Dashboard })));
const Notifications = lazy(() => import("./pages/Notifications").then((m) => ({ default: m.Notifications })));
const AnalyticsPage = lazy(() => import("./pages/Analytics").then((m) => ({ default: m.AnalyticsPage })));
const AuditLog = lazy(() => import("./pages/AuditLog").then((m) => ({ default: m.AuditLog })));
const Events = lazy(() => import("./pages/Events").then((m) => ({ default: m.Events })));
const Network = lazy(() => import("./pages/Network").then((m) => ({ default: m.Network })));
const Plans = lazy(() => import("./pages/Plans").then((m) => ({ default: m.Plans })));
const Profile = lazy(() => import("./pages/Profile").then((m) => ({ default: m.Profile })));
const SavedItems = lazy(() => import("./pages/SavedItems").then((m) => ({ default: m.SavedItems })));
const Settings = lazy(() => import("./pages/Settings").then((m) => ({ default: m.Settings })));
const Tags = lazy(() => import("./pages/Tags").then((m) => ({ default: m.Tags })));
const Admin = lazy(() => import("./pages/Admin").then((m) => ({ default: m.Admin })));
const Browse = lazy(() => import("./pages/Browse").then((m) => ({ default: m.Browse })));
const CollectionPoints = lazy(() => import("./pages/CollectionPoints").then((m) => ({ default: m.CollectionPoints })));
const Desk = lazy(() => import("./pages/Desk").then((m) => ({ default: m.Desk })));
const Platform = lazy(() => import("./pages/Platform").then((m) => ({ default: m.Platform })));

const routeLoading = (
  <div className="grid min-h-[40vh] place-items-center text-sm text-[var(--text-secondary)]" role="status">
    Loading…
  </div>
);

function Guard({ ok, children }: { ok: boolean; children: ReactNode }) {
  return ok ? <>{children}</> : <Empty icon={<ShieldOff className="size-6" aria-hidden />} title="You don't have access to this page" />;
}

function AppRoutes() {
  const { session, can } = useSession();
  const member = !!session.college;
  return (
    <Suspense fallback={routeLoading}>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={member ? <Browse /> : <Navigate to="/platform" replace />} />
          <Route path="dashboard" element={<Guard ok={member}><Dashboard /></Guard>} />
          <Route path="browse" element={<Guard ok={member}><Browse /></Guard>} />
          <Route path="saved" element={<Guard ok={member}><SavedItems /></Guard>} />
          <Route path="reports" element={<Guard ok={member}><Activity initialTab="reports" /></Guard>} />
          <Route path="claims" element={<Guard ok={member}><Activity initialTab="claims" /></Guard>} />
          <Route path="profile" element={<Guard ok={member}><Profile /></Guard>} />
          <Route path="activity" element={<Guard ok={member}><Activity /></Guard>} />
          <Route path="notifications" element={<Guard ok={member}><Notifications /></Guard>} />
          <Route path="admin" element={<Guard ok={member && STAFF_PERMS.some(can)}><Admin /></Guard>} />
          <Route path="admin/collection-points" element={<Guard ok={member && can("college.settings")}><CollectionPoints /></Guard>} />
          <Route path="desk" element={<Guard ok={member && can("collection.verify")}><Desk /></Guard>} />
          <Route path="tags" element={<Guard ok={member}><Tags /></Guard>} />
          <Route path="events" element={<Guard ok={member}><Events /></Guard>} />
          <Route path="network" element={<Guard ok={member && can("claims.submit")}><Network /></Guard>} />
          <Route path="admin/settings" element={<Guard ok={member && can("college.settings")}><Settings /></Guard>} />
          <Route path="admin/analytics" element={<Guard ok={member && can("analytics.view")}><AnalyticsPage /></Guard>} />
          <Route path="admin/activity" element={<Guard ok={member && can("audit.view")}><AuditLog /></Guard>} />
          <Route path="platform" element={<Guard ok={can("platform.manage")}><Platform /></Guard>} />
          <Route path="platform/plans" element={<Guard ok={can("platform.manage")}><Plans /></Guard>} />
          <Route path="platform/activity" element={<Guard ok={can("platform.manage") && can("audit.view")}><AuditLog platform /></Guard>} />
          <Route path="*" element={<Empty icon={<ShieldOff className="size-6" aria-hidden />} title="Page not found" />} />
        </Route>
      </Routes>
    </Suspense>
  );
}

/** Everything behind sign-in. Loaded on demand, so the public welcome and sign-in
 * screens stay small and fast. */
function Greeting() {
  const { session } = useSession();
  const [show, setShow] = useState(!!session.greet);
  const done = useCallback(() => setShow(false), []);
  return show ? <WelcomeSplash session={session} onDone={done} /> : null;
}

export default function MemberApp() {
  return (
    <SessionProvider>
      <AppRoutes />
      <Greeting />
    </SessionProvider>
  );
}
