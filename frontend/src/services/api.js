const configuredBase = import.meta.env.VITE_API_URL || "/api";
export const API_BASE = configuredBase.replace(/\/$/, "");

export async function apiRequest(path, { token, ...options } = {}) {
  const headers = new Headers(options.headers || {});
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (options.body && !(options.body instanceof FormData) && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(`${API_BASE}${path}`, { ...options, headers, credentials: "include" });
  const contentType = response.headers.get("content-type") || "";
  const data = contentType.includes("application/json") ? await response.json() : null;
  if (response.status === 401) window.dispatchEvent(new CustomEvent("cybertrace:unauthorized"));
  if (!response.ok) throw new Error(data?.message || `Request failed (${response.status}).`);
  return data;
}

export async function downloadEvidence(path, token, filename) {
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  const response = await fetch(`${API_BASE}${path}`, { headers, credentials: "include" });
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    if (response.status === 401) window.dispatchEvent(new CustomEvent("cybertrace:unauthorized"));
    throw new Error(data?.message || "Evidence download failed.");
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  // Let the browser start consuming the blob before revoking its object URL.
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadAcknowledgement(caseId, token) {
  return downloadEvidence(`/incidents/${encodeURIComponent(caseId)}/acknowledgement`, token, `CyberTrace-${caseId}.pdf`);
}
