import { Heart, ShieldCheck } from "lucide-react";
import kbzpayQrUrl from "../assets/kbzpay_qr.jpg";
import { LazyBearLockup } from "./LazyBearLockup";
import { NativeDialog } from "./NativeDialog";

const KBZPAY_PAYEE_NAME = "Arkar Chan Myae (*******4519)";

interface DonateModalProps {
  open: boolean;
  onClose: () => void;
}

export function DonateModal({ open, onClose }: DonateModalProps) {
  return (
    <NativeDialog open={open} onClose={onClose} title="Support LazyMindmap" maxWidth="420px">
      <div className="mf-donate-wrap">
        <div className="mf-donate-brand-header">
          <LazyBearLockup size="md" />
        </div>
        <div className="mf-kbz-qr-card">
          <img
            src={kbzpayQrUrl}
            alt="KBZPay QR code for Arkar Chan Myae"
            className="mf-kbz-qr-img"
          />
          <div className="mf-kbz-payee">
            <ShieldCheck size={14} aria-hidden="true" />
            <span>{KBZPAY_PAYEE_NAME}</span>
          </div>
          <p className="mf-kbz-warning">
            Verify the recipient name matches <strong>{KBZPAY_PAYEE_NAME}</strong> in KBZPay before
            sending.
          </p>
        </div>

        <div className="mf-donate-note">
          <p>
            <Heart size={14} aria-hidden="true" className="mf-donate-heart" />{" "}
            <strong>LazyMindmap is 100% free.</strong> Mind mapping, exports, and BYOK AI (using
            your own API key) are available to everyone without any paid plan.
          </p>
          <p>
            Contributions via KBZPay are purely voluntary and non-refundable tips to help cover
            hosting and coffee. Donations do not unlock extra features, AI quotas, or storage
            limits.
          </p>
        </div>
      </div>
    </NativeDialog>
  );
}
