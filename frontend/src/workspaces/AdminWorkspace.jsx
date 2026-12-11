
import { useCallback, useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  AlertCircle,
  BrainCircuit,
  CheckCircle,
  Download,
  FileWarning,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
  Save,
  ClipboardList
} from "lucide-react";
import {
  apiRequest,
  downloadEvidence,
  downloadAcknowledgement
} from "../services/api";

const statuses = [
  "Submitted",
  "Pending Review",
  "Under Investigation",
  "Additional Information Required",
  "Escalated",
  "Resolved",
  "Closed",
  "Rejected"
];

const Box = ({ title, children, subtitle }) => (
  <section className="panel workspace-panel">
    <div className="panel-heading">
      <div>
        <h3>{title}</h3>
        {subtitle && <p>{subtitle}</p>}
      </div>
    </div>
    {children}
  </section>
);

const Notice = ({ error }) =>
  error ? (
    <div className="workspace-error">
      <AlertCircle size={18} />
      {error}
    </div>
  ) : null;

const Button = ({ children, ...props }) => (
  <button className="primary-btn workspace-button" {...props}>
    {children}
  </button>
);

export default function AdminWorkspace({ page, session }) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const linkedCaseId = searchParams.get("caseId");

  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [savingStatus, setSavingStatus] = useState(false);
  const [statusDrafts, setStatusDrafts] = useState({});
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [searchText, setSearchText] = useState("");

  const [filters, setFilters] = useState({
    status: "All",
    incidentType: "All",
    severity: "All",
    fromDate: "",
    toDate: ""
  });

  const [pageNum, setPageNum] = useState(1);
  const [selected, setSelected] = useState(null);

  // Investigation notes
  const [note, setNote] = useState("");

  // Case status update form
  const [selectedStatus, setSelectedStatus] = useState("Submitted");
  const [statusNote, setStatusNote] = useState("");

  const [message, setMessage] = useState("");
  const [profileName, setProfileName] = useState(session.user.name);
  const [checkingIntegration, setCheckingIntegration] = useState("");

  // =====================================================
  // LOAD ADMIN DATA
  // =====================================================

  const load = useCallback(async () => {
    setBusy(true);
    setError("");

    try {
      let endpoint = "/admin/dashboard";

      if (
        page === "incidents" ||
        page === "cases" ||
        page === "investigation"
      ) {
        const params = new URLSearchParams({
          page: String(pageNum),
          limit: "20"
        });

        if (query) {
          params.set("search", query);
        }

        if (page === "incidents") {
          Object.entries(filters).forEach(([key, value]) => {
            if (value !== "All") {
              params.set(key, value);
            }
          });
        }

        endpoint = `/incidents?${params}`;
      } else if (page === "users") {
        endpoint = `/admin/users?limit=100${
          query ? `&search=${encodeURIComponent(query)}` : ""
        }`;
      } else if (page === "evidence") {
        endpoint = "/admin/evidence";
      } else if (page === "analytics") {
        endpoint = "/admin/analytics";
      } else if (page === "notifications") {
        endpoint = "/admin/activity";
      } else if (page === "settings") {
        const [account, settings] = await Promise.all([
          apiRequest("/auth/profile", { token: session.token }),
          apiRequest("/admin/settings", { token: session.token })
        ]);

        setData({
          user: account.user,
          settings: settings.settings
        });

        return;
      }

      const result = await apiRequest(endpoint, {
        token: session.token
      });

      setData(result);

    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }, [page, pageNum, query, filters, session.token]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void load();
    }, 0);

    return () => clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    if (!["dashboard", "incidents"].includes(page)) return undefined;
    const refreshTimer = setInterval(() => void load(), 30_000);
    return () => clearInterval(refreshTimer);
  }, [load, page]);

  // =====================================================
  // OPEN CASE DETAILS
  // =====================================================

  const openCase = useCallback(async (caseId) => {
    try {
      const result = await apiRequest(
        `/incidents/${encodeURIComponent(caseId)}`,
        { token: session.token }
      );

      const incident = result.incident;

      setSelected(incident);
      setSelectedStatus(incident.status || "Submitted");
      setStatusNote("");
      setError("");

    } catch (err) {
      setError(err.message);
    }
  }, [session.token]);

  useEffect(() => {
    if (page !== "cases" || !linkedCaseId) {
      return undefined;
    }

    const timer = setTimeout(() => {
      void openCase(linkedCaseId);
    }, 0);

    return () => clearTimeout(timer);
  }, [page, linkedCaseId, openCase]);

  // =====================================================
  // ADMIN: UPDATE CASE STATUS AND REMARKS
  // =====================================================

  const saveStatusUpdate = async (event) => {
    event.preventDefault();

    if (!selected) {
      setError("Please select a case first.");
      return;
    }

    if (!statuses.includes(selectedStatus)) {
      setError("Please select a valid case status.");
      return;
    }

    if (statusNote.trim().length > 1000) {
      setError("Investigation remarks cannot exceed 1000 characters.");
      return;
    }

    setSavingStatus(true);
    setError("");
    setMessage("");

    try {
      const result = await apiRequest(
        `/incidents/${encodeURIComponent(selected.caseId)}/status`,
        {
          method: "PATCH",
          token: session.token,
          body: JSON.stringify({
            status: selectedStatus,
            note: statusNote.trim()
          })
        }
      );

      const emailMessage = result.emailStatus === "sent"
        ? " Status email accepted by the mail server."
        : result.emailStatus === "unavailable"
          ? " Status email not sent because SMTP is not configured."
          : result.emailStatus === "failed"
            ? " Status email delivery failed; the case update was saved."
            : "";
      setMessage(`${result.message || `Case ${selected.caseId} updated successfully.`}${emailMessage}`);

      setStatusNote("");

      // Update the selected case immediately
      if (result.incident) {
        setSelected(result.incident);
        setSelectedStatus(result.incident.status);
      }

      // Refresh the incident list
      await load();

      // Reload the latest case details and history
      await openCase(selected.caseId);

    } catch (err) {
      setError(err.message);
    } finally {
      setSavingStatus(false);
    }
  };

  const updateStatusFromList = async (incident, status) => {
    if (!statuses.includes(status) || status === incident.status) return;
    setSavingStatus(true);
    setError("");
    setMessage("");
    try {
      const result = await apiRequest(`/incidents/${encodeURIComponent(incident.caseId)}/status`, {
        method: "PATCH",
        token: session.token,
        body: JSON.stringify({ status })
      });
      const mailNotice = result.emailStatus === "sent"
        ? " Status email accepted by the mail server."
        : result.emailStatus === "unavailable"
          ? " SMTP is not configured, so no status email was sent."
          : result.emailStatus === "failed"
            ? " Email delivery failed; the case status was saved."
            : "";
      setMessage(`${incident.caseId} updated to ${status}.${mailNotice}`);
      setStatusDrafts((current) => {
        const next = { ...current };
        delete next[incident.caseId];
        return next;
      });
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingStatus(false);
    }
  };

  const downloadFilteredReport = async () => {
    const params = new URLSearchParams();
    if (query) params.set("search", query);
    Object.entries(filters).forEach(([key, value]) => {
      if (value && value !== "All") params.set(key, value);
    });
    try {
      await downloadEvidence(`/admin/incidents/export?${params}`, session.token, "SentinelX-filtered-incidents.pdf");
    } catch (err) {
      setError(err.message);
    }
  };

  // =====================================================
  // ADMIN: ASSIGN CASE TO SELF
  // =====================================================

  const assignSelf = async (caseId) => {
    try {
      await apiRequest(
        `/admin/incidents/${encodeURIComponent(caseId)}/assign`,
        {
          method: "POST",
          token: session.token,
          body: JSON.stringify({
            userId: session.user.id
          })
        }
      );

      setMessage("Case assigned to you.");

      await openCase(caseId);
      await load();

    } catch (err) {
      setError(err.message);
    }
  };

  // =====================================================
  // ADMIN: ADD INVESTIGATION NOTE
  // =====================================================

  const addNote = async () => {
    if (!selected || note.trim().length < 2) {
      setError("Investigation note must contain at least 2 characters.");
      return;
    }

    try {
      const result = await apiRequest(
        `/admin/incidents/${encodeURIComponent(selected.caseId)}/notes`,
        {
          method: "POST",
          token: session.token,
          body: JSON.stringify({ note: note.trim() })
        }
      );

      setNote("");
      setMessage(result.emailStatus === "sent"
        ? "Investigation note saved. Notification email accepted by the mail server."
        : result.emailStatus === "unavailable"
          ? "Investigation note saved. SMTP is not configured; no email was sent."
          : result.emailStatus === "failed"
            ? "Investigation note saved. Email delivery failed."
            : "Investigation note saved.");

      await openCase(selected.caseId);

    } catch (err) {
      setError(err.message);
    }
  };

  // =====================================================
  // ADMIN: AI ASSESSMENT
  // =====================================================

  const assess = async (caseId, refresh = false) => {
    setBusy(true);
    setError("");

    try {
      const result = await apiRequest(
        `/admin/incidents/${encodeURIComponent(caseId)}/assess`,
        {
          method: "POST",
          token: session.token,
          body: JSON.stringify({ refresh })
        }
      );

      setMessage(
        result.cached
          ? "Showing the saved assessment."
          : "Preliminary AI assessment saved."
      );

      await openCase(caseId);
      await load();

    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  // =====================================================
  // ADMIN: GENERATE UPDATED ACKNOWLEDGEMENT
  // =====================================================

  const generateUpdatedReport = async (caseId) => {
    setBusy(true);
    setError("");

    try {
      await apiRequest(
        `/admin/incidents/${encodeURIComponent(caseId)}/acknowledgement`,
        {
          method: "POST",
          token: session.token
        }
      );

      await downloadAcknowledgement(caseId, session.token);

      setMessage("Updated acknowledgement generated and downloaded.");

      await openCase(caseId);

    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  // =====================================================
  // ADMIN: ACTIVATE / DEACTIVATE USER
  // =====================================================

  const toggleUser = async (user) => {
    try {
      await apiRequest(
        `/admin/users/${user._id}/status`,
        {
          method: "PATCH",
          token: session.token,
          body: JSON.stringify({
            isActive: user.isActive === false
          })
        }
      );

      setMessage(
        `Account ${
          user.isActive === false ? "activated" : "deactivated"
        }.`
      );

      await load();

    } catch (err) {
      setError(err.message);
    }
  };

  // =====================================================
  // ADMIN: UPDATE PROFILE
  // =====================================================

  const saveProfile = async (event) => {
    event.preventDefault();

    try {
      const result = await apiRequest(
        "/auth/profile",
        {
          method: "PATCH",
          token: session.token,
          body: JSON.stringify({
            name: profileName
          })
        }
      );

      window.dispatchEvent(
        new CustomEvent("cybertrace:profile", {
          detail: result.user
        })
      );

      setMessage(`Profile saved for ${result.user.name}.`);

    } catch (err) {
      setError(err.message);
    }
  };

  const checkIntegration = async (integration) => {
    const path = integration === "gemini" ? "/admin/settings/gemini/test" : "/admin/settings/smtp/verify";
    setCheckingIntegration(integration);
    setError("");
    setMessage("");
    try {
      const result = await apiRequest(path, { method: "POST", token: session.token });
      setMessage(integration === "gemini" ? `Gemini is working with ${result.model}.` : result.message);
    } catch (err) {
      setError(err.message);
    } finally {
      setCheckingIntegration("");
    }
  };

  // =====================================================
  // ADMIN DASHBOARD
  // =====================================================

  if (page === "dashboard") {
    return (
      <div className="dashboard workspace-content">

        <div className="workspace-welcome">
          <div>
            <div className="live-label">
              <span /> SYSTEM OVERVIEW
            </div>

            <h2>Administrator dashboard</h2>

            <p>
              Live incident and investigation totals from the case database.
            </p>
          </div>

          <div className="workspace-toolbar">
            <Button onClick={load} disabled={busy}>
              <RefreshCw size={16} /> Refresh
            </Button>
            <Button onClick={() => downloadEvidence("/admin/incidents/export", session.token, "SentinelX-complete-incident-report.pdf").catch((err) => setError(err.message))}>
              <Download size={16} /> Download complete report
            </Button>
          </div>
        </div>

        <Notice error={error} />

        {message && (
          <div className="workspace-success">
            <CheckCircle size={17} />
            {message}
          </div>
        )}

        <div className="stats-grid">
          {[
            ["Total Cases", data?.stats?.total, FileWarning],
            ["Pending", data?.stats?.pending, AlertCircle],
            ["Under Investigation", data?.stats?.investigating, BrainCircuit],
            ["Resolved", data?.stats?.resolved, ShieldCheck],
            ["Closed", data?.stats?.closed, ClipboardList],
            ["Registered Users", data?.stats?.users, Users]
          ].map(([label, value, Icon]) => (
            <div className="stat-card" key={label}>
              <div className="stat-top">
                <div className="stat-icon blue">
                  <Icon size={20} />
                </div>
              </div>

              <p>{label}</p>
              <h2>{busy && !data ? "..." : value ?? 0}</h2>
              <span className="stat-description">
                Live database count
              </span>
            </div>
          ))}
        </div>

        <div className="middle-grid">

          <Box
            title="Incidents by category"
            subtitle="Counts grouped from saved reports"
          >
            {data?.categories?.length ? (
              <div className="workspace-list">
                {data.categories.map((entry) => (
                  <div className="workspace-list-row" key={entry._id}>
                    <span>{entry._id}</span>
                    <strong>{entry.count}</strong>
                  </div>
                ))}
              </div>
            ) : (
              <p className="empty-state">
                No incident categories to show yet.
              </p>
            )}
          </Box>

          <Box
            title="Recent reports"
            subtitle="Latest submitted incident records"
          >
            {data?.recent?.length ? (
              <div className="workspace-list">
                {data.recent.map((incident) => (
                  <button
                    className="workspace-list-row workspace-row-button"
                    key={incident._id}
                    onClick={() =>
                      navigate(
                        `/admin/cases?caseId=${encodeURIComponent(incident.caseId)}`
                      )
                    }
                  >
                    <span>
                      <b>{incident.caseId}</b>
                      <small>
                        {incident.incidentType} · {incident.victimName}
                      </small>
                    </span>

                    <strong>{incident.status}</strong>
                  </button>
                ))}
              </div>
            ) : (
              <p className="empty-state">
                No incidents have been submitted.
              </p>
            )}
            <button className="text-button" onClick={() => navigate("/admin/incidents")}>
              View all incidents
            </button>
          </Box>

          <Box
            title="Recent user activity"
            subtitle="Newest registered user accounts"
          >
            {data?.recentUsers?.length ? (
              <div className="workspace-list">
                {data.recentUsers.map((user) => (
                  <div className="workspace-list-row" key={user._id}>
                    <span>
                      <b>{user.name}</b>
                      <small>{user.email}</small>
                    </span>

                    <small>
                      {new Date(user.createdAt).toLocaleDateString()}
                    </small>
                  </div>
                ))}
              </div>
            ) : (
              <p className="empty-state">
                No user activity to show.
              </p>
            )}
          </Box>

          <Box
            title="Risk overview"
            subtitle="Reported risk classifications stored on cases"
          >
            {data?.risks?.length ? (
              data.risks.map((item) => (
                <div className="analytics-row" key={item._id}>
                  <span>{item._id || "Unassessed"}</span>
                  <b>{item.count}</b>
                </div>
              ))
            ) : (
              <p className="empty-state">
                No risk data available.
              </p>
            )}
          </Box>

        </div>
      </div>
    );
  }

  // =====================================================
  // INCIDENTS / CASE MANAGEMENT / INVESTIGATION
  // =====================================================

  if (["incidents", "cases", "investigation"].includes(page)) {
    const title =
      page === "incidents"
        ? "All incidents"
        : page === "investigation"
          ? "AI investigation"
          : "Case management";

    return (
      <div className="dashboard workspace-content">

        <Notice error={error} />

        {message && (
          <div className="workspace-success">
            <CheckCircle size={17} />
            {message}
          </div>
        )}

        <Box
          title={title}
          subtitle="Search and review incident records. Select a case to inspect details, history and evidence."
        >

          <form
            className="workspace-filters"
            onSubmit={(e) => {
              e.preventDefault();
              setPageNum(1);
              setQuery(searchText);
            }}
          >
            <label>
              <span>Search</span>
              <input
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Case ID, name, category, transaction..."
              />
            </label>

            {page === "incidents" && (
              <>
                <label>
                  <span>Status</span>
                  <select
                    value={filters.status}
                    onChange={(e) =>
                      setFilters({
                        ...filters,
                        status: e.target.value
                      })
                    }
                  >
                    <option>All</option>
                    {statuses.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </label>

                <label>
                  <span>Category</span>
                  <select
                    value={filters.incidentType}
                    onChange={(e) =>
                      setFilters({
                        ...filters,
                        incidentType: e.target.value
                      })
                    }
                  >
                    <option>All</option>
                    {[
                      "Online Financial Fraud",
                      "UPI Fraud",
                      "Banking Fraud",
                      "Phishing",
                      "Identity Theft",
                      "Account Hacking",
                      "Cyberstalking",
                      "Investment Scams",
                      "Job Scams",
                      "Malware",
                      "Online Shopping Scam",
                      "Social Media Fraud",
                      "Social Media Harassment",
                      "Cyber Harassment",
                      "Other"
                    ].map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </label>

                <label>
                  <span>Risk</span>
                  <select
                    value={filters.severity}
                    onChange={(e) =>
                      setFilters({
                        ...filters,
                        severity: e.target.value
                      })
                    }
                  >
                    <option>All</option>
                    {["Unassessed", "Low", "Medium", "High", "Critical"].map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </label>
                <label>
                  <span>From date</span>
                  <input type="date" value={filters.fromDate} onChange={(e) => setFilters({ ...filters, fromDate: e.target.value })} />
                </label>
                <label>
                  <span>To date</span>
                  <input type="date" value={filters.toDate} min={filters.fromDate || undefined} onChange={(e) => setFilters({ ...filters, toDate: e.target.value })} />
                </label>
              </>
            )}

            <Button type="submit">
              <Search size={15} /> Search
            </Button>
          </form>

          {page === "incidents" && (
            <div className="workspace-toolbar">
              <Button onClick={downloadFilteredReport} disabled={busy}>
                <Download size={15} /> Download filtered report
              </Button>
            </div>
          )}

          {busy && !data ? (
            <p className="empty-state">
              Loading incident records...
            </p>
          ) : data?.incidents?.length ? (
            <>
              <div className="table-wrapper">
                <table>
                  <thead>
                    <tr>
                      <th>CASE ID</th>
                      <th>INCIDENT</th>
                      <th>REPORTER</th>
                      <th>RISK</th>
                      <th>STATUS</th>
                      <th>DATE</th>
                      <th>ACTIONS</th>
                    </tr>
                  </thead>

                  <tbody>
                    {data.incidents.map((incident) => (
                      <tr key={incident._id}>
                        <td className="case-id">
                          {incident.caseId}
                        </td>

                        <td>{incident.incidentType}</td>

                        <td>
                          {incident.userId?.name || incident.victimName}
                        </td>

                        <td>
                          <span
                            className={`severity ${String(
                              incident.severity || "Medium"
                            ).toLowerCase()}`}
                          >
                            {incident.severity || "Not assessed"}
                          </span>
                        </td>

                        <td>
                          <div className="workspace-actions">
                          <select
                            aria-label={`Update status for ${incident.caseId}`}
                            value={statusDrafts[incident.caseId] ?? incident.status}
                            disabled={savingStatus}
                            onChange={(event) => setStatusDrafts((current) => ({ ...current, [incident.caseId]: event.target.value }))}
                          >
                            {statuses.map((status) => <option key={status} value={status}>{status}</option>)}
                          </select>
                          <button
                            className="text-button"
                            disabled={savingStatus || (statusDrafts[incident.caseId] ?? incident.status) === incident.status}
                            onClick={() => updateStatusFromList(incident, statusDrafts[incident.caseId] ?? incident.status)}
                          >Update</button>
                          </div>
                        </td>

                        <td>
                          {new Date(
                            incident.createdAt
                          ).toLocaleDateString()}
                        </td>

                        <td>
                          <div className="workspace-actions">
                            <button
                              className="text-button"
                              onClick={() =>
                                navigate(
                                  `/admin/cases?caseId=${encodeURIComponent(incident.caseId)}`
                                )
                              }
                            >
                              Details
                            </button>

                            {page === "investigation" && (
                              <button
                                className="text-button"
                                disabled={busy}
                                onClick={() => assess(incident.caseId)}
                              >
                                Assess
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="pagination">
                <span>
                  {data.pagination?.total || 0} records
                </span>

                <button
                  disabled={pageNum <= 1}
                  onClick={() => setPageNum((v) => v - 1)}
                >
                  Previous
                </button>

                <span>
                  Page {pageNum} of {data.pagination?.pages || 1}
                </span>

                <button
                  disabled={
                    pageNum >= (data.pagination?.pages || 1)
                  }
                  onClick={() => setPageNum((v) => v + 1)}
                >
                  Next
                </button>
              </div>
            </>
          ) : (
            <p className="empty-state">
              No incidents match these filters.
            </p>
          )}

        </Box>

        {/* =================================================
            SELECTED CASE DETAILS
        ================================================= */}

        {selected && (
          <Box
            title={`Case ${selected.caseId}`}
            subtitle={`${selected.victimName} · ${selected.victimEmail} · ${selected.victimPhone}`}
          >

            <div className="case-detail-grid">
              <p>
                <b>Category:</b> {selected.incidentType}
              </p>

              <p>
                <b>Incident date:</b>{" "}
                {new Date(selected.incidentDate).toLocaleDateString()}
              </p>

              <p>
                <b>Payment method:</b> {selected.paymentMethod}
              </p>

              <p>
                <b>Reported loss:</b>{" "}
                ₹{Number(selected.financialLoss).toLocaleString("en-IN")}
              </p>

              <p>
                <b>Transaction reference:</b>{" "}
                {selected.transactionId || "Not provided"}
              </p>

              <p>
                <b>Current status:</b> {selected.status}
              </p>
            </div>

            <p className="case-description">
              {selected.description}
            </p>

            {/* =============================================
                UPDATE CASE STATUS FORM
            ============================================= */}

            <section className="panel workspace-panel">
              <div className="panel-heading">
                <div>
                  <h3>
                    <ClipboardList
                      size={19}
                      style={{
                        verticalAlign: "middle",
                        marginRight: "8px"
                      }}
                    />
                    Update Case Status
                  </h3>

                  <p>
                    Change the complaint status and record investigation remarks.
                  </p>
                </div>
              </div>

              <form
                className="settings-form"
                onSubmit={saveStatusUpdate}
              >
                <label>
                  Case ID

                  <input
                    type="text"
                    value={selected.caseId}
                    disabled
                  />
                </label>

                <label>
                  Current case status

                  <input
                    type="text"
                    value={selected.status}
                    disabled
                  />
                </label>

                <label>
                  New case status

                  <select
                    value={selectedStatus}
                    onChange={(e) =>
                      setSelectedStatus(e.target.value)
                    }
                    required
                  >
                    {statuses.map((status) => (
                      <option key={status} value={status}>
                        {status}
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  Investigation remarks

                  <textarea
                    value={statusNote}
                    onChange={(e) =>
                      setStatusNote(e.target.value)
                    }
                    maxLength={1000}
                    rows={4}
                    placeholder="Enter investigation remarks, actions taken, findings or reasons for changing the case status..."
                  />

                  <small>
                    {statusNote.length}/1000 characters
                  </small>
                </label>

                <Button
                  type="submit"
                  disabled={savingStatus}
                >
                  {savingStatus ? (
                    <>
                      <RefreshCw size={16} />
                      Saving status...
                    </>
                  ) : (
                    <>
                      <Save size={16} />
                      Save Status Update
                    </>
                  )}
                </Button>

              </form>
            </section>

            {/* =============================================
                CASE ACTIONS
            ============================================= */}

            <div className="workspace-actions">
              <Button onClick={() => assignSelf(selected.caseId)}>
                Assign to me
              </Button>

              <Button onClick={() => assess(selected.caseId)}>
                Run AI assessment
              </Button>

              {selected.aiAssessment && (
                <Button
                  onClick={() => assess(selected.caseId, true)}
                  disabled={busy}
                >
                  Rerun AI assessment
                </Button>
              )}

              <Button
                onClick={() =>
                  downloadAcknowledgement(
                    selected.caseId,
                    session.token
                  ).catch((err) => setError(err.message))
                }
              >
                <Download size={15} />
                Download acknowledgement
              </Button>

              <Button onClick={() => downloadEvidence(`/admin/incidents/export?caseId=${encodeURIComponent(selected.caseId)}`, session.token, `SentinelX-${selected.caseId}.pdf`).catch((err) => setError(err.message))}>
                <Download size={15} /> Download full incident report
              </Button>

              {selected.aiAssessment && (
                <Button
                  onClick={() =>
                    generateUpdatedReport(selected.caseId)
                  }
                  disabled={busy}
                >
                  Generate updated AI report
                </Button>
              )}
            </div>

            {/* =============================================
                AI ASSESSMENT
            ============================================= */}

            {selected.aiAssessment && (
              <div
                className={`assessment-card risk-${selected.aiAssessment.risk?.toLowerCase() || "unknown"}`}
              >
                <h4>
                  {selected.aiAssessment.risk ? `${selected.aiAssessment.risk} preliminary risk` : "Assessment incomplete"} -{" "}
                  {selected.aiAssessment.classification}
                </h4>

                <p>{selected.aiAssessment.summary}</p>

                <p>
                  Confidence:{" "}
                  {selected.aiAssessment.confidence || "Not specified"}
                  {" · "}
                  {selected.aiAssessment.assessedAt
                    ? new Date(
                        selected.aiAssessment.assessedAt
                      ).toLocaleString()
                    : ""}
                </p>

                <strong>Reasons</strong>
                <ul>
                  {selected.aiAssessment.reasons?.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>

                <strong>Suspicious indicators</strong>
                <ul>
                  {selected.aiAssessment.suspiciousIndicators?.map(
                    (item, i) => (
                      <li key={i}>{item}</li>
                    )
                  )}
                </ul>

                <strong>Evidence observations (metadata only)</strong>
                <ul>
                  {selected.aiAssessment.evidenceObservations?.map(
                    (item, i) => (
                      <li key={i}>{item}</li>
                    )
                  )}
                </ul>

                <strong>Recommended steps</strong>
                <ul>
                  {selected.aiAssessment.recommendedSteps?.map(
                    (item, i) => (
                      <li key={i}>{item}</li>
                    )
                  )}
                </ul>

                <strong>Victim safety recommendations</strong>
                <ul>
                  {selected.aiAssessment.victimSafetyRecommendations?.map(
                    (item, i) => (
                      <li key={i}>{item}</li>
                    )
                  )}
                </ul>

                <strong>Prevention suggestions</strong>
                <ul>
                  {selected.aiAssessment.preventionSuggestions?.map(
                    (item, i) => (
                      <li key={i}>{item}</li>
                    )
                  )}
                </ul>

                {selected.aiAssessment.analysisLimitations?.length > 0 && (
                  <>
                    <strong>Limitations</strong>
                    <ul>
                      {selected.aiAssessment.analysisLimitations.map(
                        (item, i) => (
                          <li key={i}>{item}</li>
                        )
                      )}
                    </ul>
                  </>
                )}

                <small>
                  AI generated assistance only; this is not proof of a
                  crime or an official finding.
                </small>
              </div>
            )}

            {/* =============================================
                PREVIOUS AI ASSESSMENTS
            ============================================= */}

            {selected.aiInvestigations?.length > 1 && (
              <>
                <h4 className="section-label">
                  Previous AI assessments
                </h4>

                <div className="workspace-list">
                  {selected.aiInvestigations
                    .slice(0, -1)
                    .reverse()
                    .map((item) => (
                      <div
                        className="workspace-list-row"
                        key={`${item.version}-${item.createdAt}`}
                      >
                        <span>
                          <b>
                            Version {item.version} · {item.risk} risk
                          </b>

                          <small>
                            {item.createdAt
                              ? new Date(
                                  item.createdAt
                                ).toLocaleString()
                              : ""}
                            {" · "}
                            {item.summary}
                          </small>
                        </span>
                      </div>
                    ))}
                </div>
              </>
            )}

            {/* =============================================
                INVESTIGATION HISTORY
            ============================================= */}

            <h4 className="section-label">
              Investigation history
            </h4>

            {selected.investigationHistory?.length ? (
              <ol className="case-timeline">
                {selected.investigationHistory.map((entry, index) => (
                  <li
                    key={`${entry.changedAt}-${index}`}
                  >
                    <b>{entry.status}</b>

                    <span>
                      {entry.changedAt
                        ? new Date(entry.changedAt).toLocaleString()
                        : "Date unavailable"}
                    </span>

                    {entry.note && <p>{entry.note}</p>}
                  </li>
                ))}
              </ol>
            ) : (
              <p className="empty-state">
                No status changes have been recorded.
              </p>
            )}

            {/* =============================================
                INVESTIGATION NOTES
            ============================================= */}

            <h4 className="section-label">
              Investigation notes
            </h4>

            {selected.investigationNotes?.map((entry, index) => (
              <p
                className="note-entry"
                key={`${entry.createdAt}-${index}`}
              >
                {entry.note}

                <small>
                  {entry.createdAt
                    ? new Date(entry.createdAt).toLocaleString()
                    : ""}
                </small>
              </p>
            ))}

            <div className="inline-form">
              <textarea
                value={note}
                maxLength={4000}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Add a case note..."
              />

              <Button
                type="button"
                onClick={addNote}
              >
                Save note
              </Button>
            </div>

            {/* =============================================
                EVIDENCE
            ============================================= */}

            {selected.evidence?.length > 0 && (
              <>
                <h4 className="section-label">
                  Evidence
                </h4>

                {selected.evidence.map((file) => (
                  <button
                    className="evidence-link"
                    key={file.storageName}
                    onClick={() =>
                      downloadEvidence(
                        `/admin/evidence/${encodeURIComponent(file.storageName)}`,
                        session.token,
                        file.fileName
                      ).catch((err) => setError(err.message))
                    }
                  >
                    <Download size={15} />
                    {file.fileName}
                  </button>
                ))}
              </>
            )}

          </Box>
        )}
      </div>
    );
  }

  // =====================================================
  // ADMIN NOTIFICATIONS / ACTIVITY
  // =====================================================

  if (page === "notifications") {
    return (
      <div className="dashboard workspace-content">
        <Notice error={error} />

        <Box
          title="Administrator activity"
          subtitle="Recent complaint, status and AI assessment events from saved case records."
        >
          {busy && !data ? (
            <p className="empty-state">
              Loading activity...
            </p>
          ) : data?.activities?.length ? (
            <div className="workspace-list">
              {data.activities.map((item) => (
                <button
                  className="workspace-list-row workspace-row-button"
                  key={item.id}
                  onClick={() =>
                    navigate(
                      `/admin/cases?caseId=${encodeURIComponent(item.caseId)}`
                    )
                  }
                >
                  <span>
                    <b>
                      {item.type} · {item.caseId}
                    </b>

                    <small>{item.detail}</small>
                  </span>

                  <small>
                    {new Date(item.at).toLocaleString()}
                  </small>
                </button>
              ))}
            </div>
          ) : (
            <p className="empty-state">
              No recent system activity.
            </p>
          )}
        </Box>
      </div>
    );
  }

  // =====================================================
  // ADMIN USER MANAGEMENT
  // =====================================================

  if (page === "users") {
    return (
      <div className="dashboard workspace-content">
        <Notice error={error} />

        {message && (
          <div className="workspace-success">
            <CheckCircle size={17} />
            {message}
          </div>
        )}

        <Box
          title="User management"
          subtitle="Search accounts, check status, and deactivate or reactivate user access."
        >
          <form
            className="workspace-filters"
            onSubmit={(e) => {
              e.preventDefault();
              setQuery(searchText);
            }}
          >
            <label>
              <span>Search users</span>

              <input
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Name or email"
              />
            </label>

            <Button type="submit">
              <Search size={15} /> Search
            </Button>
          </form>

          {data?.users?.length ? (
            <div className="table-wrapper">
              <table>
                <thead>
                  <tr>
                    <th>NAME</th>
                    <th>EMAIL</th>
                    <th>JOINED</th>
                    <th>ACCOUNT STATUS</th>
                    <th>ACTION</th>
                  </tr>
                </thead>

                <tbody>
                  {data.users.map((user) => (
                    <tr key={user._id}>
                      <td>{user.name}</td>
                      <td>{user.email}</td>

                      <td>
                        {new Date(
                          user.createdAt
                        ).toLocaleDateString()}
                      </td>

                      <td>
                        {user.isActive === false
                          ? "Deactivated"
                          : "Active"}
                      </td>

                      <td>
                        <button
                          className="text-button"
                          onClick={() => toggleUser(user)}
                        >
                          {user.isActive === false
                            ? "Reactivate"
                            : "Deactivate"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="empty-state">
              No user accounts found.
            </p>
          )}
        </Box>
      </div>
    );
  }

  // =====================================================
  // ADMIN EVIDENCE VAULT
  // =====================================================

  if (page === "evidence") {
    return (
      <div className="dashboard workspace-content">
        <Notice error={error} />

        <Box
          title="Evidence vault"
          subtitle="Evidence files are private and served only after administrator authorization."
        >
          {data?.evidence?.length ? (
            <div className="workspace-list">
              {data.evidence.map((file) => (
                <div
                  className="workspace-list-row"
                  key={`${file.storageName}-${file.caseId}`}
                >
                  <span>
                    <b>{file.fileName}</b>

                    <small>
                      {file.caseId} · {file.incidentType} ·{" "}
                      {file.fileType} ·{" "}
                      {Math.ceil(file.size / 1024)} KB
                    </small>
                  </span>

                  <button
                    className="text-button"
                    onClick={() =>
                      downloadEvidence(
                        `/admin/evidence/${encodeURIComponent(file.storageName)}`,
                        session.token,
                        file.fileName
                      ).catch((err) => setError(err.message))
                    }
                  >
                    <Download size={15} /> Download
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="empty-state">
              No evidence has been uploaded.
            </p>
          )}
        </Box>
      </div>
    );
  }

  // =====================================================
  // ADMIN ANALYTICS
  // =====================================================

  if (page === "analytics") {
    return (
      <div className="dashboard workspace-content">
        <Notice error={error} />

        <div className="middle-grid">

          <Box title="Incidents by category">
            {data?.analytics?.byCategory?.length ? (
              data.analytics.byCategory.map((item) => (
                <div className="analytics-row" key={item._id}>
                  <span>{item._id}</span>
                  <b>{item.count}</b>

                  <small>
                    ₹{Number(item.loss).toLocaleString("en-IN")} reported loss
                  </small>
                </div>
              ))
            ) : (
              <p className="empty-state">
                No category data available.
              </p>
            )}
          </Box>

          <Box title="Case status distribution">
            {data?.analytics?.byStatus?.length ? (
              data.analytics.byStatus.map((item) => (
                <div className="analytics-row" key={item._id}>
                  <span>{item._id}</span>
                  <b>{item.count}</b>
                </div>
              ))
            ) : (
              <p className="empty-state">
                No status data available.
              </p>
            )}
          </Box>

        </div>

        <Box title="Monthly incident trend">
          {data?.analytics?.byMonth?.length ? (
            <div className="workspace-list">
              {data.analytics.byMonth.map((item) => (
                <div
                  className="workspace-list-row"
                  key={item._id}
                >
                  <span>{item._id}</span>
                  <strong>{item.count} reports</strong>
                </div>
              ))}
            </div>
          ) : (
            <p className="empty-state">
              No monthly data available.
            </p>
          )}

          <p className="analytics-total">
            Reported loss total: ₹
            {Number(
              data?.analytics?.financial?.totalLoss || 0
            ).toLocaleString("en-IN")}
            {" · "}
            Average: ₹
            {Math.round(
              data?.analytics?.financial?.averageLoss || 0
            ).toLocaleString("en-IN")}
          </p>
        </Box>
      </div>
    );
  }

  // =====================================================
  // ADMIN SETTINGS
  // =====================================================

  return (
    <div className="dashboard workspace-content">
      <Notice error={error} />

      {message && (
        <div className="workspace-success">
          <CheckCircle size={17} />
          {message}
        </div>
      )}

      <Box
        title="Administrator settings"
        subtitle="Update your account details and review backend integration status."
      >
        <form
          className="settings-form"
          onSubmit={saveProfile}
        >
          <label>
            Administrator name

            <input
              value={profileName}
              onChange={(e) => setProfileName(e.target.value)}
              minLength={2}
              maxLength={100}
              required
            />
          </label>

          <label>
            Email address

            <input
              value={data?.user?.email || session.user.email}
              disabled
            />
          </label>

          <Button type="submit">
            Save profile
          </Button>
        </form>

        <div className="settings-status">
          <p>
            <b>Database:</b>{" "}
            {data?.settings?.databaseConnected
              ? "Connected"
              : "Unavailable"}
          </p>

          <p>
            <b>Gemini:</b>{" "}
            {data?.settings?.geminiEnabled
              ? `Enabled · ${data.settings.geminiModel}`
              : "Not configured · add GEMINI_API_KEY on the backend"}
          </p>

          <p>
            <b>Email:</b>{" "}
            {data?.settings?.smtpConfigured
              ? "SMTP settings are present; verify the connection below."
              : "Not configured Â· set SMTP settings in the root .env"}
          </p>

          <p>
            <b>Evidence uploads:</b>{" "}
            PDF, JPG, PNG, plain text · up to 10 MB per file
          </p>
        </div>

        <div className="settings-integration-actions">
          <Button type="button" onClick={() => checkIntegration("gemini")} disabled={Boolean(checkingIntegration)}>
            {checkingIntegration === "gemini" ? "Testing Gemini…" : "Test Gemini API"}
          </Button>
          <Button type="button" onClick={() => checkIntegration("smtp")} disabled={Boolean(checkingIntegration)}>
            {checkingIntegration === "smtp" ? "Verifying SMTP…" : "Verify email connection"}
          </Button>
        </div>

        <p className="security-caption">
          AI assessments are advisory. Secrets and provider credentials
          are managed only through the backend environment.
        </p>
      </Box>
    </div>
  );
}
