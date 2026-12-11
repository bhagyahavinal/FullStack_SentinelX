import nodemailer from "nodemailer";
import Incident from "../models/Incident.js";

const maskEmail = (value = "") => {
  const [local = "", domain = ""] = String(value).split("@");
  return domain ? `${local.slice(0, 1)}***@${domain}` : "[missing]";
};

const escapeHtml = (value = "") => String(value)
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;")
  .replace(/'/g, "&#39;");

const emailLog = (event, details = {}) => {
  console.log(`[email] ${JSON.stringify({
    at: new Date().toISOString(),
    event,
    ...details,
  })}`);
};

const smtpSettings = () => {
  const gmailUser = String(process.env.EMAIL_USER || "").trim();
  const gmailPassword = String(process.env.EMAIL_PASS || "").replace(/\s/g, "");
  if (gmailUser && gmailPassword) {
    return {
      host: "smtp.gmail.com",
      port: 587,
      secure: false,
      user: gmailUser,
      password: gmailPassword,
      from: String(process.env.EMAIL_FROM || gmailUser).trim(),
      mode: "gmail"
    };
  }

  const host = String(process.env.SMTP_HOST || "").trim();
  const user = String(process.env.SMTP_USER || "").trim();
  const from = String(process.env.SMTP_FROM || user).trim();
  const password = String(process.env.SMTP_PASSWORD || "");
  const port = Number(process.env.SMTP_PORT || 587);
  const secure = String(process.env.SMTP_SECURE || "false").toLowerCase() === "true";

  // Gmail displays App Passwords with spaces. Those spaces are formatting,
  // not part of the credential, and cause an otherwise valid login to fail.
  const normalizedPassword = host.toLowerCase() === "smtp.gmail.com"
    ? password.replace(/\s/g, "")
    : password;

  return { host, port, secure, user, password: normalizedPassword, from, mode: "smtp" };
};

const smtpConfigured = () => {
  const { host, port, user, password, from } = smtpSettings();
  return Boolean(host && port > 0 && user && password && from);
};

const createTransport = () => {
  const { host, port, secure, user, password } = smtpSettings();
  if (smtpSettings().mode === "gmail") {
    return nodemailer.createTransport({
      service: "gmail",
      auth: { user, pass: password },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
    });
  }
  return nodemailer.createTransport({
  host,
  port,
  secure,
  connectionTimeout: 10_000,
  greetingTimeout: 10_000,
  socketTimeout: 15_000,
  auth: user && password
    ? { user, pass: password }
    : undefined,
  });
};

export async function verifySmtpConnection() {
  const settings = smtpSettings();
  emailLog("smtp.verify.start", {
    host: settings.host || "[missing]",
    port: settings.port,
    secure: settings.secure,
    user: maskEmail(settings.user),
    from: maskEmail(settings.from),
    configured: smtpConfigured(),
  });
  if (!smtpConfigured()) {
    emailLog("smtp.verify.not_configured");
    return { success: false, message: "SMTP is not configured. Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, and SMTP_FROM in the root .env." };
  }
  const transport = createTransport();
  try {
    await transport.verify();
    emailLog("smtp.verify.success", { host: settings.host, port: settings.port });
    return { success: true, message: "SMTP connection and authentication verified." };
  } catch (error) {
    emailLog("smtp.verify.failure", {
      code: error.code,
      responseCode: error.responseCode,
      response: error.response,
      message: error.message,
    });
    if (error.responseCode === 535 || error.code === "EAUTH") {
      return { success: false, message: "SMTP rejected the configured login. Check SMTP_USER and SMTP_PASSWORD; Gmail requires an App Password." };
    }
    if (["ETIMEDOUT", "ESOCKET", "ECONNECTION", "ECONNREFUSED"].includes(error.code)) {
      return { success: false, message: "Could not connect to the SMTP server. Check SMTP_HOST, SMTP_PORT, and SMTP_SECURE." };
    }
    return { success: false, message: "SMTP verification failed. Check the mail server settings in the root .env." };
  } finally {
    transport.close();
    emailLog("smtp.verify.closed");
  }
}

async function deliverMail({ to, subject, text, html, attachments, kind, caseId }) {
  emailLog("send.start", {
    kind,
    caseId,
    recipient: maskEmail(to),
    subject,
    hasAttachment: Boolean(attachments?.length),
    configured: smtpConfigured(),
  });
  if (!smtpConfigured()) {
    emailLog("send.skipped_not_configured", { kind, caseId, recipient: maskEmail(to) });
    return "unavailable";
  }
  try {
    const transport = createTransport();
    emailLog("send.transport_created", { kind, caseId, host: smtpSettings().host, port: smtpSettings().port });
    try {
      const safeText = escapeHtml(text).replace(/\n/g, "<br>");
      const autoHtml = `<div style="margin:0;background:#eef3f8;padding:32px;font-family:Arial,sans-serif;color:#172033"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center"><table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #dce5ef"><tr><td style="background:#10283d;padding:22px 28px;color:#ffffff"><div style="font-size:20px;font-weight:bold">Sentinel<span style="color:#78b7ff">X</span></div><div style="margin-top:5px;font-size:11px;color:#bdd4ea;letter-spacing:1px">AI-POWERED CYBERCRIME INTELLIGENCE</div></td></tr><tr><td style="padding:28px;line-height:1.65;font-size:14px"><div style="white-space:pre-line">${safeText}</div><p style="margin-top:24px;font-size:12px;color:#667085">AI assessments and platform updates are advisory. SentinelX does not replace an official investigation or law enforcement.</p></td></tr></table></td></tr></table></div>`;
      const info = await transport.sendMail({ from: smtpSettings().from, to, subject, text, html: html || autoHtml, attachments });
      emailLog("send.smtp_accepted", {
        kind,
        caseId,
        recipient: maskEmail(to),
        messageId: info.messageId || "unknown",
        response: info.response || "unknown",
      });
      return "sent";
    } finally {
      transport.close();
      emailLog("send.transport_closed", { kind, caseId });
    }
  } catch (error) {
    emailLog("send.failure", {
      kind,
      caseId,
      recipient: maskEmail(to),
      subject,
      code: error.code,
      responseCode: error.responseCode,
      response: error.response,
      message: error.message,
    });
    return "failed";
  }
}

export async function sendRegistrationEmail(user) {
  return deliverMail({
    kind: "registration",
    to: user.email,
    subject: "Your SentinelX account is ready",
    text: `Hello ${user.name},\n\nYour SentinelX account has been created. Sign in to report incidents and follow case updates.`,
  });
}

export async function sendIncidentConfirmationEmail(incident) {
  return deliverMail({
    kind: "incident_confirmation",
    caseId: incident.caseId,
    to: incident.victimEmail,
    subject: `SentinelX received complaint ${incident.caseId}`,
    text: `SentinelX\n\nYour incident report was received.\nComplaint ID: ${incident.caseId}\nCategory: ${incident.incidentType}\nSubmitted: ${new Date(incident.createdAt || Date.now()).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST\nCurrent status: ${incident.status}\n\nSign in to SentinelX to track updates. Keep your complaint ID for reference.`,
  });
}

export async function sendStatusUpdateEmail(incident, message = incident.investigationHistory?.at(-1)?.note, previousStatus = incident.investigationHistory?.at(-1)?.previousStatus) {
  return deliverMail({
    kind: "status_update",
    caseId: incident.caseId,
    to: incident.victimEmail,
    subject: `SentinelX case update · ${incident.caseId}`,
    text: `SentinelX investigation update\n\nComplaint ID: ${incident.caseId}\nCategory: ${incident.incidentType}\nPrevious status: ${previousStatus || "Not recorded"}\nUpdated status: ${incident.status}\nDate: ${new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST${message ? `\nAdmin remarks: ${message}` : ""}\n\nSign in to SentinelX to review the full case history and notifications.`,
  });
}

export async function queueAcknowledgementEmail(incident, pdfPath) {
  emailLog("ack.queue.start", { caseId: incident.caseId, incidentId: String(incident._id), hasPdfPath: Boolean(pdfPath) });
  const current = await Incident.findById(incident._id);
  if (!current) {
    emailLog("ack.queue.stopped_incident_not_found", { caseId: incident.caseId });
    return "failed";
  }
  emailLog("ack.queue.loaded", {
    caseId: current.caseId,
    consented: current.acknowledgementEmail?.consented,
    status: current.acknowledgementEmail?.status,
    recipient: maskEmail(current.victimEmail),
  });
  if (!current.acknowledgementEmail?.consented) {
    emailLog("ack.queue.skipped_no_consent", { caseId: current.caseId });
    return "not_requested";
  }
  if (["sent", "sending"].includes(current.acknowledgementEmail.status)) {
    emailLog("ack.queue.skipped_duplicate", { caseId: current.caseId, status: current.acknowledgementEmail.status });
    return current.acknowledgementEmail.status;
  }
  if (!smtpConfigured()) {
    emailLog("ack.queue.unavailable", { caseId: current.caseId });
    current.acknowledgementEmail.status = "unavailable";
    current.submissionEmailStatus = "unavailable";
    await current.save();
    return "unavailable";
  }
  current.acknowledgementEmail.status = "sending";
  current.submissionEmailStatus = "sending";
  current.acknowledgementEmail.attempts = (current.acknowledgementEmail.attempts || 0) + 1;
  await current.save();
  emailLog("ack.queue.sending", { caseId: current.caseId, attempt: current.acknowledgementEmail.attempts });
  const status = await deliverMail({
      kind: "acknowledgement",
      caseId: current.caseId,
      to: current.victimEmail,
      subject: `SentinelX complaint acknowledgement · ${current.caseId}`,
      text: `Your complaint ${current.caseId} was received. The acknowledgement PDF is attached. This is not an official FIR or government document.`,
      attachments: [{ filename: `SentinelX-${current.caseId}.pdf`, path: pdfPath, contentType: "application/pdf" }],
  });
  current.acknowledgementEmail.status = status;
  current.submissionEmailStatus = status;
  if (status === "sent") current.acknowledgementEmail.sentAt = new Date();
  if (status === "failed") current.acknowledgementEmail.lastError = "Delivery failed; the PDF remains available for download.";
  await current.save();
  emailLog("ack.queue.completed", { caseId: current.caseId, status });
  return status;
}

export const isSmtpConfigured = smtpConfigured;
