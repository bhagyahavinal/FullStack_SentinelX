
import express from "express";
import dotenv from "dotenv";
import cors from "cors";
import mongoose from "mongoose";
import { fileURLToPath, pathToFileURL } from "node:url";
import connectDB from "./config/db.js";

import incidentRoutes from "./routes/incidentRoutes.js";
import authRoutes from "./routes/authRoutes.js";
import adminRoutes from "./routes/adminRoutes.js";
import notificationRoutes from "./routes/notificationRoutes.js";
import { createRateLimit } from "./middleware/rateLimit.js";
import { verifySmtpConnection } from "./services/emailService.js";

// Backend and Vite both read the single project-root environment file.
dotenv.config({ path: fileURLToPath(new URL("../.env", import.meta.url)) });

const app = express();

app.set("trust proxy", 1);
app.disable("x-powered-by");

app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Cache-Control", "no-store");
  next();
});

const allowedOrigins = (process.env.CLIENT_URL || "http://localhost:5173")
  .split(",")
  .map((origin) => origin.trim());

app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }

    const error = new Error("Origin is not allowed by CORS.");
    error.status = 403;
    return callback(error);
  },
  credentials: true,
}));

app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true, limit: "1mb" }));

app.get("/", (_req, res) => {
  res.status(200).json({
    success: true,
    message: "Welcome to SentinelX API",
  });
});

app.get("/api", (_req, res) => {
  res.status(200).json({
    success: true,
    message: "SentinelX API is working!",
  });
});

app.get("/api/health", (_req, res) => {
  const connected = mongoose.connection.readyState === 1;

  return res.status(connected ? 200 : 503).json({
    success: connected,
    status: connected ? "ok" : "unavailable",
    database: connected ? "connected" : "disconnected",
  });
});

app.get("/api/test", (_req, res) => {
  res.json({
    success: true,
    message: "SentinelX API is working.",
  });
});

// Authentication
const authRateLimit = createRateLimit({
  windowMs: 15 * 60_000,
  max: 30,
  message: "Too many authentication attempts. Try again later.",
});

app.post("/api/auth/register", authRateLimit);
app.post("/api/auth/login", authRateLimit);
app.post("/api/auth/firebase", authRateLimit);

app.use("/api/auth", authRoutes);

// Incident management
app.use("/api/incidents", incidentRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/notifications", notificationRoutes);

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: `Route not found: ${req.method} ${req.originalUrl}`,
  });
});

// Global error handler
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);

  const status =
    error.status ||
    error.statusCode ||
    (error.name === "MulterError"
      ? error.code === "LIMIT_FILE_SIZE" ? 413 : 400
      : 500);

  if (status >= 500) {
    console.error("Request failed:", error.message);
  }

  return res.status(status).json({
    success: false,
    message:
      status === 413
        ? "Request is too large."
        : status >= 500
          ? "Server error."
          : error.message,
  });
});

const PORT = process.env.PORT || 5000;

const startServer = async () => {
  try {
    await connectDB();

    app.listen(PORT, () => {
      console.log("-----------------------------------");
      console.log("SentinelX Backend Started");
      console.log(`Server: http://localhost:${PORT}`);
      console.log(`API: http://localhost:${PORT}/api`);
      console.log(`Auth: http://localhost:${PORT}/api/auth`);
      console.log(`Incidents: http://localhost:${PORT}/api/incidents`);
      console.log("MongoDB: Connected Successfully");
      console.log("-----------------------------------");

      // Verify SMTP after the API is listening. This does not send an email;
      // it only checks server connectivity and authentication.
      console.log("SMTP: Checking Gmail configuration...");
      void verifySmtpConnection()
        .then((result) => {
          console.log(`SMTP: ${result.success ? "READY" : "NOT READY"} - ${result.message}`);
        })
        .catch((error) => {
          console.error(`SMTP: NOT READY - ${error.message}`);
        });
    });
  } catch (error) {
    console.error("Server startup failed:", error);
    process.exit(1);
  }
};

export { app, startServer };

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  startServer();
}
