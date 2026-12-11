import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Incident from "../models/Incident.js";
import AuditLog from "../models/AuditLog.js";
import Notification from "../models/Notification.js";
import User from "../models/User.js";
import mongoose from "mongoose";
import { protect, adminOnly } from "../middleware/authMiddleware.js";
import { assessIncident } from "../services/geminiService.js";
import { createRateLimit } from "../middleware/rateLimit.js";
import { createAcknowledgement, createIncidentExport } from "../services/pdfService.js";
import { sendStatusUpdateEmail, verifySmtpConnection, isSmtpConfigured } from "../services/emailService.js";

const router = express.Router();
router.use(protect, adminOnly);
const uploadDir = fileURLToPath(new URL("../uploads/", import.meta.url));

router.get("/dashboard", async (_req, res) => {
  const [total, pending, investigating, resolved, closed, users, categories, statuses, recent, recentUsers, risks] = await Promise.all([
    Incident.countDocuments(), Incident.countDocuments({ status: { $in: ["Submitted", "Pending Review", "Pending", "Under Review"] } }), Incident.countDocuments({ status: "Under Investigation" }), Incident.countDocuments({ status: "Resolved" }), Incident.countDocuments({ status: "Closed" }), User.countDocuments({ role: "user" }),
    Incident.aggregate([{ $group: { _id: "$incidentType", count: { $sum: 1 } } }, { $sort: { count: -1 } }]),
    Incident.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
    Incident.find().sort({ createdAt: -1 }).limit(8).select("caseId incidentType status severity createdAt victimName").lean(),
    User.find({ role: "user" }).sort({ createdAt: -1 }).limit(5).select("name email createdAt").lean(),
    Incident.aggregate([{ $group: { _id: "$severity", count: { $sum: 1 } } }, { $sort: { count: -1 } }]),
  ]);
  return res.json({ success: true, stats: { total, pending, investigating, resolved, closed, users }, categories, statuses, recent, recentUsers, risks });
});

router.get("/settings", async (_req, res) => res.json({ success: true, settings: { databaseConnected: mongoose.connection.readyState === 1, geminiEnabled: Boolean(process.env.GEMINI_API_KEY), geminiModel: process.env.GEMINI_MODEL || "gemini-3.5-flash-lite", smtpConfigured: isSmtpConfigured(), maximumEvidenceSizeMB: 10, maximumFilesPerUpload: 5, allowedEvidenceTypes: ["application/pdf", "image/jpeg", "image/png", "text/plain"] } }));

router.post("/settings/smtp/verify", createRateLimit({ windowMs: 60_000, max: 3, message: "SMTP verification limit reached. Wait before trying again." }), async (_req, res) => {
  const result = await verifySmtpConnection();
  console.log(`SMTP: Admin verification request on PID ${process.pid} - ${result.success ? "READY" : "NOT READY"} - ${result.message}`);
  return res.status(result.success ? 200 : 502).json(result);
});

router.post("/settings/gemini/test", createRateLimit({ windowMs: 60_000, max: 3, message: "Gemini test limit reached. Wait before trying again." }), async (_req, res) => {
  try {
    const assessment = await assessIncident({ incidentType: "Other", incidentDate: new Date(), description: "Synthetic integration check only; this is not a real incident report.", paymentMethod: "Other", financialLoss: 0, transactionId: "", evidence: [] });
    return res.json({ success: true, model: assessment.model, message: "Gemini returned a valid assessment." });
  } catch (error) {
    return res.status(error.status || 502).json({ success: false, message: error.message || "Gemini verification failed." });
  }
});

router.get("/analytics", async (_req, res) => {
  const [byCategory, byStatus, byMonth, loss] = await Promise.all([
    Incident.aggregate([{ $group: { _id: "$incidentType", count: { $sum: 1 }, loss: { $sum: "$financialLoss" } } }, { $sort: { count: -1 } }]),
    Incident.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
    Incident.aggregate([{ $group: { _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } }, count: { $sum: 1 } } }, { $sort: { _id: 1 } }, { $limit: 24 }]),
    Incident.aggregate([{ $group: { _id: null, totalLoss: { $sum: "$financialLoss" }, averageLoss: { $avg: "$financialLoss" } } }]),
  ]);
  return res.json({ success: true, analytics: { byCategory, byStatus, byMonth, financial: loss[0] || { totalLoss: 0, averageLoss: 0 } } });
});

router.get("/incidents/export", async (req, res) => {
  try {
    const caseId = req.query.caseId ? String(req.query.caseId).slice(0, 100) : "";
    if (caseId && !/^CT-[A-Za-z0-9-]{1,80}$/.test(caseId)) return res.status(400).json({ success: false, message: "Invalid incident reference." });
    const filter = {};
    if (caseId) filter.caseId = caseId;
    if (req.query.status) {
      if (!["Submitted", "Pending Review", "Under Investigation", "Additional Information Required", "Escalated", "Resolved", "Closed", "Rejected", "Pending", "Under Review", "Evidence Required"].includes(req.query.status)) return res.status(400).json({ success: false, message: "Invalid status filter." });
      filter.status = req.query.status;
    }
    if (req.query.incidentType) {
      if (!["Online Financial Fraud", "UPI Fraud", "Account Hacking", "Cyberstalking", "Investment Scams", "Job Scams", "Malware", "Banking Fraud", "Phishing", "Identity Theft", "Online Shopping Scam", "Social Media Fraud", "Social Media Harassment", "Cyber Harassment", "Other"].includes(req.query.incidentType)) return res.status(400).json({ success: false, message: "Invalid category filter." });
      filter.incidentType = req.query.incidentType;
    }
    if (req.query.severity) {
      if (!["Unassessed", "Low", "Medium", "High", "Critical"].includes(req.query.severity)) return res.status(400).json({ success: false, message: "Invalid risk filter." });
      filter.severity = req.query.severity;
    }
    const fromDate = req.query.fromDate ? new Date(`${req.query.fromDate}T00:00:00.000Z`) : null;
    const toDate = req.query.toDate ? new Date(`${req.query.toDate}T23:59:59.999Z`) : null;
    if ((req.query.fromDate && Number.isNaN(fromDate.valueOf())) || (req.query.toDate && Number.isNaN(toDate.valueOf()))) return res.status(400).json({ success: false, message: "Provide valid report date filters." });
    if (fromDate && toDate && fromDate > toDate) return res.status(400).json({ success: false, message: "From date must be on or before to date." });
    if (fromDate || toDate) {
      filter.createdAt = {};
      if (fromDate) filter.createdAt.$gte = fromDate;
      if (toDate) filter.createdAt.$lte = toDate;
    }
    if (req.query.search) {
      const escaped = String(req.query.search).slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      filter.$or = ["caseId", "victimName", "victimEmail", "incidentType"].map((key) => ({ [key]: { $regex: escaped, $options: "i" } }));
    }
    const incidents = await Incident.find(filter).sort({ createdAt: -1 }).lean();
    if (caseId && !incidents.length) return res.status(404).json({ success: false, message: "Incident not found." });
    const pdf = await createIncidentExport(incidents);
    res.set({
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="SentinelX-${caseId || (Object.keys(filter).length ? "filtered-incidents" : "complete-incident-report")}.pdf"`,
      "Content-Length": pdf.length,
      "X-Content-Type-Options": "nosniff",
    });
    return res.send(pdf);
  } catch (error) {
    console.error("Complete incident report generation failed:", error.message);
    return res.status(503).json({ success: false, message: "Complete incident report is temporarily unavailable." });
  }
});

router.get("/activity", async (_req, res) => {
  const [incidents, auditLogs] = await Promise.all([
    Incident.find().sort({ updatedAt: -1 }).limit(100).select("caseId incidentType victimName createdAt investigationHistory aiInvestigations").lean(),
    AuditLog.find().sort({ createdAt: -1 }).limit(100).populate("adminId", "name").lean(),
  ]);
  const activities = incidents.flatMap((incident) => [
    { id: `${incident._id}-created`, type: "Incident submitted", caseId: incident.caseId, detail: `${incident.incidentType} · ${incident.victimName}`, at: incident.createdAt },
    ...(incident.investigationHistory || []).map((entry, index) => ({ id: `${incident._id}-status-${index}`, type: `Status: ${entry.status}`, caseId: incident.caseId, detail: entry.note || "Case status updated", at: entry.changedAt })),
    ...(incident.aiInvestigations || []).map((entry) => ({ id: `${incident._id}-ai-${entry.version}`, type: `AI assessment v${entry.version}`, caseId: incident.caseId, detail: `${entry.risk} preliminary risk`, at: entry.createdAt })),
  ]).filter((entry) => entry.at).concat(auditLogs.map((entry) => ({
    id: String(entry._id), type: entry.action, caseId: entry.caseId,
    detail: `${entry.adminId?.name || "Administrator"}${entry.note ? ` · ${entry.note}` : ""}`,
    at: entry.createdAt,
  }))).sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 40);
  return res.json({ success: true, activities });
});

router.get("/users", async (req, res) => {
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
  const filter = { role: "user" };
  if (req.query.search) {
    const escaped = String(req.query.search).slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    filter.$or = [{ name: { $regex: escaped, $options: "i" } }, { email: { $regex: escaped, $options: "i" } }];
  }
  const [users, total] = await Promise.all([User.find(filter).select("name email role isActive createdAt").sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(), User.countDocuments(filter)]);
  return res.json({ success: true, users, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
});

router.patch("/users/:userId/status", async (req, res) => {
  const isActive = req.body?.isActive;
  if (typeof isActive !== "boolean") return res.status(400).json({ success: false, message: "isActive must be a boolean." });
  const previousUser = await User.findOne({ _id: req.params.userId, role: "user" }).select("isActive");
  const user = await User.findOneAndUpdate({ _id: req.params.userId, role: "user" }, { $set: { isActive } }, { new: true }).select("name email role isActive");
  if (!user) return res.status(404).json({ success: false, message: "User not found." });
  try {
    await AuditLog.create({ adminId: req.user._id, action: "user.status.updated", note: `User ${user._id}`, previousValue: { isActive: previousUser?.isActive }, newValue: { isActive } });
  } catch (auditError) {
    console.error("User status audit log failed:", auditError.message);
  }
  return res.json({ success: true, user });
});

router.get("/evidence", async (_req, res) => {
  const records = await Incident.find({ "evidence.0": { $exists: true } }).select("caseId incidentType victimName evidence").lean();
  return res.json({ success: true, evidence: records.flatMap((incident) => incident.evidence.map((file) => ({ storageName: file.storageName, fileName: file.fileName, fileType: file.fileType, size: file.size, uploadedAt: file.uploadedAt, caseId: incident.caseId, incidentType: incident.incidentType, victimName: incident.victimName }))) });
});

router.post("/incidents/:caseId/assign", async (req, res) => {
  const assigneeId = req.body?.userId || null;
  if (assigneeId && !await User.exists({ _id: assigneeId, role: "admin", isActive: { $ne: false } })) return res.status(400).json({ success: false, message: "Choose an active administrator." });
  const incident = await Incident.findOneAndUpdate({ caseId: req.params.caseId }, { $set: { assignedTo: assigneeId } }, { new: true }).populate("assignedTo", "name email");
  if (!incident) return res.status(404).json({ success: false, message: "Incident not found." });
  return res.json({ success: true, incident });
});

router.post("/incidents/:caseId/notes", async (req, res) => {
  const note = String(req.body?.note || "").trim();
  if (note.length < 2 || note.length > 4000) return res.status(400).json({ success: false, message: "Investigation note must contain 2–4000 characters." });
  const incident = await Incident.findOne({ caseId: req.params.caseId });
  if (!incident) return res.status(404).json({ success: false, message: "Incident not found." });
  incident.investigationNotes.push({ note, createdBy: req.user._id });
  await incident.save();
  try {
    await AuditLog.create({ adminId: req.user._id, action: "incident.investigation.noted", incidentId: incident._id, caseId: incident.caseId, note });
  } catch (auditError) {
    console.error("Investigation note audit log failed:", auditError.message);
  }
  try {
    await Notification.create({ userId: incident.userId, incidentId: incident._id, caseId: incident.caseId, title: "Investigation update", message: `An investigator added an update to case ${incident.caseId}.` });
  } catch (notificationError) {
    console.error("Investigation note notification failed:", notificationError.message);
  }
  const emailStatus = await sendStatusUpdateEmail(incident, note, incident.status);
  return res.json({ success: true, emailStatus, notes: incident.investigationNotes });
});

router.post("/incidents/:caseId/assess", createRateLimit({ windowMs: 60_000, max: 5, message: "Assessment limit reached. Wait before trying again." }), async (req, res) => {
  const incident = await Incident.findOne({ caseId: req.params.caseId });
  if (!incident) return res.status(404).json({ success: false, message: "Incident not found." });
  if (incident.aiAssessment?.assessedAt && req.body?.refresh !== true) return res.json({ success: true, assessment: incident.aiAssessment, cached: true });
  try {
    const assessment = await assessIncident(incident);
    incident.aiAssessment = assessment;
    incident.severity = assessment.risk || "Unassessed";
    incident.aiAnalysisStatus = "complete";
    incident.aiInvestigations.push({ ...assessment, version: incident.aiInvestigations.length + 1, requestedBy: req.user._id, createdAt: assessment.assessedAt || new Date() });
    await incident.save();
    try {
      await AuditLog.create({ adminId: req.user._id, action: "incident.ai.assessed", incidentId: incident._id, caseId: incident.caseId, newValue: { risk: assessment.risk, classification: assessment.classification } });
    } catch (auditError) {
      console.error("AI assessment audit log failed:", auditError.message);
    }
    return res.json({ success: true, assessment, cached: false });
  } catch (error) {
    return res.status(error.status || 502).json({ success: false, message: error.message });
  }
});

router.post("/incidents/:caseId/acknowledgement", async (req, res) => {
  const incident = await Incident.findOne({ caseId: req.params.caseId });
  if (!incident) return res.status(404).json({ success: false, message: "Incident not found." });
  try {
    const version = (incident.acknowledgements.at(-1)?.version || 0) + 1;
    const includeAi = Boolean(incident.aiAssessment?.summary);
    const generated = await createAcknowledgement(incident, { version, includeAi });
    incident.acknowledgements.push({ storageName: generated.storageName, version, includesAi: includeAi, createdAt: generated.createdAt });
    await incident.save();
    return res.json({ success: true, version, includesAi: includeAi });
  } catch (error) {
    console.error("Updated acknowledgement generation failed:", error.message);
    return res.status(503).json({ success: false, message: "Updated acknowledgement could not be generated." });
  }
});

router.get("/evidence/:storageName", async (req, res) => {
  const incident = await Incident.findOne({ "evidence.storageName": req.params.storageName }).select("evidence");
  const file = incident?.evidence.find((entry) => entry.storageName === req.params.storageName);
  if (!file) return res.status(404).json({ success: false, message: "Evidence not found." });
  return res.sendFile(path.join(uploadDir, path.basename(file.storageName)), { headers: { "Content-Type": file.fileType, "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(file.fileName)}`, "X-Content-Type-Options": "nosniff" } });
});

export default router;
