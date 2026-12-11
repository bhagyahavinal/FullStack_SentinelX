import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Shield, Eye, EyeOff, AlertCircle, LoaderCircle, ShieldCheck, Globe2 } from "lucide-react";
import "./AuthScreen.css";
import { apiRequest } from "./services/api";
import { firebaseConfigured, googleSignIn } from "./services/firebase";

export default function AuthScreen({ onAuthenticated }) {
  const [searchParams] = useSearchParams();
  const [mode, setMode] = useState("login");
  const [role, setRole] = useState(() => searchParams.get("role") === "admin" ? "admin" : "user");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [googleLoading, setGoogleLoading] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      const endpoint = mode === "register" ? "register" : "login";
      const data = await apiRequest(`/auth/${endpoint}`, {
        method: "POST",
        body: JSON.stringify(mode === "register" ? { name, email, password } : { email, password }),
      });
      if (!data.success) throw new Error(data.message || "Authentication failed.");
      if (mode === "register") {
        setMode("login");
        setRole("user");
        setPassword("");
        setError("");
        setNotice(data.emailStatus === "sent"
          ? "Account created. The mail server accepted the confirmation email. Sign in to continue."
          : data.emailStatus === "unavailable"
            ? "Account created. SMTP email is not configured; you can sign in now."
            : data.emailStatus === "failed"
              ? "Account created, but confirmation email delivery failed. You can sign in now."
              : "Account created. Sign in to continue.");
        return;
      }
      if (role === "admin" && data.user.role !== "admin") {
        throw new Error("This account does not have administrator access.");
      }
      setNotice("");
      onAuthenticated({ token: data.token, user: data.user });
    } catch (err) {
      setError(err.message || "Unable to connect to the server.");
    } finally {
      setLoading(false);
    }
  };

  const signInWithGoogle = async () => {
    setGoogleLoading(true); setError(""); setNotice("");
    try {
      const idToken = await googleSignIn();
      const data = await apiRequest("/auth/firebase", { method: "POST", body: JSON.stringify({ idToken }) });
      if (!data.success || data.user.role !== "user") throw new Error("Google Sign-In is only available for standard user accounts.");
      onAuthenticated({ user: data.user });
    } catch (err) {
      setError(err.code === "auth/popup-closed-by-user" ? "Google sign-in was cancelled." : err.message || "Google sign-in failed.");
    } finally { setGoogleLoading(false); }
  };

  return <main className="auth-screen">
    <aside className="auth-hero-copy">
      <p className="auth-eyebrow">SENTINELX SECURITY INTELLIGENCE</p>
      <h2>Investigate with clarity. Protect with confidence.</h2>
      <p>AI-assisted cybercrime triage, secure evidence handling, and clear case tracking in one workspace.</p>
      <button type="button" onClick={() => { setMode("register"); setError(""); setNotice(""); }}>Create a user account</button>
    </aside>
    <div className="auth-visual" aria-hidden="true">
      <div className="auth-globe"><Globe2 size={130} strokeWidth={0.7} /></div>
      <div className="auth-shield"><ShieldCheck size={74} strokeWidth={1.15} /></div>
      <span className="auth-orbit-node node-one"><Shield size={17} /></span>
      <span className="auth-orbit-node node-two"><span /></span>
    </div>
    <section className="auth-card">
      <Link className="auth-back-home" to="/">← Back to home</Link>
      <div className="auth-brand"><span><Shield size={24} /></span><div><b>Sentinel<em>X</em></b><small>AI-POWERED CYBERCRIME INTELLIGENCE</small></div></div>
      <div className="auth-heading"><p className="auth-eyebrow">{mode === "login" ? "SECURE WORKSPACE ACCESS" : "CREATE YOUR ACCOUNT"}</p><h1>{mode === "login" ? "Welcome back" : "Join SentinelX"}</h1><p>{mode === "login" ? "Sign in to report incidents and track investigations." : "Create a personal account to report and follow your case."}</p></div>
      {mode === "login" && <div className="auth-role-picker" aria-label="Choose sign in workspace">
        <button type="button" className={role === "user" ? "selected" : ""} onClick={() => setRole("user")}>User login</button>
        <button type="button" className={role === "admin" ? "selected" : ""} onClick={() => setRole("admin")}>Admin login</button>
      </div>}
      {notice && <div className="auth-notice">{notice}</div>}
      {error && <div className="auth-error"><AlertCircle size={18} />{error}</div>}
      <form onSubmit={submit} className="auth-form">
        {mode === "register" && <label>Full name<input autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" minLength={2} maxLength={100} required /></label>}
        <label>Email address<input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" required /></label>
        <label>Password<div className="password-wrap"><input type={showPassword ? "text" : "password"} autoComplete={mode === "login" ? "current-password" : "new-password"} minLength={mode === "register" ? 8 : undefined} maxLength={128} value={password} onChange={(e) => setPassword(e.target.value)} placeholder={mode === "register" ? "At least 8 characters" : "Enter your password"} required /><button type="button" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword(!showPassword)}>{showPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button></div></label>
        <button className="auth-submit" disabled={loading}>{loading && <LoaderCircle size={17} className="auth-spinner" />}{loading ? "Please wait…" : mode === "login" ? "Sign in" : "Create account"}</button>
      </form>
      {mode === "login" && role === "user" && <div className="google-auth"><div className="auth-divider"><span>or</span></div><button type="button" className="google-signin" onClick={signInWithGoogle} disabled={loading || googleLoading || !firebaseConfigured}>{googleLoading && <LoaderCircle size={17} className="auth-spinner" />}Continue with Google</button>{!firebaseConfigured && <small>Google Sign-In is unavailable until Firebase frontend settings are configured.</small>}</div>}
      <p className="auth-switch">{mode === "login" ? "New to SentinelX?" : "Already have an account?"} <button type="button" onClick={() => { setMode(mode === "login" ? "register" : "login"); setError(""); setNotice(""); }}>{mode === "login" ? "Create an account" : "Sign in"}</button></p>
      <p className="auth-note">AI assessments support preliminary review and do not replace official investigations.</p>
    </section>
  </main>;
}
