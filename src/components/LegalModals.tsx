import { AlertTriangle, FileText, Scale } from "lucide-react";
import { NativeDialog } from "./NativeDialog";

const DRAFT_LEGAL_NOTICE =
  "Draft template — not legal advice; review by counsel recommended prior to launch";

interface TermsModalProps {
  open: boolean;
  onClose: () => void;
  onOpenPrivacy?: () => void;
}

interface PrivacyModalProps {
  open: boolean;
  onClose: () => void;
  onOpenTerms?: () => void;
}

export function TermsModal({ open, onClose, onOpenPrivacy }: TermsModalProps) {
  return (
    <NativeDialog open={open} onClose={onClose} title="Terms & Conditions" maxWidth="720px">
      <div className="mf-legal-doc">
        <div className="mf-legal-draft-banner" role="note">
          <AlertTriangle size={15} aria-hidden="true" />
          <span>{DRAFT_LEGAL_NOTICE}</span>
        </div>

        <p className="mf-legal-meta">
          <FileText size={13} aria-hidden="true" /> Effective Date: Placeholder (Pre-Launch Draft) ·
          Service: LazyMindmap
        </p>

        <section>
          <h3>1. Free Service &amp; Accounts</h3>
          <p>
            LazyMindmap provides free keyboard-first mind mapping, rich formatting, and export tools
            for both guest users and registered accounts. Signing in (via Firebase Authentication
            using Email/Password or Google) is optional and enables cloud map syncing and account
            preferences.
          </p>
        </section>

        <section>
          <h3>2. Data Storage: Local IndexedDB vs. Hybrid Cloud</h3>
          <ul>
            <li>
              <strong>Guest Mode:</strong> Maps and assets created without signing in are stored
              locally inside your browser (<code>IndexedDB</code> and <code>localStorage</code>) and
              are not automatically backed up to LazyMindmap cloud servers.
            </li>
            <li>
              <strong>Signed-In Accounts:</strong> Maps, attachments, and account metadata are synced
              across hybrid cloud storage (MongoDB Atlas and/or Turso) alongside a local browser{" "}
              <code>IndexedDB</code> cache for offline resilience.
            </li>
          </ul>
        </section>

        <section>
          <h3>3. 90-Day Inactivity Data Deletion Policy</h3>
          <p>
            To keep free hosting sustainable, <strong>data inactive for 90 days is deleted for both
            guest and logged-in users</strong>:
          </p>
          <ul>
            <li>
              <strong>Guest Users:</strong> Local browser storage (<code>IndexedDB</code>) inactive
              for 90 days is automatically cleared on next visit.
            </li>
            <li>
              <strong>Logged-In Users:</strong> Cloud maps, uploaded attachments, vaulted keys, and
              account records inactive for 90 days are permanently purged.{" "}
              <strong>
                Prior to deletion, reminder emails are sent to logged-in users&apos; registered email
                addresses
              </strong>{" "}
              so you can sign in to keep your account active.
            </li>
          </ul>
        </section>

        <section>
          <h3>4. External AI Providers &amp; BYOK Boundaries</h3>
          <ul>
            <li>
              <strong>External Providers:</strong> When you run AI features, your prompt, selected
              node context, and any attached files are transmitted to third-party AI providers (such
              as Google Gemini, OpenAI, Anthropic, or a custom OpenAI-compatible endpoint you
              configure) and are governed by that provider&apos;s terms and policies.
            </li>
            <li>
              <strong>BYOK Encrypted Cloud Vault:</strong> API keys saved in your Cloud Vault are
              encrypted at rest using AES-256-GCM bound to your account ID and are never returned in
              plaintext to the browser.
            </li>
            <li>
              <strong>BYOK Session-Only (RAM):</strong> Session keys stay strictly in browser memory
              (RAM), are transmitted via the <code>X-BYOK-Key</code> request header only for active
              requests, are never saved to <code>localStorage</code> or our database, and are cleared
              when you close the tab or sign out.
            </li>
          </ul>
        </section>

        <section>
          <h3>5. Voluntary Non-Refundable Donations</h3>
          <p>
            LazyMindmap may display a static KBZPay QR code for optional community support. Any
            donation is <strong>strictly voluntary and non-refundable</strong>, does not constitute a
            purchase of goods or services, and does not unlock any features, AI quotas, storage
            limits, or service-level guarantees.
          </p>
        </section>

        <section>
          <h3>6. Acceptable Use &amp; Disclaimers</h3>
          <p>
            You agree not to abuse free AI trial protections, bypass rate limits, upload illegal or
            malicious content, or probe restricted network endpoints. The service is provided
            &ldquo;as is&rdquo; without warranties of any kind; please keep regular local exports (
            <code>.json</code> or <code>.md</code>) of important maps.
          </p>
        </section>

        <section>
          <h3>7. Governing Law</h3>
          <p>
            These Terms are governed by{" "}
            <code>
              [Governing Law &amp; Jurisdiction Placeholder — specify applicable jurisdiction prior
              to production launch]
            </code>
            , without regard to conflict-of-law principles.
          </p>
        </section>

        {onOpenPrivacy && (
          <div className="mf-legal-footer">
            <span>Review how we handle your data:</span>
            <button type="button" className="mf-link-btn" onClick={onOpenPrivacy}>
              View Privacy Policy
            </button>
          </div>
        )}
      </div>
    </NativeDialog>
  );
}

export function PrivacyModal({ open, onClose, onOpenTerms }: PrivacyModalProps) {
  return (
    <NativeDialog open={open} onClose={onClose} title="Privacy Policy" maxWidth="720px">
      <div className="mf-legal-doc">
        <div className="mf-legal-draft-banner" role="note">
          <AlertTriangle size={15} aria-hidden="true" />
          <span>{DRAFT_LEGAL_NOTICE}</span>
        </div>

        <p className="mf-legal-meta">
          <Scale size={13} aria-hidden="true" /> Effective Date: Placeholder (Pre-Launch Draft) ·
          Service: LazyMindmap
        </p>

        <section>
          <h3>1. Data We Store (Local IndexedDB vs. Hybrid Cloud)</h3>
          <ul>
            <li>
              <strong>Guest Mode:</strong> Mind maps, drafts, and uploaded media remain in your
              browser&apos;s local <code>IndexedDB</code> and <code>localStorage</code>.
            </li>
            <li>
              <strong>Signed-In Accounts:</strong> We store your Firebase Authentication identifiers
              (<code>uid</code>, email address, verification status, display name, and avatar URL)
              along with synced mind maps and uploaded node attachments across our hybrid cloud
              storage (MongoDB Atlas and/or Turso).
            </li>
          </ul>
        </section>

        <section>
          <h3>2. External AI Providers &amp; BYOK Key Handling</h3>
          <ul>
            <li>
              <strong>Third-Party AI Processing:</strong> Requests sent through the AI Assistant are
              forwarded to the AI provider you select (e.g., Google Gemini, OpenAI, Anthropic, or a
              custom endpoint). We do not train AI models on your mind maps.
            </li>
            <li>
              <strong>BYOK Vault vs. RAM Boundaries:</strong> Keys stored in the{" "}
              <strong>Encrypted Cloud Vault</strong> are encrypted server-side with AES-256-GCM (only
              a masked hint such as <code>sk-a••••9z1q</code> is shown in the UI). Keys kept in{" "}
              <strong>Session-Only (RAM)</strong> mode live solely in browser memory, are never
              persisted to <code>localStorage</code> or server storage, and vanish on tab close or
              sign-out.
            </li>
          </ul>
        </section>

        <section>
          <h3>3. Security &amp; Anti-Abuse Signals</h3>
          <p>
            To protect the limited free AI trials from automated abuse, we process HMAC-hashed
            normalized email addresses, a SHA-256 device fingerprint header, a signed{" "}
            <code>HttpOnly</code> cookie (<code>lm_device_id</code>), and hashed IP / coarse region
            signals.
          </p>
        </section>

        <section>
          <h3>4. 90-Day Inactivity Retention &amp; Deletion</h3>
          <p>
            <strong>
              Data inactive for 90 days is deleted for both guest and logged-in users:
            </strong>
          </p>
          <ul>
            <li>
              <strong>Guest Users:</strong> Local guest <code>IndexedDB</code> data is purged on
              browser startup once 90 days have elapsed since last activity.
            </li>
            <li>
              <strong>Logged-In Users:</strong> Inactive cloud maps, uploaded files, BYOK vault
              entries, and account records are permanently deleted after 90 days of inactivity.{" "}
              <strong>
                Before deletion occurs, reminder emails are sent to your registered email address
              </strong>{" "}
              so you have advance notice to sign in and retain your data.
            </li>
          </ul>
        </section>

        <section>
          <h3>5. Voluntary Donations</h3>
          <p>
            LazyMindmap displays only a static KBZPay QR image for voluntary tips. We do not collect
            or store payment card numbers, transaction IDs, or payment receipt screenshots on our
            servers.
          </p>
        </section>

        <section>
          <h3>6. Your Choices &amp; Governing Law / Contact</h3>
          <p>
            You can export your mind maps anytime in JSON, Markdown, MindMup, FreeMind, SVG, or PNG
            formats, delete your vaulted BYOK key from the AI drawer, or remove maps directly in the
            app. For privacy inquiries or deletion requests:{" "}
            <code>
              [Privacy Contact Email &amp; Governing Law Placeholder — update prior to production
              launch]
            </code>
            .
          </p>
        </section>

        {onOpenTerms && (
          <div className="mf-legal-footer">
            <span>Review service terms:</span>
            <button type="button" className="mf-link-btn" onClick={onOpenTerms}>
              View Terms &amp; Conditions
            </button>
          </div>
        )}
      </div>
    </NativeDialog>
  );
}
