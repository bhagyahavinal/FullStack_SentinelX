
import jwt from "jsonwebtoken";
import User from "../models/User.js";

export const protect = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    const cookieToken =
      req.headers.cookie?.split(/;\s*/).find((part) => part.startsWith("sentinelx_session="))?.slice("sentinelx_session=".length) ||
      req.headers.cookie?.split(/;\s*/).find((part) => part.startsWith("cybertrace_session="))?.slice("cybertrace_session=".length);
    const isBearer = Boolean(authHeader?.startsWith("Bearer "));
    const token = isBearer ? authHeader.slice(7).trim() : cookieToken ? decodeURIComponent(cookieToken) : "";
    if (!token) {
      return res.status(401).json({
        success: false,
        message: "Authentication required. Please log in.",
      });
    }
    if (!token || !process.env.JWT_SECRET) {
      return res.status(401).json({ success: false, message: "Authentication required." });
    }

    if (!isBearer && !["GET", "HEAD", "OPTIONS"].includes(req.method)) {
      const configuredOrigins = (process.env.CLIENT_URL || "http://localhost:5173").split(",").map((origin) => origin.trim());
      if (!req.get("origin") || !configuredOrigins.includes(req.get("origin"))) return res.status(403).json({ success: false, message: "Request origin is not authorized." });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    // userId is the canonical claim; id is accepted for already-issued legacy tokens.
    const subject = decoded.userId || decoded.id;
    const user = subject ? await User.findById(subject).select("-password") : null;

    if (!user || user.isActive === false) {
      return res.status(401).json({
        success: false,
        message: "Account not found or deactivated.",
      });
    }

    req.user = user;
    req.authToken = token;

    next();
  } catch (error) {
    return res.status(401).json({
      success: false,
      message: "Invalid or expired authentication token.",
    });
  }
};

export const adminOnly = (req, res, next) => {
  if (!req.user || req.user.role !== "admin") {
    return res.status(403).json({
      success: false,
      message: "Administrator access required.",
    });
  }

  next();
};
