import { Heart, ShieldCheck } from "lucide-react";
import kbzpayQrUrl from "../assets/kbzpay_qr.jpg";
import { useI18n } from "../i18n/I18nContext";
import { LazyBearLockup } from "./LazyBearLockup";
import { NativeDialog } from "./NativeDialog";

const KBZPAY_PAYEE_NAME = "Arkar Chan Myae (*******4519)";

interface DonateModalProps {
  open: boolean;
  onClose: () => void;
}

export function DonateModal({ open, onClose }: DonateModalProps) {
  const { t } = useI18n();

  return (
    <NativeDialog open={open} onClose={onClose} title={t("donate.title")} maxWidth="420px">
      <div className="mf-donate-wrap">
        <div className="mf-donate-brand-header">
          <LazyBearLockup size="md" />
        </div>
        <div className="mf-kbz-qr-card">
          <img
            src={kbzpayQrUrl}
            alt={t("donate.qrAlt")}
            className="mf-kbz-qr-img"
          />
          <div className="mf-kbz-payee">
            <ShieldCheck size={14} aria-hidden="true" />
            <span>{KBZPAY_PAYEE_NAME}</span>
          </div>
          <p className="mf-kbz-warning">
            {t("donate.verifyPrefix")} <strong>{KBZPAY_PAYEE_NAME}</strong>{" "}
            {t("donate.verifySuffix")}
          </p>
        </div>

        <div className="mf-donate-note">
          <p>
            <Heart size={14} aria-hidden="true" className="mf-donate-heart" />{" "}
            <strong>{t("donate.freeTitle")}</strong> {t("donate.freeDesc")}
          </p>
          <p>{t("donate.tipDesc")}</p>
        </div>
      </div>
    </NativeDialog>
  );
}
