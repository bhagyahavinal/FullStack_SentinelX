import assert from "node:assert/strict";
import { createServer } from "node:http";
import { app } from "../server.js";
import { assessIncident, askCyberSafetyAssistant, minimizeNarrative } from "../services/geminiService.js";
import { adminOnly } from "../middleware/authMiddleware.js";
import { isFirebaseAdminConfigured } from "../services/firebaseAdmin.js";
import { createAcknowledgement, createIncidentExport } from "../services/pdfService.js";
import { readFile, unlink } from "node:fs/promises";

const server = createServer(app);
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}`;
const checks = [
  ["health endpoint", async () => { const r = await fetch(`${baseUrl}/api/health`); const b = await r.json(); assert.equal(r.status, 503); assert.equal(b.success, false); assert.equal(b.database, "disconnected"); assert.equal(JSON.stringify(b).includes("GEMINI_API_KEY"), false); }],
  ["incidents API requires authentication", async () => assert.equal((await fetch(`${baseUrl}/api/incidents`)).status, 401)],
  ["admin API requires authentication", async () => assert.equal((await fetch(`${baseUrl}/api/admin/users`)).status, 401)],
  ["complete report export requires administrator authentication", async () => assert.equal((await fetch(`${baseUrl}/api/admin/incidents/export`)).status, 401)],
  ["notifications API requires authentication", async () => assert.equal((await fetch(`${baseUrl}/api/notifications`)).status, 401)],
  ["role guard rejects standard users", async () => {
    let status = 200;
    const response = { status(code) { status = code; return this; }, json(body) { return body; } };
    adminOnly({ user: { role: "user" } }, response, () => { throw new Error("Standard user passed admin guard."); });
    assert.equal(status, 403);
  }],
  ["invalid bearer tokens are rejected", async () => assert.equal((await fetch(`${baseUrl}/api/auth/profile`, { headers: { Authorization: "Bearer not-a-jwt" } })).status, 401)],
  ["Google login fails gracefully when Firebase is not configured", async () => {
    const previous = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    const previousBase64 = process.env.FIREBASE_SERVICE_ACCOUNT_BASE64;
    const previousPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;
    delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    delete process.env.FIREBASE_SERVICE_ACCOUNT_BASE64;
    delete process.env.GOOGLE_APPLICATION_CREDENTIALS;
    try { const response = await fetch(`${baseUrl}/api/auth/firebase`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idToken: "firebase-id-token" }) }); assert.equal(response.status, 503); }
    finally {
      if (previous !== undefined) process.env.FIREBASE_SERVICE_ACCOUNT_JSON = previous;
      if (previousBase64 !== undefined) process.env.FIREBASE_SERVICE_ACCOUNT_BASE64 = previousBase64;
      if (previousPath !== undefined) process.env.GOOGLE_APPLICATION_CREDENTIALS = previousPath;
    }
  }],
  ["Firebase Base64 service-account configuration is recognized", async () => {
    const previousJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    const previousBase64 = process.env.FIREBASE_SERVICE_ACCOUNT_BASE64;
    const previousPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;
    delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    delete process.env.GOOGLE_APPLICATION_CREDENTIALS;
    process.env.FIREBASE_SERVICE_ACCOUNT_BASE64 = Buffer.from('{"type":"service_account"}').toString("base64");
    try { assert.equal(isFirebaseAdminConfigured(), true); }
    finally {
      if (previousJson !== undefined) process.env.FIREBASE_SERVICE_ACCOUNT_JSON = previousJson;
      if (previousBase64 === undefined) delete process.env.FIREBASE_SERVICE_ACCOUNT_BASE64;
      else process.env.FIREBASE_SERVICE_ACCOUNT_BASE64 = previousBase64;
      if (previousPath !== undefined) process.env.GOOGLE_APPLICATION_CREDENTIALS = previousPath;
    }
  }],
  ["PDF service creates a valid private acknowledgement", async () => {
    const pdf = await createAcknowledgement({ caseId: "CT-SMOKE-TEST", createdAt: new Date(), incidentType: "Phishing", incidentDate: new Date(), status: "Pending", description: "A smoke test incident description containing sufficient report details.", financialLoss: 0, victimEmail: "smoke@example.test", victimPhone: "9998887777", evidence: [] });
    try { const buffer = await readFile(pdf.path); assert.equal(buffer.subarray(0, 4).toString(), "%PDF"); assert.ok(buffer.length > 1000); }
    finally { await unlink(pdf.path); }
  }],
  ["complete incident export creates a valid PDF from incident records", async () => {
    const pdf = await createIncidentExport([{ caseId: "CT-SMOKE-EXPORT", victimName: "Smoke User", victimEmail: "smoke@example.test", victimPhone: "9998887777", incidentType: "Phishing", incidentDate: new Date(), createdAt: new Date(), status: "Under Investigation", description: "A smoke test incident description with a saved investigation note.", financialLoss: 100, evidence: [{ fileName: "evidence.txt", fileType: "text/plain" }], investigationHistory: [{ status: "Pending", changedAt: new Date(), note: "Submitted" }] }]);
    assert.equal(pdf.subarray(0, 4).toString(), "%PDF");
    assert.ok(pdf.length > 1000);
  }],
  ["AI assessment reports missing API key without calling Gemini", async () => {
    const previous = process.env.GEMINI_API_KEY;
    process.env.GEMINI_API_KEY = "";
    try { await assert.rejects(assessIncident({}), (error) => error.status === 503 && /GEMINI_API_KEY/.test(error.message)); }
    finally { if (previous === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = previous; }
  }],
  ["AI assistance reports missing API key without calling Gemini", async () => {
    const previous = process.env.GEMINI_API_KEY;
    process.env.GEMINI_API_KEY = "";
    try { await assert.rejects(askCyberSafetyAssistant("How should I preserve evidence?"), (error) => error.status === 503 && /GEMINI_API_KEY/.test(error.message)); }
    finally { if (previous === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = previous; }
  }],
  ["AI input removes direct identifiers and sensitive numbers", async () => {
    const text = minimizeNarrative("Contact Jane Doe at jane@example.com or 98765 43210. OTP: 123456. Account number: 123456789012.", ["Jane Doe"]);
    assert.equal(text.includes("jane@example.com"), false);
    assert.equal(text.includes("98765"), false);
    assert.equal(text.includes("123456"), false);
    assert.equal(text.includes("Jane Doe"), false);
  }],
  ["unknown API returns JSON 404", async () => { const r = await fetch(`${baseUrl}/api/not-a-route`); const b = await r.json(); assert.equal(r.status, 404); assert.equal(b.success, false); }],
];

let failed = false;
try {
  for (const [name, run] of checks) {
    try { await run(); console.log(`PASS ${name}`); }
    catch (error) { failed = true; console.error(`FAIL ${name}: ${error.message}`); }
  }
} finally {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
}
if (failed) process.exitCode = 1;
