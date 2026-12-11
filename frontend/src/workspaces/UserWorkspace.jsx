import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, Bell, BrainCircuit, CheckCircle, Download, FileWarning, RefreshCw, Send, Upload } from "lucide-react";
import IncidentReport from "../IncidentReport";
import { apiRequest, downloadEvidence, downloadAcknowledgement } from "../services/api";

const Box = ({ title, subtitle, children }) => <section className="panel workspace-panel"><div className="panel-heading"><div><h3>{title}</h3>{subtitle && <p>{subtitle}</p>}</div></div>{children}</section>;
const Notice = ({ error }) => error ? <div className="workspace-error"><AlertCircle size={18} />{error}</div> : null;
const getStatusClass = (status) => ({
  Submitted: "pending-review",
  Pending: "pending-review",
  "Under Review": "under-investigation",
  "Evidence Required": "additional-information-required",
}[status] || status.toLowerCase().replace(/[^a-z0-9]+/g, "-"));

export default function UserWorkspace({ page, session }) {
  const [incidents, setIncidents] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [profile, setProfile] = useState(session.user);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");
  const [selectedCase, setSelectedCase] = useState("");
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [dashboardStats, setDashboardStats] = useState({ total: 0, pending: 0, investigating: 0, resolved: 0, closed: 0 });
  const [assistantQuestion, setAssistantQuestion] = useState("");
  const [assistantMessages, setAssistantMessages] = useState([]);
  const [assistantLoading, setAssistantLoading] = useState(false);

  const loadIncidents = useCallback(async () => {
    setLoading(true); setError("");
    try { const result = await apiRequest("/incidents/my?limit=100", { token: session.token }); setIncidents(result.incidents || []); }
    catch (err) { setError(err.message); }
    finally { setLoading(false); }
  }, [session.token]);
  const loadNotifications = useCallback(async () => {
    setLoading(true); setError("");
    try { const result = await apiRequest("/notifications", { token: session.token }); setNotifications(result.notifications || []); }
    catch (err) { setError(err.message); }
    finally { setLoading(false); }
  }, [session.token]);
  const loadDashboard = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const result = await apiRequest("/incidents/my/summary", { token: session.token });
      setDashboardStats(result.stats);
      setIncidents(result.recent || []);
      setNotifications(result.notifications || []);
    } catch (err) { setError(err.message); }
    finally { setLoading(false); }
  }, [session.token]);
  const loadProfile = useCallback(async () => {
    try { const result = await apiRequest("/auth/profile", { token: session.token }); setProfile(result.user); }
    catch (err) { setError(err.message); }
  }, [session.token]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (page === "dashboard") void loadDashboard();
      if (["complaints", "track", "evidence"].includes(page)) void loadIncidents();
      if (page === "notifications") void loadNotifications();
      if (page === "profile" || page === "settings") void loadProfile();
    }, 0);
    return () => clearTimeout(timer);
  }, [page, loadIncidents, loadDashboard, loadNotifications, loadProfile]);

  useEffect(() => {
    if (!["dashboard", "complaints", "track"].includes(page)) return undefined;
    const refreshTimer = setInterval(() => {
      if (page === "dashboard") void loadDashboard();
      else void loadIncidents();
    }, 30_000);
    return () => clearInterval(refreshTimer);
  }, [page, loadDashboard, loadIncidents]);

  const totals = useMemo(() => dashboardStats, [dashboardStats]);
  const filtered = incidents.filter((incident) => `${incident.caseId} ${incident.incidentType} ${incident.status} ${incident.description}`.toLowerCase().includes(search.toLowerCase()));
  const uploadEvidence = async (event) => {
    event.preventDefault();
    const uploadForm = event.currentTarget;
    if (!selectedCase || !file) { setError("Select a case and an evidence file."); return; }
    const form = new FormData(); form.append("evidence", file);
    setUploading(true); setError(""); setMessage("");
    try { await apiRequest(`/incidents/${encodeURIComponent(selectedCase)}/evidence`, { method: "POST", token: session.token, body: form }); setMessage("Evidence uploaded and attached to your incident."); setFile(null); uploadForm.reset(); await loadIncidents(); }
    catch (err) { setError(err.message); }
    finally { setUploading(false); }
  };
  const markRead = async (id) => {
    try { await apiRequest(`/notifications/${id}/read`, { method: "PATCH", token: session.token }); await loadNotifications(); }
    catch (err) { setError(err.message); }
  };
  const markAllRead = async () => {
    try { await apiRequest("/notifications/read-all", { method: "PATCH", token: session.token }); await loadNotifications(); }
    catch (err) { setError(err.message); }
  };
  const saveProfile = async (event) => {
    event.preventDefault(); setError("");
    try { const result = await apiRequest("/auth/profile", { method: "PATCH", token: session.token, body: JSON.stringify({ name: profile.name }) }); setProfile(result.user); window.dispatchEvent(new CustomEvent("cybertrace:profile", { detail: result.user })); setMessage("Profile updated successfully."); }
    catch (err) { setError(err.message); }
  };
  const askAssistant = async (event) => {
    event.preventDefault();
    const question = assistantQuestion.trim();
    if (!question) return;
    setAssistantLoading(true);
    setError("");
    try {
      const result = await apiRequest("/incidents/assistant", {
        method: "POST",
        token: session.token,
        body: JSON.stringify({ question })
      });
      setAssistantMessages((current) => [
        ...current,
        { role: "user", text: question },
        { role: "assistant", text: result.answer }
      ]);
      setAssistantQuestion("");
    } catch (err) {
      setError(err.message);
    } finally {
      setAssistantLoading(false);
    }
  };

  if (page === "report") return <div className="dashboard workspace-content"><IncidentReport token={session.token} onSubmitted={loadIncidents} /></div>;
  if (page === "dashboard") return <div className="dashboard workspace-content"><div className="workspace-welcome"><div><div className="live-label"><span /> PERSONAL CASE OVERVIEW</div><h2>Welcome, {session.user.name}</h2><p>Review your submitted reports and follow their investigation status.</p></div><button className="primary-btn" onClick={loadDashboard} disabled={loading}><RefreshCw size={16} /> Refresh</button></div><Notice error={error} /><div className="stats-grid">{[["Total incidents", totals.total], ["Pending cases", totals.pending], ["Under investigation", totals.investigating], ["Resolved cases", totals.resolved]].map(([label, value]) => <div className="stat-card" key={label}><div className="stat-top"><div className="stat-icon blue"><FileWarning size={20} /></div></div><p>{label}</p><h2>{loading ? "…" : value}</h2><span className="stat-description">Based on your submitted reports</span></div>)}</div><Box title="Recent reports" subtitle="Your most recent reports and current status">{incidents.length ? <IncidentTable incidents={incidents.slice(0, 5)} onSelect={setSelectedCase} token={session.token} onError={setError} /> : <p className="empty-state">{loading ? "Loading your reports…" : "You have not submitted an incident report yet."}</p>}{selectedCase && <CaseTimeline incident={incidents.find((item) => item.caseId === selectedCase)} />}</Box><Box title="Recent notifications" subtitle="Latest status and case updates">{notifications.length ? <div className="workspace-list">{notifications.map((item) => <div className="workspace-list-row" key={item._id}><span><b>{item.title}</b><small>{item.message}</small></span><small>{new Date(item.createdAt).toLocaleDateString()}</small></div>)}</div> : <p className="empty-state">No recent notifications.</p>}</Box><div className="ai-disclaimer">AI assessments are preliminary assistance and do not replace official cybercrime investigations or legal decisions.</div></div>;
  if (page === "complaints" || page === "track") return <div className="dashboard workspace-content"><Notice error={error} /><Box title={page === "complaints" ? "My complaints" : "Track case status"} subtitle="These records are retrieved using your authenticated account and cannot include another user’s reports. Case statuses are updated by an administrator; refresh to see the latest change."><div className="workspace-filters"><label><span>Find a report</span><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Case ID, category, or status" /></label><button className="primary-btn workspace-button" onClick={loadIncidents} disabled={loading}><RefreshCw size={15} /> Refresh</button></div>{loading && !incidents.length ? <p className="empty-state">Loading your incidents…</p> : filtered.length ? <IncidentTable incidents={filtered} onSelect={(id) => setSelectedCase(selectedCase === id ? "" : id)} token={session.token} onError={setError} /> : <p className="empty-state">No reports match your search.</p>}{selectedCase && <CaseTimeline incident={incidents.find((item) => item.caseId === selectedCase)} />}</Box></div>;
  if (page === "evidence") return <div className="dashboard workspace-content"><Notice error={error} />{message && <div className="workspace-success"><CheckCircle size={17} />{message}</div>}<Box title="Upload evidence" subtitle="Attach supporting records to one of your cases. Accepted: PDF, JPG, PNG, or plain text; maximum 10 MB per file."><form className="settings-form" onSubmit={uploadEvidence}><label>Incident case<select value={selectedCase} onChange={(e) => setSelectedCase(e.target.value)} required><option value="">Choose your case</option>{incidents.map((item) => <option key={item.caseId} value={item.caseId}>{item.caseId} · {item.incidentType}</option>)}</select></label><label>Evidence file<input type="file" accept=".pdf,.jpg,.png,.txt,application/pdf,image/jpeg,image/png,text/plain" onChange={(e) => setFile(e.target.files?.[0] || null)} required /></label><button className="primary-btn workspace-button" disabled={uploading || !incidents.length}><Upload size={16} />{uploading ? "Uploading…" : "Upload evidence"}</button></form><h4 className="section-label">Previously uploaded evidence</h4>{incidents.flatMap((incident) => (incident.evidence || []).map((entry) => ({ ...entry, caseId: incident.caseId }))).length ? <div className="workspace-list">{incidents.flatMap((incident) => (incident.evidence || []).map((entry) => ({ ...entry, caseId: incident.caseId }))).map((item) => <div className="workspace-list-row" key={`${item.storageName}-${item.caseId}`}><span><b>{item.fileName}</b><small>{item.caseId} · {item.fileType}</small></span><button className="text-button" onClick={() => downloadEvidence(`/incidents/${encodeURIComponent(item.caseId)}/evidence/${encodeURIComponent(item.storageName)}`, session.token, item.fileName).catch((err) => setError(err.message))}><Download size={15} /> Download</button></div>)}</div> : <p className="empty-state">No evidence uploaded yet.</p>}</Box></div>;
  if (page === "notifications") return <div className="dashboard workspace-content"><Notice error={error} />{notifications.length > 0 && <div className="workspace-toolbar"><button className="text-button" onClick={markAllRead}>Mark all as read</button></div>}<Box title="Notifications" subtitle="Updates when a reviewer changes the status of one of your cases.">{notifications.length ? <div className="workspace-list">{notifications.map((item) => <div className={`workspace-list-row ${item.readAt ? "" : "unread"}`} key={item._id}><span><b><Bell size={14} /> {item.title}</b><small>{item.message} · {new Date(item.createdAt).toLocaleString()}</small></span>{!item.readAt && <button className="text-button" onClick={() => markRead(item._id)}>Mark read</button>}</div>)}</div> : <p className="empty-state">{loading ? "Loading notifications…" : "You have no notifications."}</p>}</Box></div>;
  if (page === "assistant") return <div className="dashboard workspace-content"><Notice error={error} /><Box title="AI cyber-safety assistant" subtitle="Ask about reporting procedures, evidence preservation, account safety, or common scam patterns."><div className="assistant-disclaimer"><BrainCircuit size={18} /><span>AI-generated guidance is advisory. It does not verify a crime or replace law enforcement or qualified professional guidance.</span></div><div className="assistant-thread">{assistantMessages.length ? assistantMessages.map((message, index) => <div className={`assistant-message ${message.role}`} key={`${message.role}-${index}`}><b>{message.role === "assistant" ? "SentinelX Intelligence" : "You"}</b><p>{message.text}</p></div>) : <p className="empty-state">Ask a general cyber-safety question to begin.</p>}</div><form className="assistant-form" onSubmit={askAssistant}><label><span>Your question</span><textarea value={assistantQuestion} onChange={(event) => setAssistantQuestion(event.target.value)} minLength={3} maxLength={3000} rows={4} placeholder="How should I preserve screenshots and transaction records?" required /></label><button className="primary-btn workspace-button" disabled={assistantLoading}><Send size={16} />{assistantLoading ? "Thinking…" : "Ask assistant"}</button></form></Box></div>;
  return <div className="dashboard workspace-content"><Notice error={error} />{message && <div className="workspace-success"><CheckCircle size={17} />{message}</div>}<Box title={page === "settings" ? "Account settings" : "My profile"} subtitle="Review and update your account details."><form className="settings-form" onSubmit={saveProfile}><label>Full name<input value={profile.name || ""} onChange={(e) => setProfile({ ...profile, name: e.target.value })} minLength={2} maxLength={100} required /></label><label>Email address<input value={profile.email || ""} disabled /></label><label>Account type<input value="Standard user" disabled /></label><button className="primary-btn workspace-button">Save profile</button></form></Box></div>;
}

function IncidentTable({ incidents, onSelect, token, onError }) {
  return <div className="table-wrapper"><table><thead><tr><th>CASE ID</th><th>CATEGORY</th><th>REPORTED</th><th>STATUS</th><th>LAST UPDATE</th><th>ACTIONS</th></tr></thead><tbody>{incidents.map((item) => <tr key={item._id}><td className="case-id">{item.caseId}</td><td>{item.incidentType}</td><td>{new Date(item.createdAt).toLocaleDateString()}</td><td><span className={`status ${getStatusClass(item.status)}`}>{item.status}</span></td><td>{item.investigationHistory?.length ? new Date(item.investigationHistory.at(-1).changedAt).toLocaleDateString() : "—"}</td><td><button className="text-button" onClick={() => onSelect(item.caseId)}>Timeline</button> <button className="text-button" onClick={() => downloadAcknowledgement(item.caseId, token).catch((err) => onError(err.message))}>PDF</button></td></tr>)}</tbody></table></div>;
}

function CaseTimeline({ incident }) {
  if (!incident) return null;
  return <div className="user-case-detail"><h4>{incident.caseId} · {incident.incidentType}</h4><p className="case-description">{incident.description}</p>{incident.acknowledgementEmail?.consented && <p className="security-caption">Acknowledgement email: {({ queued: "Queued", sending: "Sending", sent: "Sent", failed: "Failed; PDF remains available to download", pdf_unavailable: "PDF generation failed; email was not sent", unavailable: "SMTP is not configured" })[incident.acknowledgementEmail.status] || "Processing"}</p>}{incident.aiAssessment && <div className={`assessment-card risk-${incident.aiAssessment.risk?.toLowerCase() || "unknown"}`}><h4>{incident.aiAssessment.risk ? `${incident.aiAssessment.risk} preliminary risk` : "Assessment incomplete"}</h4><p>{incident.aiAssessment.summary}</p><small>AI assessment is preliminary assistance, not an official finding.</small></div>}<h4 className="section-label">Status timeline</h4>{incident.investigationHistory?.length ? <ol className="case-timeline">{incident.investigationHistory.map((entry, index) => <li key={`${entry.changedAt}-${index}`}><b>{entry.status}</b><span>{new Date(entry.changedAt).toLocaleString()}</span>{entry.note && <p>{entry.note}</p>}</li>)}</ol> : <p className="empty-state">Timeline is available when a reviewer updates your case.</p>}</div>;
}
