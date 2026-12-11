import { useEffect, useState } from "react";
import { BrowserRouter, Navigate, NavLink, Outlet, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { Activity, Bell, BrainCircuit, FileWarning, FolderLock, LayoutDashboard, LogOut, Menu, Search, Settings, Shield, Users, X } from "lucide-react";
import AuthScreen from "./AuthScreen";
import HomePage from "./HomePage";
import AdminWorkspace from "./workspaces/AdminWorkspace";
import UserWorkspace from "./workspaces/UserWorkspace";
import { apiRequest } from "./services/api";
import { googleSignOut } from "./services/firebase";
import "./App.css";

const SESSION_KEY = "sentinelx-session";
const adminNavigation = [
  ["Dashboard", "/admin/dashboard", LayoutDashboard], ["All Incidents", "/admin/incidents", FileWarning],
  ["AI Investigation", "/admin/investigation", BrainCircuit], ["Evidence Vault", "/admin/evidence", FolderLock],
  ["User Management", "/admin/users", Users], ["Case Management", "/admin/cases", FolderLock],
  ["Analytics", "/admin/analytics", Activity], ["Notifications", "/admin/notifications", Bell], ["Settings", "/admin/settings", Settings],
];
const userNavigation = [
  ["My Dashboard", "/user/dashboard", LayoutDashboard], ["Report Incident", "/user/report", FileWarning],
  ["My Complaints", "/user/complaints", FolderLock], ["Track Case Status", "/user/track", Search],
  ["Upload Evidence", "/user/evidence", FolderLock], ["Notifications", "/user/notifications", Bell],
  ["AI Cyber-Safety Assistant", "/user/assistant", BrainCircuit], ["My Profile", "/user/profile", Users], ["Settings", "/user/settings", Settings],
];

function WorkspaceLayout({ session, onLogout, admin }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const location = useLocation();
  const navigation = admin ? adminNavigation : userNavigation;
  const pageName = navigation.find(([, path]) => location.pathname === path)?.[0] || (admin ? "Admin workspace" : "Personal workspace");
  return <div className="app-container">
    <aside className={`sidebar ${sidebarOpen ? "sidebar-open" : ""}`}>
      <div className="brand"><div className="brand-icon"><Shield size={25} /></div><div><h2>Sentinel<span>X</span></h2><p>INTELLIGENCE PLATFORM</p></div><button className="mobile-close" onClick={() => setSidebarOpen(false)} aria-label="Close navigation"><X size={20} /></button></div>
      <div className="workspace-label">{admin ? "ADMIN CONTROL" : "PERSONAL WORKSPACE"}</div>
      <nav className="navigation" aria-label="Workspace navigation">{navigation.map(([label, path, Icon]) => <NavLink key={path} to={path} className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`} onClick={() => setSidebarOpen(false)}><Icon size={19} /><span>{label}</span></NavLink>)}</nav>
      <div className="sidebar-bottom"><div className="security-card"><h4>SentinelX</h4><p>AI-powered cybercrime reporting and investigation intelligence.</p></div><div className="profile"><div className="avatar">{session.user.name.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase()}</div><div className="profile-info"><h4>{session.user.name}</h4><p>{admin ? "Administrator" : "User account"}</p></div><button className="logout-button" onClick={onLogout} aria-label="Sign out"><LogOut size={17} /></button></div></div>
    </aside>
    <main className="main-content"><header className="topbar"><div className="topbar-left"><button className="mobile-menu" onClick={() => setSidebarOpen(true)} aria-label="Open navigation"><Menu size={22} /></button><div><p className="breadcrumb">{admin ? "Administration" : "My workspace"} / <span>{pageName}</span></p><h1>{pageName}</h1></div></div><div className="topbar-right"><span className="workspace-user">{session.user.email}</span><button className="logout-button top-logout" onClick={onLogout} aria-label="Sign out"><LogOut size={17} /> Sign out</button></div></header><Outlet /></main>
  </div>;
}

function AuthGate() {
  const navigate = useNavigate();
  const [session, setSession] = useState(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let mounted = true;
    const clearSession = () => {
      localStorage.removeItem(SESSION_KEY);
      if (mounted) { setSession(null); setReady(true); }
    };
    const updateProfile = (event) => {
      if (!event.detail) return;
      setSession((current) => {
        if (!current) return current;
        const updated = { ...current, user: event.detail };
        localStorage.setItem(SESSION_KEY, JSON.stringify(updated));
        return updated;
      });
    };
    window.addEventListener("cybertrace:unauthorized", clearSession);
    window.addEventListener("cybertrace:profile", updateProfile);
    const verify = async () => {
      let saved;
      try { saved = JSON.parse(localStorage.getItem(SESSION_KEY) || "null"); } catch { saved = null; }
      try {
        const data = await apiRequest("/auth/profile", { token: saved?.token });
        const verified = { ...(saved?.token ? { token: saved.token } : {}), user: data.user };
        localStorage.setItem(SESSION_KEY, JSON.stringify(verified));
        if (mounted) setSession(verified);
      } catch { clearSession(); }
      finally { if (mounted) setReady(true); }
    };
    verify();
    return () => { mounted = false; window.removeEventListener("cybertrace:unauthorized", clearSession); window.removeEventListener("cybertrace:profile", updateProfile); };
  }, []);

  const acceptLogin = (nextSession) => {
    localStorage.setItem(SESSION_KEY, JSON.stringify(nextSession));
    setSession(nextSession);
    navigate(nextSession.user.role === "admin" ? "/admin/dashboard" : "/user/dashboard", { replace: true });
  };
  const logout = async () => {
    try { await apiRequest("/auth/logout", { method: "POST", token: session?.token }); } catch { /* Clear the local view even if the API is unreachable. */ }
    try { await googleSignOut(); } catch { /* Firebase is optional; clear the application session regardless. */ }
    localStorage.removeItem(SESSION_KEY);
    setSession(null);
    navigate("/", { replace: true });
  };
  if (!ready) return <div className="app-loading" role="status">Verifying your secure session…</div>;
  if (!session) return <Routes><Route path="/" element={<HomePage />} /><Route path="/login" element={<AuthScreen onAuthenticated={acceptLogin} />} /><Route path="*" element={<Navigate to="/" replace />} /></Routes>;

  return <Routes>
    <Route path="/admin" element={session.user.role === "admin" ? <WorkspaceLayout session={session} onLogout={logout} admin /> : <Navigate to="/user/dashboard" replace />}>
      <Route index element={<Navigate to="dashboard" replace />} />
      {["dashboard", "incidents", "investigation", "evidence", "users", "cases", "analytics", "notifications", "settings"].map((page) => <Route key={page} path={page} element={<AdminWorkspace page={page} session={session} />} />)}
    </Route>
    <Route path="/user" element={session.user.role === "user" ? <WorkspaceLayout session={session} onLogout={logout} /> : <Navigate to="/admin/dashboard" replace />}>
      <Route index element={<Navigate to="dashboard" replace />} />
      {["dashboard", "report", "complaints", "track", "evidence", "notifications", "assistant", "profile", "settings"].map((page) => <Route key={page} path={page} element={<UserWorkspace page={page} session={session} />} />)}
    </Route>
    <Route path="*" element={<Navigate to={session.user.role === "admin" ? "/admin/dashboard" : "/user/dashboard"} replace />} />
  </Routes>;
}

export default function App() {
  return <BrowserRouter><AuthGate /></BrowserRouter>;
}
