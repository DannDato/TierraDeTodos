import { useEffect } from "react";
import { Navigate, Routes, Route, useLocation } from "react-router-dom";
import React from "react"

// Páginas de home
import Home from "./pages/home/Home"
import Faq from "./pages/home/Faq";
import PrivacyNotice from "./pages/home/PrivacyNotice";
// Páginas de autenticación
import Login from "./pages/auth/Login"
import LauncherAuth, { launcherRequestKey } from "./pages/auth/LauncherAuth.jsx";
import LauncherAuthResult from "./pages/auth/LauncherAuthResult.jsx";
import Register from "./pages/auth/Register"
import Profile from "./pages/user/Profile";
import Progress from "./pages/user/Progress";
import VerifyAccess from "./pages/auth/VerifyAccess"
import PasswordRecovery from "./pages/auth/passwordRecovery"
import CompleteGoogleRegistration from "./pages/auth/CompleteGoogleRegistration"
import TwitchCallback from "./pages/auth/TwitchCallback"
import DiscordCallback from "./pages/auth/DiscordCallback"
// Layouts
import DashboardLayout from "./layouts/DashboardLayout";
import AdminRoute from "./components/shared/AdminRoute";
// Páginas de usuario
import Start from "./pages/user/start";
import Tickets from "./pages/user/Tickets";
import Players from "./pages/user/players";
import News from "./pages/user/news";
import Community from "./pages/user/Community";
import Commands from "./pages/user/Commands";
// Páginas de admin
import Users from "./pages/admin/users";
import Gestion from "./pages/admin/gestion";
import Reports from "./pages/admin/Reports";
import EmblemsAdmin from "./pages/admin/Emblems";

import NotFound from "./pages/home/NotFound";
import LoadingOverlay from "./components/shared/LoadingOverlay";


function PostLoginStart() {
  const [target] = React.useState(() => {
    if (sessionStorage.getItem(launcherRequestKey)) return "/launcher-auth";
    const newsId = sessionStorage.getItem("tdtReturnToNews");
    if (/^[1-9][0-9]{0,9}$/.test(newsId ?? "")) return `/news?open=${newsId}`;
    return sessionStorage.getItem("tdtReturnToTickets") ? "/tickets" : null;
  });

  useEffect(() => {
    if (target === "/tickets") sessionStorage.removeItem("tdtReturnToTickets");
    if (target?.startsWith("/news?open=")) sessionStorage.removeItem("tdtReturnToNews");
  }, [target]);

  return target ? <Navigate to={target} replace /> : <Start />;
}

const App = function App() {
  const location = useLocation();
  const [routeLoading, setRouteLoading] = React.useState(true);
  const localOverlayRoutes = React.useMemo(
    () => new Set([
      "/login",
      "/register",
      "/verifyAccess",
      "/complete-registration",
      "/auth/twitch/callback",
      "/auth/discord/callback",
      "/start",
      "/profile",
      "/progress",
      "/tickets",
      "/players",
      "/news",
      "/community",
      "/commands",
      "/users",
      "/gestion",
      "/reports",
      "/emblems-admin",
    ]),
    []
  );

  const shouldUseGlobalOverlay = !localOverlayRoutes.has(location.pathname);

  useEffect(() => {
    window.AOS?.init();
  }, []);

  useEffect(() => {
    window.AOS?.refreshHard();
  }, [location.pathname]);

  useEffect(() => {
    setRouteLoading(true);
    const timer = setTimeout(() => setRouteLoading(false), 220);
    return () => clearTimeout(timer);
  }, [location.pathname]);

  return (
    <>
      <LoadingOverlay isVisible={shouldUseGlobalOverlay && routeLoading} message="Cargando pantalla..." />
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/faq" element={<Faq />} />
        <Route path="/launcher/faq" element={<Faq embedded />} />
        <Route path="/launcher/tickets" element={<Tickets embedded />} />
        <Route path="/privacidad" element={<PrivacyNotice />} />

        <Route path="/login" element={<Login />} />
        <Route path="/launcher-auth" element={<LauncherAuth />} />
        <Route path="/launcher-auth/resultado" element={<LauncherAuthResult />} />
        <Route path="/register" element={<Register />} />
        <Route path="/verifyAccess" element={<VerifyAccess />} />
        <Route path="/complete-registration" element={<CompleteGoogleRegistration />} />
        <Route path="/auth/twitch/callback" element={<TwitchCallback />} />
        <Route path="/auth/discord/callback" element={<DiscordCallback />} />
        <Route path="/password-recovery" element={<PasswordRecovery />} />

        <Route element={<DashboardLayout />}>
          <Route path="/profile" element={<Profile />} />
          <Route path="/progress" element={<Progress />} />
          <Route path="/start" element={<PostLoginStart />} />
          <Route path="/tickets" element={<Tickets />} />
          <Route path="/players" element={<Players />} />
          <Route path="/news" element={<News />} />
          <Route path="/gestion" element={<AdminRoute area="gestion"><Gestion /></AdminRoute>} />
          <Route path="/reports" element={<AdminRoute area="reports"><Reports /></AdminRoute>} />
          <Route path="/emblems-admin" element={<AdminRoute area="emblems"><EmblemsAdmin /></AdminRoute>} />
          <Route path="/commands" element={<Commands />} />
          <Route path="/community" element={<Community />} />
          <Route path="/users" element={<AdminRoute area="users"><Users /></AdminRoute>} />
        </Route>

        <Route path="*" element={<NotFound />} />
      </Routes>
    </>
  );
}

export default App;