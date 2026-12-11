
import express from "express";
import { randomBytes } from "node:crypto";
import Incident from "../models/Incident.js";
import Notification from "../models/Notification.js";
import AuditLog from "../models/AuditLog.js";
import { protect, adminOnly } from "../middleware/authMiddleware.js";
import {
  evidenceUpload,
  validateEvidenceFiles
} from "../middleware/evidenceUpload.js";
import { createRateLimit } from "../middleware/rateLimit.js";
import path from "node:path";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import {
  createAcknowledgement,
  getAcknowledgementPath
} from "../services/pdfService.js";
import { queueAcknowledgementEmail, sendIncidentConfirmationEmail, sendStatusUpdateEmail } from "../services/emailService.js";
import { assessIncident, askCyberSafetyAssistant } from "../services/geminiService.js";

const router = express.Router();

const uploadDir = fileURLToPath(new URL("../uploads/", import.meta.url));

const evidenceRateLimit = createRateLimit({
  windowMs: 60 * 60_000,
  max: 40,
  message: "Evidence upload limit reached. Try again later."
});
const incidentSubmissionRateLimit = createRateLimit({
  windowMs: 60 * 60_000,
  max: 10,
  message: "Incident submission limit reached. Try again later."
});
const assistantRateLimit = createRateLimit({
  windowMs: 60_000,
  max: 20,
  message: "AI assistance limit reached. Try again later."
});

const statuses = [
  "Submitted",
  "Pending Review",
  "Under Investigation",
  "Additional Information Required",
  "Escalated",
  "Resolved",
  "Closed",
  "Rejected",
  "Pending",
  "Under Review",
  "Evidence Required"
];

const types = [
  "Online Financial Fraud",
  "UPI Fraud",
  "Account Hacking",
  "Cyberstalking",
  "Investment Scams",
  "Job Scams",
  "Malware",
  "Banking Fraud",
  "Phishing",
  "Identity Theft",
  "Online Shopping Scam",
  "Online Shopping Fraud",
  "Social Media Fraud",
  "Social Media Harassment",
  "Cyber Harassment",
  "Other"
];

const payments = [
  "UPI",
  "Bank Transfer",
  "Credit Card",
  "Debit Card",
  "Other"
];

const safePage = (value, fallback, max) =>
  Math.min(max, Math.max(1, Number.parseInt(value, 10) || fallback));

const escapeRegex = (value) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const publicIncident = (incident, { includeInternal = false } = {}) => {
  const value = incident?.toObject
    ? incident.toObject()
    : { ...incident };

  delete value.__v;

  if (!includeInternal) {
    delete value.investigationNotes;
  }

  value.evidence = (value.evidence || []).map(
    ({ filePath, ...file }) => file
  );

  return value;
};

// ======================================================
// USER: CYBER-SAFETY AI ASSISTANCE
// ======================================================
router.post("/assistant", protect, assistantRateLimit, async (req, res) => {
  const question = String(req.body?.question || "").trim();
  if (question.length < 3 || question.length > 3000) {
    return res.status(400).json({
      success: false,
      message: "Enter a question containing 3–3000 characters."
    });
  }

  try {
    const result = await askCyberSafetyAssistant(question);
    return res.json({
      success: true,
      answer: result.answer,
      model: result.model,
      disclaimer: "AI-generated guidance is advisory and may require human or official review."
    });
  } catch (error) {
    return res.status(error.status || 502).json({
      success: false,
      message: error.message || "AI assistance is unavailable right now."
    });
  }
});

// ======================================================
// USER: SUBMIT NEW INCIDENT
// ======================================================

router.post("/", protect, incidentSubmissionRateLimit, async (req, res) => {
  const {
    incidentType,
    incidentDate,
    description,
    victimPhone,
    financialLoss = 0,
    transactionId = "",
    paymentMethod = "Other"
  } = req.body || {};

  const amount = Number(financialLoss);
  const date = new Date(incidentDate);

  if (
    !types.includes(incidentType) ||
    !incidentDate ||
    Number.isNaN(date.valueOf()) ||
    date > new Date() ||
    typeof description !== "string" ||
    description.trim().length < 20 ||
    description.length > 10000 ||
    !/^\+?[0-9 ()-]{7,20}$/.test(String(victimPhone || "")) ||
    !Number.isFinite(amount) ||
    amount < 0 ||
    amount > 1000000000 ||
    !payments.includes(paymentMethod) ||
    String(transactionId).length > 200
  ) {
    return res.status(400).json({
      success: false,
      message:
        "Check the incident category, date, description, phone, loss amount, payment method, and transaction reference."
    });
  }

  try {
    const caseId = `CT-${Date.now()}-${randomBytes(4)
      .toString("hex")
      .toUpperCase()}`;

    const incident = await Incident.create({
      caseId,
      userId: req.user._id,
      incidentType,
      aiAnalysisStatus: process.env.GEMINI_API_KEY ? "processing" : "not_configured",
      incidentDate: date,
      description: description.trim(),
      victimName: req.user.name,
      victimEmail: req.user.email,
      victimPhone: String(victimPhone).trim(),
      financialLoss: amount,
      transactionId: String(transactionId).trim(),
      paymentMethod,
      acknowledgementEmail: {
        consented: req.body?.emailAcknowledgement === true,
        status:
          req.body?.emailAcknowledgement === true
            ? "queued"
            : "not_requested"
      },
      investigationHistory: [
        {
          status: "Submitted",
          changedBy: req.user._id,
          note: "Incident submitted."
        }
      ]
    });

    let aiAnalysisStatus = process.env.GEMINI_API_KEY ? "processing" : "not_configured";
    let aiAnalysisMessage = process.env.GEMINI_API_KEY ? "" : "Gemini is not configured; an administrator can retry the assessment later.";
    if (process.env.GEMINI_API_KEY) {
      try {
        const assessment = await assessIncident(incident);
        incident.aiAssessment = assessment;
        incident.severity = assessment.risk === "Critical" ? "Critical" : assessment.risk || "Unassessed";
        incident.aiAnalysisStatus = "complete";
        incident.aiInvestigations.push({ ...assessment, version: 1, requestedBy: req.user._id, createdAt: assessment.assessedAt || new Date() });
        await incident.save();
        aiAnalysisStatus = "complete";
      } catch (aiError) {
        aiAnalysisStatus = "failed";
        aiAnalysisMessage = aiError.message || "Initial AI analysis was unavailable.";
        incident.aiAnalysisStatus = "failed";
        await incident.save().catch((saveError) => console.error("Could not save AI analysis status:", saveError.message));
      }
    }

    let acknowledgement = null;

    try {
      acknowledgement = await createAcknowledgement(incident, {
        version: 1,
        includeAi: Boolean(incident.aiAssessment?.summary)
      });

      incident.acknowledgements.push({
        ...acknowledgement,
        version: 1,
        includesAi: Boolean(incident.aiAssessment?.summary)
      });

      await incident.save();

      if (incident.acknowledgementEmail.consented) {
        // Complete the acknowledgement send before responding so the client
        // receives the final status instead of an optimistic "queued" state.
        const acknowledgementEmailStatus = await queueAcknowledgementEmail(
          incident,
          acknowledgement.path
        );
        incident.acknowledgementEmail.status = acknowledgementEmailStatus;
        incident.submissionEmailStatus = acknowledgementEmailStatus;
        await incident.save();
      }
    } catch (pdfError) {
      console.error(
        "Acknowledgement generation failed:",
        pdfError.message
      );

      incident.acknowledgementEmail.status =
        incident.acknowledgementEmail.consented
          ? "pdf_unavailable"
          : "not_requested";

      await incident.save().catch(() => {});
    }

    if (!incident.acknowledgementEmail.consented || !acknowledgement) {
      incident.submissionEmailStatus = await sendIncidentConfirmationEmail(incident);
      await incident.save().catch((emailError) => console.error("Could not save submission email status:", emailError.message));
    }

    return res.status(201).json({
      success: true,
      message: "Incident reported successfully.",
      caseId: incident.caseId,
      acknowledgementAvailable: Boolean(acknowledgement),
      aiAnalysisStatus,
      aiAnalysisMessage,
      acknowledgementEmailStatus:
        incident.acknowledgementEmail.status,
      submissionEmailStatus: incident.submissionEmailStatus,
      incident: publicIncident(incident)
    });

  } catch (error) {
    console.error("Incident submission failed:", error.message);

    return res.status(500).json({
      success: false,
      message: "Failed to submit incident."
    });
  }
});

// ======================================================
// USER: GET MY INCIDENTS
// ======================================================

router.get("/my", protect, async (req, res) => {
  const page = safePage(req.query.page, 1, 1000000);
  const limit = safePage(req.query.limit, 20, 100);

  const filter = {
    userId: req.user._id
  };

  if (statuses.includes(req.query.status)) {
    filter.status = req.query.status;
  }

  if (req.query.search) {
    filter.$or = ["caseId", "incidentType", "description"].map(
      (key) => ({
        [key]: {
          $regex: escapeRegex(
            String(req.query.search).slice(0, 100)
          ),
          $options: "i"
        }
      })
    );
  }

  const [incidents, total] = await Promise.all([
    Incident.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),

    Incident.countDocuments(filter)
  ]);

  return res.json({
    success: true,
    incidents: incidents.map(publicIncident),
    pagination: {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit)
    }
  });
});

// ======================================================
// USER: INCIDENT SUMMARY
// ======================================================

router.get("/my/summary", protect, async (req, res) => {
  const match = {
    userId: req.user._id
  };

  const [counts, recent, notifications] = await Promise.all([
    Incident.aggregate([
      { $match: match },
      {
        $group: {
          _id: "$status",
          count: { $sum: 1 }
        }
      }
    ]),

    Incident.find(match)
      .sort({ createdAt: -1 })
      .limit(5)
      .lean(),

    Notification.find({
      userId: req.user._id
    })
      .sort({ createdAt: -1 })
      .limit(5)
      .lean()
  ]);

  const stats = {
    total: 0,
    pending: 0,
    underReview: 0,
    investigating: 0,
    evidenceRequired: 0,
    escalated: 0,
    resolved: 0,
    closed: 0,
    rejected: 0
  };

  for (const row of counts) {
    stats.total += row.count;

    if (["Submitted", "Pending", "Pending Review", "Under Review"].includes(row._id)) {
      stats.pending += row.count;
    }

    if (["Pending Review", "Under Review"].includes(row._id)) stats.underReview += row.count;
    if (row._id === "Under Investigation") {
      stats.investigating = row.count;
    }

    if (["Additional Information Required", "Evidence Required"].includes(row._id)) stats.evidenceRequired += row.count;
    if (row._id === "Escalated") stats.escalated = row.count;
    if (row._id === "Resolved") stats.resolved = row.count;
    if (row._id === "Closed") stats.closed = row.count;
    if (row._id === "Rejected") stats.rejected = row.count;
  }

  return res.json({
    success: true,
    stats,
    recent: recent.map(publicIncident),
    notifications
  });
});

// ======================================================
// ADMIN: GET ALL INCIDENTS
// ======================================================

router.get("/", protect, adminOnly, async (req, res) => {
  const page = safePage(req.query.page, 1, 1000000);
  const limit = safePage(req.query.limit, 20, 100);

  const filter = {};

  if (statuses.includes(req.query.status)) {
    filter.status = req.query.status;
  }

  if (types.includes(req.query.incidentType)) {
    filter.incidentType = req.query.incidentType;
  }

  if (
    ["Unassessed", "Low", "Medium", "High", "Critical"].includes(
      req.query.severity
    )
  ) {
    filter.severity = req.query.severity;
  }

  const fromDate = req.query.fromDate ? new Date(`${req.query.fromDate}T00:00:00.000Z`) : null;
  const toDate = req.query.toDate ? new Date(`${req.query.toDate}T23:59:59.999Z`) : null;
  if ((req.query.fromDate && Number.isNaN(fromDate.valueOf())) || (req.query.toDate && Number.isNaN(toDate.valueOf()))) {
    return res.status(400).json({ success: false, message: "Provide valid incident date filters." });
  }
  if (fromDate && toDate && fromDate > toDate) return res.status(400).json({ success: false, message: "From date must be on or before to date." });
  if (fromDate || toDate) {
    filter.createdAt = {};
    if (fromDate) filter.createdAt.$gte = fromDate;
    if (toDate) filter.createdAt.$lte = toDate;
  }

  if (req.query.search) {
    const re = {
      $regex: escapeRegex(
        String(req.query.search).slice(0, 100)
      ),
      $options: "i"
    };

    filter.$or = [
      { caseId: re },
      { victimName: re },
      { victimEmail: re },
      { transactionId: re },
      { incidentType: re }
    ];
  }

  const [incidents, total] = await Promise.all([
    Incident.find(filter)
      .populate("userId", "name email")
      .populate("assignedTo", "name email")
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),

    Incident.countDocuments(filter)
  ]);

  return res.json({
    success: true,
    incidents: incidents.map(publicIncident),
    pagination: {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit)
    }
  });
});

// ======================================================
// USER / ADMIN: UPLOAD EVIDENCE
// ======================================================

router.post(
  "/:caseId/evidence",
  protect,
  evidenceRateLimit,
  async (req, res, next) => {
    const incident = await Incident.findOne({
      caseId: req.params.caseId
    });

    if (!incident) {
      return res.status(404).json({
        success: false,
        message: "Incident not found."
      });
    }

    if (
      req.user.role !== "admin" &&
      String(incident.userId) !== String(req.user._id)
    ) {
      return res.status(403).json({
        success: false,
        message: "You cannot upload evidence to this incident."
      });
    }

    req.targetIncident = incident;

    return next();
  },
  evidenceUpload.array("evidence", 5),
  validateEvidenceFiles,
  async (req, res) => {
    const incident = req.targetIncident;

    if (!req.files?.length) {
      return res.status(400).json({
        success: false,
        message: "Select at least one evidence file."
      });
    }

    incident.evidence.push(
      ...req.files.map((file) => ({
        storageName: file.filename,
        fileName: file.originalname.slice(0, 200),
        filePath: file.path,
        fileType: file.mimetype,
        size: file.size,
        uploadedBy: req.user._id
      }))
    );

    await incident.save();

    try {
      const version =
        (incident.acknowledgements.at(-1)?.version || 0) + 1;

      const generated = await createAcknowledgement(incident, {
        version,
        includeAi: Boolean(incident.aiAssessment?.summary)
      });

      incident.acknowledgements.push({
        storageName: generated.storageName,
        version,
        includesAi: Boolean(incident.aiAssessment?.summary),
        createdAt: generated.createdAt
      });

      await incident.save();

    } catch (pdfError) {
      console.error(
        "Updated acknowledgement after evidence upload failed:",
        pdfError.message
      );
    }

    return res.status(201).json({
      success: true,
      evidence: incident.evidence
        .slice(-req.files.length)
        .map(
          ({
            storageName,
            fileName,
            fileType,
            size,
            uploadedAt
          }) => ({
            storageName,
            fileName,
            fileType,
            size,
            uploadedAt
          })
        )
    });
  }
);

// ======================================================
// USER / ADMIN: DOWNLOAD EVIDENCE
// ======================================================

router.get(
  "/:caseId/evidence/:storageName",
  protect,
  async (req, res) => {
    const incident = await Incident.findOne({
      caseId: req.params.caseId
    }).select("userId evidence");

    if (!incident) {
      return res.status(404).json({
        success: false,
        message: "Incident not found."
      });
    }

    if (
      req.user.role !== "admin" &&
      String(incident.userId) !== String(req.user._id)
    ) {
      return res.status(403).json({
        success: false,
        message: "You cannot access this evidence."
      });
    }

    const file = incident.evidence.find(
      (entry) =>
        entry.storageName === req.params.storageName
    );

    if (!file) {
      return res.status(404).json({
        success: false,
        message: "Evidence not found."
      });
    }

    return res.sendFile(
      path.join(uploadDir, path.basename(file.storageName)),
      {
        headers: {
          "Content-Type": file.fileType,
          "Content-Disposition":
            `attachment; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
          "X-Content-Type-Options": "nosniff"
        }
      }
    );
  }
);

// ======================================================
// USER / ADMIN: GET INCIDENT DETAILS
// ======================================================

router.get("/:caseId", protect, async (req, res) => {
  const incident = await Incident.findOne({
    caseId: req.params.caseId
  })
    .populate("userId", "name email")
    .populate("assignedTo", "name email");

  if (!incident) {
    return res.status(404).json({
      success: false,
      message: "Incident not found."
    });
  }

  if (
    req.user.role !== "admin" &&
    String(incident.userId?._id || incident.userId) !==
      String(req.user._id)
  ) {
    return res.status(403).json({
      success: false,
      message: "You are not authorized to view this incident."
    });
  }

  return res.json({
    success: true,
    incident: publicIncident(incident, {
      includeInternal: req.user.role === "admin"
    })
  });
});

// ======================================================
// USER / ADMIN: DOWNLOAD ACKNOWLEDGEMENT
// ======================================================

router.get(
  "/:caseId/acknowledgement",
  protect,
  async (req, res) => {
    const incident = await Incident.findOne({
      caseId: req.params.caseId
    });

    if (!incident) {
      return res.status(404).json({
        success: false,
        message: "Incident not found."
      });
    }

    if (
      req.user.role !== "admin" &&
      String(incident.userId) !== String(req.user._id)
    ) {
      return res.status(403).json({
        success: false,
        message: "You cannot access this acknowledgement."
      });
    }

    try {
      let record = incident.acknowledgements.at(-1);

      let filePath = record
        ? getAcknowledgementPath(record.storageName)
        : null;

      if (!record || !filePath) {
        const version = (record?.version || 0) + 1;

        const generated = await createAcknowledgement(
          incident,
          {
            version,
            includeAi: Boolean(
              incident.aiAssessment?.summary
            )
          }
        );

        incident.acknowledgements.push({
          ...generated,
          version,
          includesAi: Boolean(
            incident.aiAssessment?.summary
          )
        });

        await incident.save();

        record = incident.acknowledgements.at(-1);

        filePath = getAcknowledgementPath(
          record.storageName
        );
      }

      const pdf = await readFile(filePath);
      return res.status(200).set({
        "Content-Type": "application/pdf",
        "Content-Disposition":
          `attachment; filename="SentinelX-${incident.caseId}-v${record.version}.pdf"`,
        "X-Content-Type-Options": "nosniff"
      }).send(pdf);

    } catch (pdfError) {
      console.error(
        "Acknowledgement download failed:",
        pdfError.message
      );

      return res.status(503).json({
        success: false,
        message: "Acknowledgement is temporarily unavailable."
      });
    }
  }
);

// ======================================================
// ADMIN: UPDATE CASE STATUS AND INVESTIGATION REMARKS
// ======================================================

router.patch(
  "/:caseId/status",
  protect,
  adminOnly,
  async (req, res) => {
    try {
      const { status } = req.body || {};
      const note = String(req.body?.note || "").trim();

      // Validate status
      if (!statuses.includes(status)) {
        return res.status(400).json({
          success: false,
          message: "Invalid investigation status."
        });
      }

      // Validate investigation remarks
      if (note.length > 1000) {
        return res.status(400).json({
          success: false,
          message: "Remarks cannot exceed 1000 characters."
        });
      }

      // Find incident using case ID
      const incident = await Incident.findOne({
        caseId: req.params.caseId
      });

      if (!incident) {
        return res.status(404).json({
          success: false,
          message: "Incident not found."
        });
      }

      // Check whether status has changed
      const previousStatus = incident.status;
      const changed = previousStatus !== status;

      // Update case status
      incident.status = status;

      // Save status and investigation remarks
      if (changed || note) {
        incident.investigationHistory.push({
          previousStatus,
          status,
          note,
          changedBy: req.user._id,
          changedAt: new Date()
        });
      }

      // Persist changes in MongoDB
      await incident.save();

      if (changed || note) {
        try {
          const version = (incident.acknowledgements.at(-1)?.version || 0) + 1;
          const includeAi = Boolean(incident.aiAssessment?.summary);
          const updatedPdf = await createAcknowledgement(incident, { version, includeAi });
          incident.acknowledgements.push({ storageName: updatedPdf.storageName, version, includesAi: includeAi, createdAt: updatedPdf.createdAt });
          await incident.save();
        } catch (pdfError) {
          console.error("Status acknowledgement refresh failed:", pdfError.message);
        }
      }

      if (changed || note) {
        try {
          await AuditLog.create({
            adminId: req.user._id,
            action: changed ? "incident.status.updated" : "incident.investigation.noted",
            incidentId: incident._id,
            caseId: incident.caseId,
            previousValue: changed ? { status: previousStatus } : null,
            newValue: changed ? { status } : null,
            note,
          });
        } catch (auditError) {
          console.error("Incident audit log failed:", auditError.message);
        }
      }

      // Notify user only when status changes
      let emailStatus = "not_sent";
      if ((changed || note) && incident.userId) {
        try {
          await Notification.create({
            userId: incident.userId,
            incidentId: incident._id,
            caseId: incident.caseId,
            title: changed ? "Case status updated" : "Investigation update",
            message: changed ? `Your case ${incident.caseId} is now ${status}.` : `An investigator updated case ${incident.caseId}.`
          });
        } catch (notificationError) {
          console.error("Status notification creation failed:", notificationError.message);
        }
        emailStatus = await sendStatusUpdateEmail(incident, note, previousStatus);
      }

      return res.json({
        success: true,
        message: "Case status updated successfully.",
        emailStatus,
        incident: publicIncident(incident, {
          includeInternal: true
        })
      });

    } catch (error) {
      console.error(
        "Case status update failed:",
        error
      );

      return res.status(500).json({
        success: false,
        message: "Failed to update case status."
      });
    }
  }
);

export default router;
