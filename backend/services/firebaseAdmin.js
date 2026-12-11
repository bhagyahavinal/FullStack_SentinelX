import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { readFileSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = fileURLToPath(new URL("../../", import.meta.url));

function loadServiceAccount() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (raw) return JSON.parse(raw);

  const encoded = process.env.FIREBASE_SERVICE_ACCOUNT_BASE64;
  if (encoded) return JSON.parse(Buffer.from(encoded, "base64").toString("utf8"));

  const credentialPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  if (!credentialPath) return null;
  const absolutePath = isAbsolute(credentialPath)
    ? credentialPath
    : resolve(projectRoot, credentialPath);
  return JSON.parse(readFileSync(absolutePath, "utf8"));
}

function firebaseAuth() {
  try {
    const serviceAccount = loadServiceAccount();
    if (!serviceAccount) return null;
    const app = getApps().find((item) => item.name === "sentinelx-auth")
      || getApps().find((item) => item.name === "cybertrace-auth")
      || initializeApp({ credential: cert(serviceAccount), projectId: serviceAccount.project_id }, "sentinelx-auth");
    return getAuth(app);
  } catch {
    return null;
  }
}

export const isFirebaseAdminConfigured = () => Boolean(
  process.env.FIREBASE_SERVICE_ACCOUNT_JSON ||
  process.env.FIREBASE_SERVICE_ACCOUNT_BASE64 ||
  process.env.GOOGLE_APPLICATION_CREDENTIALS
);
export async function verifyFirebaseToken(idToken) {
  const auth = firebaseAuth();
  if (!auth) {
    const error = new Error("Google Sign-In server setup is incomplete. Configure FIREBASE_SERVICE_ACCOUNT_JSON, FIREBASE_SERVICE_ACCOUNT_BASE64, or GOOGLE_APPLICATION_CREDENTIALS in the backend environment, then restart the backend.");
    error.status = 503;
    throw error;
  }
  return auth.verifyIdToken(idToken, true);
}
