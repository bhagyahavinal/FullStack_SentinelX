import nodemailer from "nodemailer";
import Incident from "../models/Incident.js";

const smtpConfigured = () => Boolean(process.env.SMTP_HOST && process.env.SMTP_PORT && process.env.SMTP_FROM);

async function deliverMail({ to, subject, text, attachments }) {
  if (!smtpConfigured()) return "unavailable";
  try {
    const transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT),
      secure: process.env.SMTP_SECURE === "true",
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
      auth: process.env.SMTP_USER && process.env.SMTP_PASSWORD ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } : undefined,
    });
    try {
      await transport.sendMail({ from: process.env.SMTP_FROM, to, subject, text, attachments });
      return "sent";
    } finally {
      transport.close();
    }
  } catch (error) {
    console.error("Email delivery failed:", error.message);
    return "failed";
  }
}

export async function sendRegistrationEmail(user) {
  return deliverMail({
    to: user.email,
    subject: "Your CyberTrace AI account is ready",
    text: `Hello ${user.name},\n\nYour CyberTrace AI account has been created. Sign in to report incidents and follow case updates.`,
  });
}

export async function sendIncidentConfirmationEmail(incident) {
  return deliverMail({
    to: incident.victimEmail,
    subject: `CyberTrace AI received complaint ${incident.caseId}`,
    text: `CyberTrace AI\n\nYour incident report was received.\nComplaint ID: ${incident.caseId}\nCategory: ${incident.incidentType}\nSubmitted: ${new Date(incident.createdAt || Date.now()).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST\nCurrent status: ${incident.status}\n\nSign in to CyberTrace AI to track updates. Keep your complaint ID for reference.`,
  });
}

export async function sendStatusUpdateEmail(incident, message = incident.investigationHistory?.at(-1)?.note) {
  return deliverMail({
    to: incident.victimEmail,
    subject: `CyberTrace AI case update · ${incident.caseId}`,
    text: `CyberTrace AI investigation update\n\nComplaint ID: ${incident.caseId}\nCategory: ${incident.incidentType}\nUpdated status: ${incident.status}\nDate: ${new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST${message ? `\nInvestigation update: ${message}` : ""}\n\nSign in to CyberTrace AI to review the full case history and notifications.`,
  });
}

export async function queueAcknowledgementEmail(incident, pdfPath) {
  const current = await Incident.findById(incident._id);
  if (!current?.acknowledgementEmail?.consented || current.acknowledgementEmail.status === "sent" || current.acknowledgementEmail.status === "sending") return;
  if (!smtpConfigured()) {
    current.acknowledgementEmail.status = "unavailable";
    current.submissionEmailStatus = "unavailable";
    await current.save();
    return;
  }
  current.acknowledgementEmail.status = "sending";
  current.submissionEmailStatus = "sending";
  current.acknowledgementEmail.attempts = (current.acknowledgementEmail.attempts || 0) + 1;
  await current.save();
  const status = await deliverMail({
      to: current.victimEmail,
      subject: `CyberTrace AI complaint acknowledgement · ${current.caseId}`,
      text: `Your complaint ${current.caseId} was received. The acknowledgement PDF is attached. This is not an official FIR or government document.`,
      attachments: [{ filename: `CyberTrace-${current.caseId}.pdf`, path: pdfPath, contentType: "application/pdf" }],
  });
  current.acknowledgementEmail.status = status;
  current.submissionEmailStatus = status;
  if (status === "sent") current.acknowledgementEmail.sentAt = new Date();
  if (status === "failed") current.acknowledgementEmail.lastError = "Delivery failed; the PDF remains available for download.";
  await current.save();
}

export const isSmtpConfigured = smtpConfigured;
