import { Link } from "react-router-dom";
import {
  Activity,
  ArrowRight,
  BrainCircuit,
  ChevronDown,
  Eye,
  FileCheck2,
  Fingerprint,
  LockKeyhole,
  Radar,
  Shield,
  ShieldCheck,
  Siren,
  UserRoundCheck
} from "lucide-react";
import "./HomePage.css";

const steps = [
  { icon: Fingerprint, number: "01", title: "Report securely", text: "Submit incident details and supporting evidence from a protected personal workspace." },
  { icon: BrainCircuit, number: "02", title: "Analyze intelligently", text: "Gemini-supported triage summarizes risks and suspicious indicators for human review." },
  { icon: Radar, number: "03", title: "Track investigation", text: "Follow status changes, remarks and case history with clear timestamps." }
];

const faq = [
  ["Is SentinelX a law enforcement agency?", "No. SentinelX is an incident-reporting and case-management platform. AI analysis is advisory and does not verify a crime or replace official investigations."],
  ["Can I upload evidence securely?", "Authorized users can attach PDF, JPG, PNG and plain-text evidence. Evidence downloads are restricted to the case owner or an administrator."],
  ["How do I track my complaint?", "Sign in to your personal workspace, open My Complaints, and refresh the case timeline to view the latest administrator status and remarks."],
  ["What should I do in an active financial scam?", "Contact your bank or payment provider promptly and use the official Indian cybercrime reporting portal or emergency cybercrime helpline 1930."]
];

export default function HomePage() {
  return (
    <main className="home-page">
      <header className="home-nav home-container">
        <Link to="/" className="home-brand" aria-label="SentinelX home">
          <span className="home-brand-icon"><Shield size={23} /></span>
          <span>Sentinel<b>X</b><small>CYBERCRIME INTELLIGENCE</small></span>
        </Link>
        <nav aria-label="Main navigation">
          <a href="#platform">Platform</a>
          <a href="#how-it-works">How it works</a>
          <a href="#security">Security</a>
          <Link className="home-nav-login" to="/login">Sign in <ArrowRight size={15} /></Link>
        </nav>
      </header>

      <section className="home-hero home-container">
        <div className="home-hero-copy">
          <div className="home-eyebrow"><span /> AI-POWERED CYBERCRIME INTELLIGENCE</div>
          <p className="home-kicker">SentinelX</p>
          <h1>Detect. Investigate.<br /><em>Protect.</em></h1>
          <p className="home-lede">Empowering individuals and investigators with intelligent cybercrime reporting, AI-powered incident analysis and transparent investigation tracking.</p>
          <div className="home-actions">
            <Link className="home-button home-button-primary" to="/login">Get started <ArrowRight size={17} /></Link>
            <Link className="home-button home-button-secondary" to="/login">Report an incident</Link>
            <a className="home-button home-button-ghost" href="#platform">Explore platform <ChevronDown size={16} /></a>
          </div>
          <div className="home-assurance"><LockKeyhole size={15} /> Private by role. Protected by design.</div>
        </div>

        <div className="home-visual" aria-label="SentinelX security operations visualization">
          <div className="visual-grid" />
          <div className="orbit orbit-one" /><div className="orbit orbit-two" /><div className="orbit orbit-three" />
          <div className="shield-stage">
            <div className="shield-ring ring-one" /><div className="shield-ring ring-two" />
            <div className="shield-core"><ShieldCheck size={92} strokeWidth={1.15} /><span><b>SENTINELX</b><small>PROTECTED</small></span></div>
          </div>
          <div className="visual-node node-a"><span><BrainCircuit size={16} /></span><small>AI TRIAGE</small></div>
          <div className="visual-node node-b"><span><Eye size={16} /></span><small>MONITOR</small></div>
          <div className="visual-node node-c"><span><Siren size={16} /></span><small>ESCALATE</small></div>
        </div>
      </section>

      <section className="home-trust">
        <div className="home-container trust-grid">
          <div><ShieldCheck size={18} /><span><b>Role-based access</b><small>User and administrator isolation</small></span></div>
          <div><Fingerprint size={18} /><span><b>Evidence integrity</b><small>Private attachment handling</small></span></div>
          <div><BrainCircuit size={18} /><span><b>AI-assisted review</b><small>Human oversight remains essential</small></span></div>
          <div><Activity size={18} /><span><b>Transparent progress</b><small>Timestamped case history</small></span></div>
        </div>
      </section>

      <section className="home-platform home-container" id="platform">
        <div className="home-section-heading">
          <span>INTELLIGENCE WORKSPACE</span>
          <h2>One platform. Complete case visibility.</h2>
          <p>Built for people who need to report clearly and investigators who need to act responsibly.</p>
        </div>
        <div className="platform-grid">
          <article className="platform-feature feature-primary">
            <div className="feature-icon"><BrainCircuit size={22} /></div>
            <span className="feature-label">AI CYBER INTELLIGENCE</span>
            <h3>Turn incident details into structured review.</h3>
            <p>Classification, risk assessment, suspicious indicators and recommended safety actions support an investigator's next step.</p>
            <div className="feature-preview"><span>Assessment mode</span><strong>ADVISORY</strong><div><i /></div></div>
          </article>
          <article className="platform-feature">
            <div className="feature-icon"><FileCheck2 size={21} /></div>
            <span className="feature-label">SECURE REPORTING</span>
            <h3>Preserve the story and evidence.</h3>
            <p>Submit incident context, financial details and supporting files in an accessible case record.</p>
          </article>
          <article className="platform-feature">
            <div className="feature-icon"><UserRoundCheck size={21} /></div>
            <span className="feature-label">CASE MANAGEMENT</span>
            <h3>Keep every update traceable.</h3>
            <p>Status history, investigator remarks and in-app notifications remain available to the correct account.</p>
          </article>
        </div>
      </section>

      <section className="home-process" id="how-it-works">
        <div className="home-container">
          <div className="home-section-heading"><span>HOW SENTINELX WORKS</span><h2>From first report to informed review</h2><p>A clear workflow that keeps victims and investigators aligned.</p></div>
          <div className="home-steps">{steps.map(({ icon: Icon, number, title, text }) => <article className="home-step" key={number}><div className="home-step-top"><span className="home-step-icon"><Icon size={20} /></span><span>{number}</span></div><h3>{title}</h3><p>{text}</p></article>)}</div>
        </div>
      </section>

      <section className="home-security home-container" id="security">
        <div className="security-copy">
          <span className="home-section-kicker">SECURITY & PRIVACY</span>
          <h2>Designed for confidential case handling.</h2>
          <p>SentinelX separates public registration from administrator access, checks report ownership and keeps private evidence outside public static routes.</p>
          <ul><li><ShieldCheck size={16} /> Authenticated sessions and role guards</li><li><LockKeyhole size={16} /> Restricted evidence and report downloads</li><li><Activity size={16} /> Persistent status history and audit activity</li></ul>
        </div>
        <div className="security-panel">
          <div className="security-panel-head"><span><span className="status-dot" /> SYSTEM STATUS</span><small>PROTECTED</small></div>
          <div className="security-meter"><div><Fingerprint size={24} /><span>Identity verification</span><b>ACTIVE</b></div><div><LockKeyhole size={24} /><span>Evidence isolation</span><b>ENABLED</b></div><div><Eye size={24} /><span>Investigation audit</span><b>LIVE</b></div></div>
        </div>
      </section>

      <section className="home-faq home-container">
        <div className="home-section-heading"><span>FREQUENTLY ASKED</span><h2>Clear answers before you begin</h2></div>
        <div className="faq-grid">{faq.map(([question, answer]) => <article key={question}><h3>{question}</h3><p>{answer}</p></article>)}</div>
      </section>

      <section className="home-bottom home-container">
        <div><span className="home-bottom-icon"><ShieldCheck size={21} /></span><div><h2>Start with a secure SentinelX account</h2><p>Report with clarity. Preserve evidence. Follow every authorized update.</p></div></div>
        <Link className="home-button home-button-primary" to="/login">Continue to sign in <ArrowRight size={17} /></Link>
      </section>

      <footer className="home-footer home-container"><span>SentinelX</span><p>AI-Powered Cybercrime Intelligence & Investigation Platform</p><a href="https://cybercrime.gov.in/" target="_blank" rel="noreferrer">Official Indian cybercrime portal</a></footer>
    </main>
  );
}
