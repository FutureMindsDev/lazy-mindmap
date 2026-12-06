import { AlertTriangle, FileText, Scale } from "lucide-react";
import { useI18n } from "../i18n/I18nContext";
import { NativeDialog } from "./NativeDialog";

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
  const { t } = useI18n();

  return (
    <NativeDialog open={open} onClose={onClose} title={t("legal.termsTitle")} maxWidth="720px">
      <div className="mf-legal-doc">
        <div className="mf-legal-draft-banner" role="note">
          <AlertTriangle size={15} aria-hidden="true" />
          <span>{t("legal.draftNotice")}</span>
        </div>

        <p className="mf-legal-meta">
          <FileText size={13} aria-hidden="true" /> {t("legal.meta")}
        </p>

        <section>
          <h3>{t("legal.terms.s1Title")}</h3>
          <p>{t("legal.terms.s1Body")}</p>
        </section>

        <section>
          <h3>{t("legal.terms.s2Title")}</h3>
          <ul>
            <li>
              <strong>{t("legal.terms.s2GuestLabel")}</strong> {t("legal.terms.s2GuestBody")}
            </li>
            <li>
              <strong>{t("legal.terms.s2AuthLabel")}</strong> {t("legal.terms.s2AuthBody")}
            </li>
          </ul>
        </section>

        <section>
          <h3>{t("legal.terms.s3Title")}</h3>
          <p>{t("legal.terms.s3Intro")}</p>
          <ul>
            <li>
              <strong>{t("legal.terms.s3GuestLabel")}</strong> {t("legal.terms.s3GuestBody")}
            </li>
            <li>
              <strong>{t("legal.terms.s3AuthLabel")}</strong> {t("legal.terms.s3AuthBody")}
            </li>
          </ul>
        </section>

        <section>
          <h3>{t("legal.terms.s4Title")}</h3>
          <ul>
            <li>
              <strong>{t("legal.terms.s4ExtLabel")}</strong> {t("legal.terms.s4ExtBody")}
            </li>
            <li>
              <strong>{t("legal.terms.s4VaultLabel")}</strong> {t("legal.terms.s4VaultBody")}
            </li>
            <li>
              <strong>{t("legal.terms.s4RamLabel")}</strong> {t("legal.terms.s4RamBody")}
            </li>
          </ul>
        </section>

        <section>
          <h3>{t("legal.terms.s5Title")}</h3>
          <p>{t("legal.terms.s5Body")}</p>
        </section>

        <section>
          <h3>{t("legal.terms.s6Title")}</h3>
          <p>{t("legal.terms.s6Body")}</p>
        </section>

        <section>
          <h3>{t("legal.terms.s7Title")}</h3>
          <p>{t("legal.terms.s7Body")}</p>
        </section>

        {onOpenPrivacy && (
          <div className="mf-legal-footer">
            <span>{t("legal.terms.footerPrompt")}</span>
            <button type="button" className="mf-link-btn" onClick={onOpenPrivacy}>
              {t("legal.terms.viewPrivacy")}
            </button>
          </div>
        )}
      </div>
    </NativeDialog>
  );
}

export function PrivacyModal({ open, onClose, onOpenTerms }: PrivacyModalProps) {
  const { t } = useI18n();

  return (
    <NativeDialog open={open} onClose={onClose} title={t("legal.privacyTitle")} maxWidth="720px">
      <div className="mf-legal-doc">
        <div className="mf-legal-draft-banner" role="note">
          <AlertTriangle size={15} aria-hidden="true" />
          <span>{t("legal.draftNotice")}</span>
        </div>

        <p className="mf-legal-meta">
          <Scale size={13} aria-hidden="true" /> {t("legal.meta")}
        </p>

        <section>
          <h3>{t("legal.privacy.s1Title")}</h3>
          <ul>
            <li>
              <strong>{t("legal.privacy.s1GuestLabel")}</strong> {t("legal.privacy.s1GuestBody")}
            </li>
            <li>
              <strong>{t("legal.privacy.s1AuthLabel")}</strong> {t("legal.privacy.s1AuthBody")}
            </li>
          </ul>
        </section>

        <section>
          <h3>{t("legal.privacy.s2Title")}</h3>
          <ul>
            <li>
              <strong>{t("legal.privacy.s2ThirdLabel")}</strong> {t("legal.privacy.s2ThirdBody")}
            </li>
            <li>
              <strong>{t("legal.privacy.s2ByokLabel")}</strong> {t("legal.privacy.s2ByokBody")}
            </li>
          </ul>
        </section>

        <section>
          <h3>{t("legal.privacy.s3Title")}</h3>
          <p>{t("legal.privacy.s3Body")}</p>
        </section>

        <section>
          <h3>{t("legal.privacy.s4Title")}</h3>
          <p>{t("legal.privacy.s4Intro")}</p>
          <ul>
            <li>
              <strong>{t("legal.privacy.s4GuestLabel")}</strong> {t("legal.privacy.s4GuestBody")}
            </li>
            <li>
              <strong>{t("legal.privacy.s4AuthLabel")}</strong> {t("legal.privacy.s4AuthBody")}
            </li>
          </ul>
        </section>

        <section>
          <h3>{t("legal.privacy.s5Title")}</h3>
          <p>{t("legal.privacy.s5Body")}</p>
        </section>

        <section>
          <h3>{t("legal.privacy.s6Title")}</h3>
          <p>{t("legal.privacy.s6Body")}</p>
        </section>

        {onOpenTerms && (
          <div className="mf-legal-footer">
            <span>{t("legal.privacy.footerPrompt")}</span>
            <button type="button" className="mf-link-btn" onClick={onOpenTerms}>
              {t("legal.privacy.viewTerms")}
            </button>
          </div>
        )}
      </div>
    </NativeDialog>
  );
}
