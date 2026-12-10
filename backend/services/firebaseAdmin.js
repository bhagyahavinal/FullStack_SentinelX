import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

function firebaseAuth() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!raw) return null;
  try {
    const serviceAccount = JSON.parse(raw);
    const app = getApps().find((item) => item.name === "cybertrace-auth") || initializeApp({ credential: cert(serviceAccount), projectId: serviceAccount.project_id }, "cybertrace-auth");
    return getAuth(app);
  } catch {
    return null;
  }
}

export const isFirebaseAdminConfigured = () => Boolean(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
export async function verifyFirebaseToken(idToken) {
  const auth = firebaseAuth();
  if (!auth) {
    const error = new Error("Google Sign-In is not configured on the server.");
    error.status = 503;
    throw error;
  }
  return auth.verifyIdToken(idToken, true);
}
