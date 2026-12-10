import { initializeApp, getApps } from "firebase/app";
import { GoogleAuthProvider, getAuth, signInWithPopup, signOut } from "firebase/auth";

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};
export const firebaseConfigured = Object.values(config).every(Boolean);
let auth;
if (firebaseConfigured) {
  const app = getApps().length ? getApps()[0] : initializeApp(config);
  auth = getAuth(app);
}

export async function googleSignIn() {
  if (!auth) throw new Error("Google Sign-In needs Firebase frontend configuration. Email and password sign-in are available.");
  const result = await signInWithPopup(auth, new GoogleAuthProvider());
  return result.user.getIdToken();
}
export async function googleSignOut() {
  if (auth) await signOut(auth);
}
