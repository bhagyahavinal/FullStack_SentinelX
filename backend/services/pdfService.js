import PDFDocument from "pdfkit";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Keep private PDFs on the existing persistent evidence volume in hosted deployments.
const reportDir = fileURLToPath(new URL("../uploads/.reports/", import.meta.url));
export const getAcknowledgementPath = (storageName) => {
  if (!/^[a-f0-9-]+\.pdf$/i.test(String(storageName || ""))) return null;
  const target = path.join(reportDir, path.basename(storageName));
  return existsSync(target) ? target : null;
};

const maskEmail = (value = "") => {
  const [name, domain] = String(value).split("@");
  return domain ? `${name.slice(0, 1)}***@${domain}` : "Not available";
};
const maskPhone = (value = "") => String(value).replace(/\d(?=\d{4})/g, "*");
const maskReference = (value = "") => value ? `****${String(value).slice(-4)}` : "Not provided";
const text = (doc, label, value) => {
  doc.font("Helvetica-Bold").text(label);
  doc.font("Helvetica").text(String(value ?? "Not provided"));
  doc.moveDown(0.6);
};

export async function createAcknowledgement(incident, { version = 1, includeAi = false } = {}) {
  await mkdir(reportDir, { recursive: true });
  const storageName = `${randomUUID()}.pdf`;
  const filePath = path.join(reportDir, storageName);
  const doc = new PDFDocument({ size: "A4", margin: 52, info: { Title: `CyberTrace AI Acknowledgement ${incident.caseId}`, Author: "CyberTrace AI" } });
  const chunks = [];
  doc.on("data", (chunk) => chunks.push(chunk));
  const completed = new Promise((resolve, reject) => { doc.on("end", resolve); doc.on("error", reject); });
  doc.fillColor("#10283d").fontSize(22).font("Helvetica-Bold").text("CyberTrace AI", { align: "left" });
  doc.fillColor("#39718c").fontSize(10).font("Helvetica").text("CYBERCRIME REPORT ACKNOWLEDGEMENT", { characterSpacing: 1.2 });
  doc.moveDown(1.2).fillColor("#10283d");
  text(doc, "Complaint reference ID", incident.caseId);
  text(doc, "Report version and generated", `Version ${version} · ${new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST`);
  text(doc, "Submission date", new Date(incident.createdAt || Date.now()).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }));
  text(doc, "Current status", incident.status || "Pending");
  text(doc, "Status history", incident.investigationHistory?.length ? incident.investigationHistory.map((entry) => `${new Date(entry.changedAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} · ${entry.status}${entry.note ? ` — ${entry.note}` : ""}`).join("\n") : "Pending · Incident submitted");
  text(doc, "Incident category", incident.incidentType);
  text(doc, "Payment method", incident.paymentMethod || "Not provided");
  text(doc, "Transaction reference (masked)", maskReference(incident.transactionId));
  text(doc, "Incident date", new Date(incident.incidentDate).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" }));
  text(doc, "Reported financial loss", Number(incident.financialLoss) > 0 ? `INR ${Number(incident.financialLoss).toLocaleString("en-IN")}` : "Not provided");
  text(doc, "Contact email (masked)", maskEmail(incident.victimEmail));
  text(doc, "Complainant", incident.victimName || "Not provided");
  text(doc, "Contact phone (masked)", maskPhone(incident.victimPhone));
  text(doc, "Complaint description", incident.description);
  text(doc, "Evidence filenames", incident.evidence?.length ? incident.evidence.map((file) => file.fileName).join(", ") : "No evidence attached");
  if (includeAi && incident.aiAssessment?.summary) {
    text(doc, "Preliminary AI summary", incident.aiAssessment.summary);
    text(doc, "Recommended next steps", incident.aiAssessment.recommendedSteps?.join("\n• ") || "Follow up with the investigating authority.");
    text(doc, "Victim safety guidance", incident.aiAssessment.victimSafetyRecommendations?.join("\n• ") || "Contact your bank/payment provider promptly if funds or credentials may be at risk.");
    text(doc, "Prevention suggestions", incident.aiAssessment.preventionSuggestions?.join("\n• ") || "Do not share OTPs or passwords.");
  } else {
    text(doc, "Recommended next steps", "Keep transaction records and original evidence. Contact your bank or payment provider promptly if funds may be at risk.");
    text(doc, "Victim safety guidance", "Do not share OTPs, PINs, passwords, or remote access. Contact your bank immediately if credentials or funds are at risk.");
    text(doc, "Prevention suggestions", "Use official support channels, preserve original messages and URLs, and avoid responding to suspicious callers.");
  }
  doc.fontSize(10).font("Helvetica-Bold").text("Official Indian reporting resources");
  doc.font("Helvetica").text("National Cyber Crime Reporting Portal: https://cybercrime.gov.in/");
  doc.text("Cybercrime Helpline: 1930");
  doc.moveDown().font("Helvetica-Bold").fillColor("#9a3a35").text("Important disclaimer");
  doc.font("Helvetica").fillColor("#333333").text("This is a CyberTrace AI-generated informational acknowledgement. It is not an official FIR, police report, or government-issued document.");
  doc.moveDown(0.5).fontSize(9).text("Any AI-generated assessment is preliminary assistance only, based on information supplied in the complaint. It is not proof of a crime or an official investigation decision.");
  doc.end();
  await completed;
  await writeFile(filePath, Buffer.concat(chunks), { mode: 0o600 });
  return { storageName, path: filePath, version, includesAi: Boolean(includeAi), createdAt: new Date() };
}

// Admin-only export. Keep this separate from user acknowledgements so the
// complete report can include complainant details and investigation notes.
export async function createIncidentExport(incidents) {
  const doc = new PDFDocument({ size: "A4", margin: 48, info: { Title: "CyberTrace AI Complete Incident Report", Author: "CyberTrace AI" } });
  const chunks = [];
  doc.on("data", (chunk) => chunks.push(chunk));
  const completed = new Promise((resolve, reject) => { doc.on("end", resolve); doc.on("error", reject); });
  doc.fillColor("#10283d").font("Helvetica-Bold").fontSize(22).text("CyberTrace AI");
  doc.fillColor("#39718c").font("Helvetica").fontSize(10).text("COMPLETE INCIDENT REPORT");
  doc.moveDown().fillColor("#333333").fontSize(9).text(`Generated ${new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST · ${incidents.length} incident(s)`);
  for (const incident of incidents) {
    doc.addPage().fillColor("#10283d").font("Helvetica-Bold").fontSize(16).text(`Incident ${incident.caseId}`);
    doc.moveDown(0.7).fillColor("#333333").fontSize(10).font("Helvetica-Bold").text("Complainant");
    doc.font("Helvetica").text(`Name: ${incident.victimName || "Not provided"}`)
      .text(`Email: ${incident.victimEmail || "Not provided"}`)
      .text(`Phone: ${incident.victimPhone || "Not provided"}`);
    doc.moveDown(0.5).font("Helvetica-Bold").text("Incident details");
    doc.font("Helvetica").text(`Category: ${incident.incidentType}`)
      .text(`Submitted: ${new Date(incident.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST`)
      .text(`Incident date: ${new Date(incident.incidentDate).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })}`)
      .text(`Status: ${incident.status}`)
      .text(`Payment: ${incident.paymentMethod || "Not provided"}`)
      .text(`Reported loss: INR ${Number(incident.financialLoss || 0).toLocaleString("en-IN")}`)
      .text(`Transaction reference: ${maskReference(incident.transactionId)}`);
    doc.moveDown(0.5).font("Helvetica-Bold").text("Description");
    doc.font("Helvetica").text(incident.description || "Not provided");
    doc.moveDown(0.5).font("Helvetica-Bold").text("Evidence");
    doc.font("Helvetica").text(incident.evidence?.length ? incident.evidence.map((file) => `${file.fileName} (${file.fileType || "file"})`).join("; ") : "No evidence attached");
    doc.moveDown(0.5).font("Helvetica-Bold").text("Investigation history");
    doc.font("Helvetica").text(incident.investigationHistory?.length ? incident.investigationHistory.map((entry) => `${new Date(entry.changedAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} · ${entry.status}${entry.note ? ` — ${entry.note}` : ""}`).join("\n") : "No investigation history recorded.");
    if (incident.investigationNotes?.length) {
      doc.moveDown(0.5).font("Helvetica-Bold").text("Investigation notes");
      doc.font("Helvetica").text(incident.investigationNotes.map((entry) => `${new Date(entry.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} — ${entry.note}`).join("\n"));
    }
    if (incident.aiAssessment?.summary) {
      doc.moveDown(0.5).font("Helvetica-Bold").text("AI-generated preliminary analysis");
      doc.font("Helvetica").text(`Classification: ${incident.aiAssessment.classification || "Not assessed"}`)
        .text(`Risk: ${incident.aiAssessment.risk || "Not assessed"}`)
        .text(incident.aiAssessment.summary)
        .text(`Indicators: ${(incident.aiAssessment.suspiciousIndicators || []).join("; ") || "None recorded"}`)
        .text(`Recommendations: ${(incident.aiAssessment.recommendedSteps || []).join("; ") || "None recorded"}`)
        .text("AI analysis is advisory. It is not a verified investigative finding or legal determination.");
    }
  }
  doc.end();
  await completed;
  return Buffer.concat(chunks);
}
