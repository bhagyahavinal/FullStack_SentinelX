
import { useState } from "react";
import { FileWarning, Send, CheckCircle, AlertCircle } from "lucide-react";
import "./IncidentReport.css";
import { apiRequest } from "./services/api";
import { downloadAcknowledgement } from "./services/api";

const initialForm = {
  incidentType: "",
  incidentDate: "",
  description: "",
  victimPhone: "",
  financialLoss: "0",
  transactionId: "",
  paymentMethod: "UPI",
};

function IncidentReport({ token, onSubmitted }) {
  const [form, setForm] = useState(initialForm);
  const [today] = useState(() => {
    const localDate = new Date();
    localDate.setMinutes(localDate.getMinutes() - localDate.getTimezoneOffset());
    return localDate.toISOString().split("T")[0];
  });
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [evidenceFile, setEvidenceFile] = useState(null);
  const [emailAcknowledgement, setEmailAcknowledgement] = useState(false);

  const handleChange = (e) => {
    const { name, value } = e.target;

    setForm((previous) => ({
      ...previous,
      [name]: value,
    }));
  };

  const downloadReport = async () => {
    setError("");
    try {
      await downloadAcknowledgement(result.caseId, token);
    } catch (err) {
      setError(`Your incident is saved, but its acknowledgement PDF could not be downloaded (${err.message}). You can retry from My Complaints.`);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    setLoading(true);
    setError("");
    setResult(null);

    try {
      const data = await apiRequest("/incidents", { method: "POST", token, body: JSON.stringify({ ...form, financialLoss: Number(form.financialLoss), emailAcknowledgement }) });

      setResult(data);
      setForm(initialForm);
      setEmailAcknowledgement(false);
      onSubmitted?.();
      if (evidenceFile) {
        const evidence = new FormData();
        evidence.append("evidence", evidenceFile);
        try {
          await apiRequest(`/incidents/${encodeURIComponent(data.caseId)}/evidence`, { method: "POST", token, body: evidence });
        } catch (uploadError) {
          setError(`Report ${data.caseId} was saved, but the evidence upload failed: ${uploadError.message}`);
          return;
        }
        setEvidenceFile(null);
      }

    } catch (err) {
      setError(err.message || "Unable to connect to the server.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="incident-page">

      <div className="incident-intro">
        <div className="incident-label">
          <FileWarning size={17} />
          INCIDENT MANAGEMENT
        </div>

        <h2>Report Cybercrime Incident</h2>

        <p>
          Submit a detailed cybercrime report for investigation
          and case tracking.
        </p>
      </div>

      {result && (
        <div className="incident-success">
          <CheckCircle size={24} />
          <div>
            <h3>Incident Report Submitted Successfully!</h3>
            <p>Your unique case ID:</p>
            <div className="incident-result-actions"><strong>{result.caseId}</strong>
            {result.acknowledgementAvailable && <button className="text-button" onClick={downloadReport}>Download acknowledgement PDF</button>}</div>
            <p>{!result.acknowledgementAvailable ? "The report was saved. PDF generation was unavailable; you can try downloading it later from My Complaints." : result.acknowledgementEmailStatus === "unavailable" ? "Email delivery is not configured; the PDF is available to download." : result.acknowledgementEmailStatus === "sent" ? "The mail server accepted the acknowledgement email." : result.acknowledgementEmailStatus === "failed" ? "Email delivery failed; the PDF is available to download." : result.acknowledgementEmailStatus === "queued" || result.acknowledgementEmailStatus === "sending" ? "Acknowledgement email delivery is in progress; the PDF is available now." : "Your acknowledgement can be downloaded now and later from My Complaints."}</p>
            {result.acknowledgementEmailStatus === "not_requested" && result.submissionEmailStatus && <p>{result.submissionEmailStatus === "sent" ? "The mail server accepted the incident confirmation email." : result.submissionEmailStatus === "unavailable" ? "SMTP is not configured; incident email was not sent." : result.submissionEmailStatus === "failed" ? "Incident email delivery failed; your report is saved." : "Incident email is being prepared."}</p>}
            <p>{result.aiAnalysisStatus === "complete" ? "Preliminary AI analysis is saved with your case for administrator review." : result.aiAnalysisStatus === "failed" ? `Your report is saved; AI analysis was unavailable. ${result.aiAnalysisMessage || "An administrator can retry it later."}` : "Gemini is not configured. An administrator can run an assessment later."}</p>
          </div>
        </div>
      )}

      {error && (
        <div className="incident-error">
          <AlertCircle size={20} />
          {error}
        </div>
      )}

      <form className="incident-form" onSubmit={handleSubmit}>

        <section className="incident-section">
          <h3>01. Incident Information</h3>
          <p>Provide details about the cybercrime.</p>

          <div className="incident-grid">
            <div className="incident-field">
              <label>Incident Category *</label>
              <select
                name="incidentType"
                value={form.incidentType}
                onChange={handleChange}
                required
              >
                <option value="">Select category</option>
                <option value="Online Financial Fraud">Online Financial Fraud</option>
                <option value="UPI Fraud">UPI Fraud</option>
                <option value="Banking Fraud">Banking Fraud</option>
                <option value="Phishing">Phishing</option>
                <option value="Identity Theft">Identity Theft</option>
                <option value="Account Hacking">Account Hacking</option>
                <option value="Cyberstalking">Cyberstalking</option>
                <option value="Social Media Harassment">Social Media Harassment</option>
                <option value="Online Shopping Scam">Online Shopping Scam</option>
                <option value="Social Media Fraud">Social Media Fraud</option>
                <option value="Cyber Harassment">Cyber Harassment</option>
                <option value="Investment Scams">Investment Scams</option>
                <option value="Job Scams">Job Scams</option>
                <option value="Malware">Malware</option>
                <option value="Other">Other</option>
              </select>
            </div>

            <div className="incident-field">
              <label>Date of Incident *</label>
              <input
                type="date"
                name="incidentDate"
                value={form.incidentDate}
                onChange={handleChange}
                max={today}
                required
              />
            </div>
          </div>

          <div className="incident-field">
            <label>Incident Description *</label>
            <textarea
              name="description"
              placeholder="Explain what happened..."
              value={form.description}
              onChange={handleChange}
              minLength={20}
              maxLength={10000}
              rows="5"
              required
            />
          </div>
        </section>

        <label className="ack-email-consent"><input type="checkbox" checked={emailAcknowledgement} onChange={(event) => setEmailAcknowledgement(event.target.checked)} /> Email me a copy of this acknowledgement PDF at my registered email address.</label>

        <section className="incident-section">
          <h3>02. Victim Information</h3>
          <p>Enter the victim's contact information.</p>

          <div className="incident-grid">
            <div className="incident-field">
              <label>Account Name</label>
              <input type="text" value={"Uses your account profile"} disabled />
            </div>

            <div className="incident-field">
              <label>Account Email</label>
              <input type="text" value={"Uses your account profile"} disabled />
            </div>

            <div className="incident-field">
              <label>Phone Number *</label>
              <input
                type="tel"
                name="victimPhone"
                placeholder="10-digit phone number"
                pattern="[0-9]{10}"
                value={form.victimPhone}
                onChange={handleChange}
                required
              />
            </div>
          </div>
        </section>

        <section className="incident-section">
          <h3>04. Supporting Evidence (Optional)</h3>
          <p>Attach a screenshot, PDF, or text record to the new case. Maximum 10 MB.</p>
          <div className="incident-field"><label>Evidence file</label><input type="file" accept=".pdf,.jpg,.png,.txt,application/pdf,image/jpeg,image/png,text/plain" onChange={(e) => setEvidenceFile(e.target.files?.[0] || null)} /></div>
        </section>

        <section className="incident-section">
          <h3>03. Financial Information</h3>
          <p>Provide transaction and financial loss details.</p>

          <div className="incident-grid">
            <div className="incident-field">
              <label>Financial Loss (₹)</label>
              <input
                type="number"
                name="financialLoss"
                min="0"
                placeholder="Enter amount"
                value={form.financialLoss}
                onChange={handleChange}
              />
            </div>

            <div className="incident-field">
              <label>Transaction ID</label>
              <input
                type="text"
                name="transactionId"
                placeholder="Enter transaction ID"
                value={form.transactionId}
                onChange={handleChange}
              />
            </div>

            <div className="incident-field">
              <label>Payment Method *</label>
              <select
                name="paymentMethod"
                value={form.paymentMethod}
                onChange={handleChange}
                required
              >
                <option value="UPI">UPI</option>
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="Credit Card">Credit Card</option>
                <option value="Debit Card">Debit Card</option>
                <option value="Other">Other</option>
              </select>
            </div>
          </div>
        </section>

        <div className="incident-submit-area">
          <p>* Required fields</p>

          <button
            type="submit"
            className="incident-submit-btn"
            disabled={loading}
          >
            <Send size={17} />
            {loading ? "Submitting..." : "Submit Incident Report"}
          </button>
        </div>

      </form>
    </div>
  );
}

export default IncidentReport;
