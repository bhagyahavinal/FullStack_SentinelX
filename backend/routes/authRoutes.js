import express from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import User from "../models/User.js";
import { protect } from "../middleware/authMiddleware.js";
import { verifyFirebaseToken } from "../services/firebaseAdmin.js";
import { sendRegistrationEmail } from "../services/emailService.js";

const router = express.Router();
const cookieOptions = () => ({ httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: process.env.NODE_ENV === "production" ? "none" : "lax", maxAge: 24 * 60 * 60 * 1000, path: "/" });
const publicUser = (user) => ({ id: user._id, name: user.name, email: user.email, role: user.role });
const validEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

router.post("/register", async (req, res) => {
  try {
    const name = String(req.body?.name || "").trim();
    const email = String(req.body?.email || "").trim().toLowerCase();
    const password = req.body?.password;
    if (name.length < 2 || name.length > 100 || !validEmail(email) || typeof password !== "string" || password.length < 8 || password.length > 128) {
      return res.status(400).json({ success: false, message: "Provide a name, valid email, and password of 8–128 characters." });
    }
    if (await User.exists({ email })) return res.status(409).json({ success: false, message: "Email is already registered." });
    const user = await User.create({ name, email, password: await bcrypt.hash(password, 12), role: "user", isActive: true });
    const emailStatus = await sendRegistrationEmail(user);
    return res.status(201).json({ success: true, message: "Registration successful.", emailStatus, user: publicUser(user) });
  } catch (error) {
    if (error?.code === 11000) return res.status(409).json({ success: false, message: "Email is already registered." });
    console.error("Registration failed:", error.message);
    return res.status(500).json({ success: false, message: "Registration failed." });
  }
});

router.post("/login", async (req, res) => {
  try {
    const email = String(req.body?.email || "").trim().toLowerCase();
    const password = req.body?.password;
    if (!validEmail(email) || typeof password !== "string" || !process.env.JWT_SECRET) {
      return res.status(400).json({ success: false, message: "Email and password are required." });
    }
    const user = await User.findOne({ email });
    const validPassword = user && user.authProvider !== "google" && user.password && await bcrypt.compare(password, user.password);
    if (!validPassword) return res.status(401).json({ success: false, message: "Invalid email or password." });
    if (user.isActive === false) return res.status(403).json({ success: false, message: "This account has been deactivated." });
    const token = jwt.sign({ userId: user._id }, process.env.JWT_SECRET, { expiresIn: "1d", issuer: "sentinelx", audience: "sentinelx-client" });
    res.cookie("sentinelx_session", token, cookieOptions());
    return res.json({ success: true, user: publicUser(user) });
  } catch (error) {
    console.error("Login failed:", error.message);
    return res.status(500).json({ success: false, message: "Login failed." });
  }
});

router.post("/firebase", async (req, res) => {
  try {
    const idToken = String(req.body?.idToken || "");
    if (!idToken || idToken.length > 10_000) return res.status(400).json({ success: false, message: "A valid Google sign-in token is required." });
    if (!process.env.JWT_SECRET) return res.status(503).json({ success: false, message: "Authentication is temporarily unavailable." });
    const identity = await verifyFirebaseToken(idToken);
    const email = String(identity.email || "").toLowerCase().trim();
    if (!identity.email_verified || !validEmail(email) || !identity.uid) return res.status(401).json({ success: false, message: "A verified Google account is required." });
    let user = await User.findOne({ firebaseUid: identity.uid });
    if (!user && await User.exists({ email })) return res.status(409).json({ success: false, message: "An account already uses this email. Sign in with its existing method; automatic linking is disabled." });
    if (!user) {
      user = await User.create({ name: String(identity.name || email.split("@")[0]).trim().slice(0, 100), email, role: "user", isActive: true, authProvider: "google", firebaseUid: identity.uid });
    }
    if (user.role !== "user") return res.status(403).json({ success: false, message: "Google authentication is only available for standard user accounts." });
    if (user.isActive === false) return res.status(403).json({ success: false, message: "This account has been deactivated." });
    const token = jwt.sign({ userId: user._id }, process.env.JWT_SECRET, { expiresIn: "1d", issuer: "sentinelx", audience: "sentinelx-client" });
    res.cookie("sentinelx_session", token, cookieOptions());
    return res.json({ success: true, user: publicUser(user) });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ success: false, message: error.message });
    if (error?.code === 11000) return res.status(409).json({ success: false, message: "This Google account is already registered. Please sign in again." });
    const code = String(error?.code || "auth/unknown").slice(0, 80);
    console.warn(`Firebase token verification failed (${code}).`);
    const message = code === "auth/id-token-expired"
      ? "Your Google sign-in token expired. Try Google Sign-In again."
      : code === "auth/id-token-revoked"
        ? "Your Google sign-in session was revoked. Sign out of Google and try again."
        : ["auth/argument-error", "auth/invalid-id-token"].includes(code)
          ? "Google returned an invalid token. Check that the website and server use the same Firebase project, then retry."
          : ["auth/insufficient-permission", "app/invalid-credential", "auth/invalid-credential"].includes(code)
            ? "The Firebase service account cannot verify this sign-in. Check its project and Authentication permissions."
            : "Google authentication could not be verified. Try again or use email and password.";
    return res.status(401).json({ success: false, message: `${message} (${code})`, code });
  }
});

router.post("/logout", (_req, res) => {
  const clearOptions = cookieOptions();
  delete clearOptions.maxAge;
  res.clearCookie("sentinelx_session", clearOptions);
  res.clearCookie("cybertrace_session", clearOptions);
  return res.json({ success: true });
});

router.get("/profile", protect, (req, res) => res.json({ success: true, user: publicUser(req.user) }));

router.patch("/profile", protect, async (req, res) => {
  const name = String(req.body?.name || "").trim();
  if (name.length < 2 || name.length > 100) return res.status(400).json({ success: false, message: "Name must contain 2–100 characters." });
  req.user.name = name;
  await req.user.save();
  return res.json({ success: true, user: publicUser(req.user) });
});

export default router;
