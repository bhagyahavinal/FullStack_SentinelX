
import mongoose from "mongoose";

const incidentSchema = new mongoose.Schema(
  {
    caseId: {
      type: String,
      unique: true,
      required: true,
    },

    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    incidentType: {
      type: String,
      required: true,
    },

    incidentDate: {
      type: Date,
      required: true,
    },

    description: {
      type: String,
      required: true,
    },

    victimName: {
      type: String,
      required: true,
      trim: true,
    },

    victimEmail: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },

    victimPhone: {
      type: String,
      required: true,
    },

    financialLoss: {
      type: Number,
      default: 0,
      min: 0,
    },

    transactionId: {
      type: String,
      default: "",
    },

    paymentMethod: {
      type: String,
      enum: ["UPI", "Bank Transfer", "Credit Card", "Debit Card", "Other"],
      default: "Other",
    },

    evidence: [
      {
        storageName: String,
        fileName: String,
        filePath: String,
        fileType: String,
        size: Number,
        uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
        uploadedAt: { type: Date, default: Date.now },
      },
    ],

    status: {
      type: String,
      enum: ["Submitted", "Pending Review", "Under Investigation", "Additional Information Required", "Escalated", "Resolved", "Closed", "Rejected", "Pending", "Under Review", "Evidence Required"],
      default: "Submitted",
    },
    severity: {
      type: String,
      enum: ["Unassessed", "Low", "Medium", "High", "Critical"],
      default: "Unassessed",
    },
    investigationHistory: [{
      previousStatus: { type: String, enum: ["Submitted", "Pending Review", "Under Investigation", "Additional Information Required", "Escalated", "Resolved", "Closed", "Rejected", "Pending", "Under Review", "Evidence Required"] },
      status: { type: String, enum: ["Submitted", "Pending Review", "Under Investigation", "Additional Information Required", "Escalated", "Resolved", "Closed", "Rejected", "Pending", "Under Review", "Evidence Required"] },
      note: { type: String, default: "" },
      changedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
      changedAt: { type: Date, default: Date.now },
    }],
    investigationNotes: [{
      note: { type: String, required: true, maxlength: 4000 },
      createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
      createdAt: { type: Date, default: Date.now },
    }],
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    aiAssessment: {
      risk: { type: String, enum: ["Low", "Medium", "High", "Critical", null], default: null },
      classification: String,
      summary: String,
      reasons: [String],
      recommendedSteps: [String],
      suspiciousIndicators: [String],
      evidenceObservations: [String],
      victimSafetyRecommendations: [String],
      preventionSuggestions: [String],
      confidence: { type: String, enum: ["Low", "Medium", "High", null] },
      analysisLimitations: [String],
      assessedAt: Date,
      model: String,
    },
    aiAnalysisStatus: { type: String, enum: ["processing", "complete", "not_configured", "failed"], default: "not_configured" },
    aiInvestigations: [{
      version: { type: Number, required: true },
      classification: String,
      risk: { type: String, enum: ["Low", "Medium", "High", "Critical", null], default: null },
      summary: String,
      suspiciousIndicators: [String],
      evidenceObservations: [String],
      recommendedSteps: [String],
      victimSafetyRecommendations: [String],
      preventionSuggestions: [String],
      confidence: { type: String, enum: ["Low", "Medium", "High", null] },
      analysisLimitations: [String],
      model: String,
      requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
      reasons: [String],
      createdAt: { type: Date, default: Date.now },
    }],
    acknowledgements: [{
      storageName: { type: String, required: true },
      version: { type: Number, required: true },
      includesAi: { type: Boolean, default: false },
      createdAt: { type: Date, default: Date.now },
    }],
    acknowledgementEmail: {
      consented: { type: Boolean, default: false },
      status: { type: String, enum: ["not_requested", "queued", "sending", "sent", "failed", "unavailable", "pdf_unavailable"], default: "not_requested" },
      sentAt: Date,
      attempts: { type: Number, default: 0 },
      lastError: String,
    },
    submissionEmailStatus: { type: String, enum: ["queued", "sending", "sent", "failed", "unavailable"] },
  },
  {
    timestamps: true,
  }
);

const Incident = mongoose.model("Incident", incidentSchema);

export default Incident;
