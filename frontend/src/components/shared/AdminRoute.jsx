import { createContext, useContext, useEffect, useState } from "react";
import { Navigate, useLocation } from "react-router-dom";
import api from "../../api/axios";
import { useAdminAccessEvents } from "../../hooks/useTicketEvents";
import LoadingOverlay from "./LoadingOverlay";

const AdminAccessContext = createContext(null);

export function useAdminAccess() {
  return useContext(AdminAccessContext);
}

export default function AdminRoute({ area, children }) {
  const location = useLocation();
  const revision = useAdminAccessEvents();
  const [result, setResult] = useState(null);
  const token = localStorage.getItem("token");
  const key = location.key + ":" + revision;

  useEffect(() => {
    if (!token) return;
    let request;
    let mounted = true;

    async function validate() {
      request?.abort();
      const controller = new AbortController();
      request = controller;
      try {
        const { data } = await api.get("/system/menu", { signal: controller.signal });
        if (mounted && !controller.signal.aborted) {
          const access = data?.adminAccess;
          setResult({ key, token, allowed: access?.routes?.[area] === true, access });
        }
      } catch (error) {
        if (mounted && !controller.signal.aborted) {
          setResult({ key, token, allowed: false, login: error.response?.status === 401 });
        }
      }
    }

    validate();
    const refresh = () => { void validate(); };
    window.addEventListener("focus", refresh);
    const timer = window.setInterval(refresh, 30000);
    return () => {
      mounted = false;
      request?.abort();
      window.removeEventListener("focus", refresh);
      window.clearInterval(timer);
    };
  }, [area, key, token]);

  if (!token) return <Navigate to="/login" replace />;
  if (!result || result.key !== key || result.token !== token) return <LoadingOverlay isVisible message="Verificando permisos..." />;
  if (!result.allowed) return <Navigate to={result.login ? "/login" : "/start"} replace />;

  return <AdminAccessContext.Provider value={result.access}>{children}</AdminAccessContext.Provider>;
}
