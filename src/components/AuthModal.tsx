import { useState, type FormEvent } from "react";
import {
  AlertCircle,
  BadgeCheck,
  CheckCircle2,
  Cloud,
  Eye,
  EyeOff,
  Heart,
  KeyRound,
  Loader2,
  LogIn,
  LogOut,
  Mail,
  MailCheck,
  Shield,
  Sparkles,
  UserPlus,
  UserRound,
  LockKeyhole,
} from "lucide-react";
import { useI18n } from "../i18n/I18nContext";
import type { UserAccountState } from "../types/mindmap";
import {
  formatFirebaseAuthError,
  isFirebaseWebConfigured,
  reloadFirebaseUser,
  resendEmailVerification,
  sendPasswordReset,
  signInWithEmail,
  signInWithGoogle,
  signUpWithEmail,
  type DevPreviewUser,
} from "../utils/firebaseClient";
import { NativeDialog } from "./NativeDialog";

type AuthTab = "signin" | "signup" | "reset";

type AuthBusyAction =
  | "signin"
  | "signup"
  | "reset"
  | "google"
  | "signout"
  | "resend"
  | "verify"
  | "dev-user"
  | "dev-admin"
  | null;

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  account: UserAccountState;
  onRefreshAccount: (forceTokenRefresh?: boolean) => Promise<UserAccountState | null>;
  onSignInDevUser: (user: DevPreviewUser) => Promise<void>;
  onSignOut: () => Promise<void>;
  onOpenDonate: () => void;
  onOpenTerms: () => void;
  onOpenPrivacy: () => void;
  onOpenAdmin: () => void;
  onAnnounce: (msg: string) => void;
}

/** Official-style, crisp 18×18 provider marks. Purely decorative (aria-hidden). */
function GoogleBrandIcon() {
  return (
    <svg
      className="mf-brand-icon mf-brand-icon-google"
      width="18"
      height="18"
      viewBox="0 0 48 48"
      aria-hidden="true"
      focusable="false"
    >
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}

function FacebookBrandIcon() {
  return (
    <svg
      className="mf-brand-icon mf-brand-icon-facebook"
      width="18"
      height="18"
      viewBox="0 0 48 48"
      aria-hidden="true"
      focusable="false"
    >
      <path
        fill="#1877F2"
        d="M48 24C48 10.75 37.25 0 24 0S0 10.75 0 24c0 11.98 8.78 21.9 20.25 23.73V31.17H14.16V24h6.09v-5.42c0-6.01 3.58-9.34 9.07-9.34 2.63 0 5.38.47 5.38.47v5.91h-3.03c-2.98 0-3.91 1.85-3.91 3.75V24h6.66l-1.06 7.17h-5.6v16.56C39.22 45.9 48 35.98 48 24z"
      />
    </svg>
  );
}

/** Lightweight decorative mini mind-map hero for the auth dialog. */
function MindMapHero() {
  return (
    <div className="mf-auth-hero" aria-hidden="true">
      <svg
        className="mf-auth-hero-svg"
        viewBox="0 0 300 88"
        preserveAspectRatio="xMidYMid meet"
        focusable="false"
      >
        <g className="mf-hero-branches">
          <path d="M130 44 C100 44 96 18 64 18" />
          <path d="M130 44 C100 44 96 70 64 70" />
          <path d="M170 44 C200 44 204 18 236 18" />
          <path d="M170 44 C200 44 204 70 236 70" />
        </g>
        <g className="mf-hero-node mf-hero-node-a">
          <rect x="12" y="10" width="52" height="16" rx="8" />
          <circle cx="23" cy="18" r="3" />
        </g>
        <g className="mf-hero-node mf-hero-node-b">
          <rect x="12" y="62" width="52" height="16" rx="8" />
          <circle cx="23" cy="70" r="3" />
        </g>
        <g className="mf-hero-node mf-hero-node-c">
          <rect x="236" y="10" width="52" height="16" rx="8" />
          <circle cx="277" cy="18" r="3" />
        </g>
        <g className="mf-hero-node mf-hero-node-d">
          <rect x="236" y="62" width="52" height="16" rx="8" />
          <circle cx="277" cy="70" r="3" />
        </g>
        <g className="mf-hero-root">
          <rect x="130" y="32" width="40" height="24" rx="9" />
          <text x="150" y="44" textAnchor="middle" dominantBaseline="middle">
            M
          </text>
        </g>
      </svg>
    </div>
  );
}

/** Signed-in provider pill derived from the account's Firebase providers. */
function ProviderBadge({ provider }: { provider: string }) {
  const { t } = useI18n();
  const id = provider.toLowerCase();
  if (id.includes("google")) {
    return (
      <span className="mf-provider-badge">
        <GoogleBrandIcon /> Google
      </span>
    );
  }
  if (id.includes("facebook")) {
    return (
      <span className="mf-provider-badge">
        <FacebookBrandIcon /> Facebook
      </span>
    );
  }
  return (
    <span className="mf-provider-badge">
      <Mail size={12} aria-hidden="true" /> {t("auth.providerEmail")}
    </span>
  );
}

/** Avatar that renders photoURL with a graceful initial-letter fallback. */
function AccountAvatar({ photoURL, initial }: { photoURL: string; initial: string }) {
  const [imageFailed, setImageFailed] = useState(false);
  const hasPhoto = Boolean(photoURL) && !imageFailed;
  return (
    <span className={`mf-account-avatar${hasPhoto ? " has-photo" : ""}`} aria-hidden="true">
      {hasPhoto ? <img src={photoURL} alt="" onError={() => setImageFailed(true)} /> : initial}
    </span>
  );
}

export function AuthModal({
  open,
  onClose,
  account,
  onRefreshAccount,
  onSignInDevUser,
  onSignOut,
  onOpenDonate,
  onOpenTerms,
  onOpenPrivacy,
  onOpenAdmin,
  onAnnounce,
}: AuthModalProps) {
  const { t } = useI18n();
  const [tab, setTab] = useState<AuthTab>("signin");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [acceptedLegal, setAcceptedLegal] = useState(false);
  const [busyAction, setBusyAction] = useState<AuthBusyAction>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const busy = busyAction !== null;

  const firebaseReady = account.firebaseConfigured && isFirebaseWebConfigured();
  const isDevEnv = import.meta.env.DEV;

  const resetMessages = () => {
    setError(null);
    setNotice(null);
  };

  const handleSignInSubmit = async (e: FormEvent) => {
    e.preventDefault();
    resetMessages();
    setBusyAction("signin");
    try {
      await signInWithEmail(email, password);
      await onRefreshAccount(true);
      onAnnounce(t("auth.signedInToast"));
      onClose();
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleSignUpSubmit = async (e: FormEvent) => {
    e.preventDefault();
    resetMessages();
    if (!acceptedLegal) {
      setError(t("auth.mustAcceptLegal"));
      return;
    }
    setBusyAction("signup");
    try {
      await signUpWithEmail(fullName, email, password);
      await onRefreshAccount(true);
      setNotice(t("auth.accountCreatedNotice"));
      onAnnounce(t("auth.accountCreatedToast"));
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleResetSubmit = async (e: FormEvent) => {
    e.preventDefault();
    resetMessages();
    setBusyAction("reset");
    try {
      await sendPasswordReset(email);
      setNotice(t("auth.resetSentNotice"));
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleGoogleSignIn = async () => {
    resetMessages();
    setBusyAction("google");
    try {
      const user = await signInWithGoogle();
      if (user) {
        await onRefreshAccount(true);
        onAnnounce(t("auth.signedInGoogleToast"));
        onClose();
      }
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleResendVerification = async () => {
    resetMessages();
    setBusyAction("resend");
    try {
      await resendEmailVerification();
      setNotice(t("auth.verificationSentNotice"));
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleCheckVerification = async () => {
    resetMessages();
    setBusyAction("verify");
    try {
      await reloadFirebaseUser();
      const updated = await onRefreshAccount(true);
      if (updated?.user?.emailVerified) {
        setNotice(t("auth.verifiedNotice"));
      } else {
        setError(t("auth.notVerifiedError"));
      }
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleDevLogin = async (kind: "user" | "admin") => {
    resetMessages();
    setBusyAction(kind === "admin" ? "dev-admin" : "dev-user");
    try {
      const devUser: DevPreviewUser =
        kind === "admin"
          ? {
              uid: "dev_admin_01",
              email: "admin@lazymindmap.local",
              displayName: "Admin Preview",
              emailVerified: true,
              isAdmin: true,
            }
          : {
              uid: "dev_user_01",
              email: "user@lazymindmap.local",
              displayName: "Demo User",
              emailVerified: true,
              isAdmin: false,
            };
      await onSignInDevUser(devUser);
      onAnnounce(t("auth.devSignedInToast", { name: devUser.displayName }));
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("auth.devLoginFailed"));
    } finally {
      setBusyAction(null);
    }
  };

  const handleSignOut = async () => {
    resetMessages();
    setBusyAction("signout");
    try {
      await onSignOut();
      onAnnounce(t("auth.signedOutToast"));
      onClose();
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setBusyAction(null);
    }
  };

  if (account.authenticated && account.user) {
    const trial = account.trial;

    return (
      <NativeDialog open={open} onClose={onClose} title={t("auth.yourAccount")} maxWidth="520px">
        <div className="mf-account-card" aria-busy={busy}>
          <div className="mf-account-header">
            <div className="mf-account-avatar-wrap">
              <AccountAvatar
                photoURL={account.user.photoURL}
                initial={(account.user.displayName || account.user.email || "U")
                  .slice(0, 1)
                  .toUpperCase()}
              />
              {account.user.emailVerified && (
                <span
                  className="mf-avatar-verified"
                  role="img"
                  aria-label={t("topbar.emailVerified")}
                  title={t("topbar.emailVerified")}
                >
                  <BadgeCheck size={15} aria-hidden="true" />
                </span>
              )}
            </div>
            <div className="mf-account-meta">
              <div className="mf-account-name">
                <span>{account.user.displayName || t("auth.defaultUser")}</span>
                {account.isAdmin && (
                  <span className="mf-pill-badge is-admin">
                    <Shield size={11} aria-hidden="true" /> {t("auth.adminBadge")}
                  </span>
                )}
              </div>
              <div className="mf-account-email-row">
                <span className="mf-account-email">{account.user.email}</span>
                <ProviderBadge provider={account.user.providers?.[0] ?? "password"} />
              </div>
            </div>
          </div>

          {!account.user.emailVerified && firebaseReady && (
            <div className="mf-alert-box is-warn">
              <AlertCircle size={15} aria-hidden="true" />
              <div className="mf-alert-content">
                <strong>{t("auth.verifyBannerTitle")}</strong>{" "}
                {t("auth.verifyBannerBody", { count: account.aiLimits.maxTrialCount })}
                <div className="mf-inline-actions">
                  <button
                    type="button"
                    className="mf-chip-btn"
                    disabled={busy}
                    aria-busy={busyAction === "resend"}
                    onClick={handleResendVerification}
                  >
                    {busyAction === "resend" ? (
                      <Loader2 size={13} className="mf-spin" aria-hidden="true" />
                    ) : (
                      <MailCheck size={13} aria-hidden="true" />
                    )}{" "}
                    {t("auth.resendEmail")}
                  </button>
                  <button
                    type="button"
                    className="mf-chip-btn"
                    disabled={busy}
                    aria-busy={busyAction === "verify"}
                    onClick={handleCheckVerification}
                  >
                    {busyAction === "verify" && (
                      <Loader2 size={13} className="mf-spin" aria-hidden="true" />
                    )}{" "}
                    {t("auth.iVerified")}
                  </button>
                </div>
              </div>
            </div>
          )}

          {error && (
            <div className="mf-alert-box is-error" role="alert">
              <AlertCircle size={15} aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}
          {notice && (
            <div className="mf-alert-box is-info" role="status">
              <CheckCircle2 size={15} aria-hidden="true" />
              <span>{notice}</span>
            </div>
          )}

          <div className="mf-account-stats">
            <div className="mf-stat-tile">
              <span className="mf-stat-label">
                <Cloud size={13} aria-hidden="true" /> {t("auth.mindMapsLabel")}
              </span>
              <strong>{t("auth.freeCloudSync")}</strong>
              <small>{t("auth.freeFeaturesHint")}</small>
            </div>
            <div className="mf-stat-tile">
              <span className="mf-stat-label">
                <Sparkles size={13} aria-hidden="true" /> {t("auth.aiAccessLabel")}
              </span>
              <strong>
                {account.isAdmin ? t("auth.adminUnlimited") : t("auth.freeTrialByok")}
              </strong>
              <small>
                {account.isAdmin
                  ? t("auth.adminUnlimitedDesc")
                  : t("auth.trialsRemainingDesc", {
                      remaining: trial?.remaining ?? 0,
                      limit: trial?.limit ?? 3,
                    })}
              </small>
            </div>
          </div>

          <div className="mf-account-actions">
            <button
              type="button"
              className="mf-btn mf-btn-outline"
              disabled={busy}
              onClick={() => {
                onClose();
                onOpenDonate();
              }}
            >
              <Heart size={15} aria-hidden="true" />
              <span>{t("menu.supportDonate")}</span>
            </button>

            {account.isAdmin && (
              <button
                type="button"
                className="mf-btn mf-btn-outline"
                disabled={busy}
                onClick={() => {
                  onClose();
                  onOpenAdmin();
                }}
              >
                <Shield size={15} aria-hidden="true" />
                <span>{t("menu.adminDashboard")}</span>
              </button>
            )}

            <button
              type="button"
              className="mf-btn mf-btn-outline"
              disabled={busy}
              aria-busy={busyAction === "signout"}
              onClick={handleSignOut}
            >
              {busyAction === "signout" ? (
                <Loader2 size={15} className="mf-spin" aria-hidden="true" />
              ) : (
                <LogOut size={15} aria-hidden="true" />
              )}
              <span>{busyAction === "signout" ? t("auth.signingOut") : t("auth.signOut")}</span>
            </button>
          </div>
        </div>
      </NativeDialog>
    );
  }

  return (
    <NativeDialog open={open} onClose={onClose} title={t("auth.signInTitle")} maxWidth="470px">
      <div className="mf-auth-wrap" aria-busy={busy}>
        <MindMapHero />
        <p className="mf-auth-subtitle">
          {t("auth.subtitle", { count: account.aiLimits.maxTrialCount })}
        </p>

        {firebaseReady ? (
          <>
            <div className="mf-oauth-row">
              <button
                type="button"
                className="mf-btn mf-oauth-btn mf-oauth-google"
                disabled={busy}
                aria-busy={busyAction === "google"}
                onClick={handleGoogleSignIn}
              >
                {busyAction === "google" ? (
                  <Loader2 size={16} className="mf-spin" aria-hidden="true" />
                ) : (
                  <GoogleBrandIcon />
                )}
                <span>
                  {busyAction === "google" ? t("auth.signingIn") : t("auth.continueGoogle")}
                </span>
              </button>
            </div>

            <div className="mf-auth-divider">
              <span>{t("auth.orUseEmail")}</span>
            </div>

            <div className="mf-auth-tabs" role="tablist" aria-label={t("auth.modeAria")}>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "signin"}
                disabled={busy}
                className={`mf-chip-btn ${tab === "signin" ? "is-active" : ""}`}
                onClick={() => {
                  setTab("signin");
                  resetMessages();
                }}
              >
                <LogIn size={13} aria-hidden="true" /> {t("auth.tabSignIn")}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "signup"}
                disabled={busy}
                className={`mf-chip-btn ${tab === "signup" ? "is-active" : ""}`}
                onClick={() => {
                  setTab("signup");
                  resetMessages();
                }}
              >
                <UserPlus size={13} aria-hidden="true" /> {t("auth.tabCreate")}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "reset"}
                disabled={busy}
                className={`mf-chip-btn ${tab === "reset" ? "is-active" : ""}`}
                onClick={() => {
                  setTab("reset");
                  resetMessages();
                }}
              >
                <KeyRound size={13} aria-hidden="true" /> {t("auth.tabReset")}
              </button>
            </div>

            {error && (
              <div className="mf-alert-box is-error" role="alert">
                <AlertCircle size={15} aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}
            {notice && (
              <div className="mf-alert-box is-info" role="status">
                <CheckCircle2 size={15} aria-hidden="true" />
                <span>{notice}</span>
              </div>
            )}

            {tab === "signin" && (
              <form className="mf-auth-form" onSubmit={handleSignInSubmit}>
                <div className="mf-form-field">
                  <label htmlFor="auth-signin-email">{t("auth.emailLabel")}</label>
                  <div className="mf-input-adorned">
                    <Mail size={14} className="mf-input-icon" aria-hidden="true" />
                    <input
                      id="auth-signin-email"
                      name="email"
                      type="email"
                      autoComplete="username"
                      spellCheck={false}
                      enterKeyHint="next"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder={t("auth.emailPlaceholder")}
                    />
                  </div>
                </div>
                <div className="mf-form-field">
                  <label htmlFor="auth-signin-password">{t("auth.passwordLabel")}</label>
                  <div className="mf-password-row">
                    <div className="mf-input-adorned">
                      <LockKeyhole size={14} className="mf-input-icon" aria-hidden="true" />
                      <input
                        id="auth-signin-password"
                        name="password"
                        type={showPassword ? "text" : "password"}
                        autoComplete="current-password"
                        enterKeyHint="done"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={t("auth.passwordPlaceholder")}
                      />
                    </div>
                    <button
                      type="button"
                      className="mf-btn"
                      aria-label={showPassword ? t("auth.hidePassword") : t("auth.showPassword")}
                      onClick={() => setShowPassword((s) => !s)}
                    >
                      {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </div>
                <div className="mf-auth-form-footer">
                  <button
                    type="button"
                    className="mf-link-btn"
                    disabled={busy}
                    onClick={() => {
                      setTab("reset");
                      resetMessages();
                    }}
                  >
                    {t("auth.forgotPasswordLink")}
                  </button>
                  <button
                    type="submit"
                    className="mf-btn mf-btn-primary"
                    disabled={busy}
                    aria-busy={busyAction === "signin"}
                  >
                    {busyAction === "signin" && (
                      <Loader2 size={14} className="mf-spin" aria-hidden="true" />
                    )}
                    <span>
                      {busyAction === "signin" ? t("auth.signingIn") : t("auth.tabSignIn")}
                    </span>
                  </button>
                </div>
              </form>
            )}

            {tab === "signup" && (
              <form className="mf-auth-form" onSubmit={handleSignUpSubmit}>
                <div className="mf-form-field">
                  <label htmlFor="auth-signup-name">{t("auth.fullNameLabel")}</label>
                  <div className="mf-input-adorned">
                    <UserRound size={14} className="mf-input-icon" aria-hidden="true" />
                    <input
                      id="auth-signup-name"
                      name="fullname"
                      type="text"
                      autoComplete="name"
                      enterKeyHint="next"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder={t("auth.fullNamePlaceholder")}
                    />
                  </div>
                </div>
                <div className="mf-form-field">
                  <label htmlFor="auth-signup-email">{t("auth.emailLabel")}</label>
                  <div className="mf-input-adorned">
                    <Mail size={14} className="mf-input-icon" aria-hidden="true" />
                    <input
                      id="auth-signup-email"
                      name="email"
                      type="email"
                      autoComplete="username"
                      spellCheck={false}
                      enterKeyHint="next"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder={t("auth.emailPlaceholder")}
                    />
                  </div>
                </div>
                <div className="mf-form-field">
                  <label htmlFor="auth-signup-password">{t("auth.newPasswordLabel")}</label>
                  <div className="mf-password-row">
                    <div className="mf-input-adorned">
                      <LockKeyhole size={14} className="mf-input-icon" aria-hidden="true" />
                      <input
                        id="auth-signup-password"
                        name="new-password"
                        type={showPassword ? "text" : "password"}
                        autoComplete="new-password"
                        enterKeyHint="done"
                        minLength={6}
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={t("auth.newPasswordPlaceholder")}
                      />
                    </div>
                    <button
                      type="button"
                      className="mf-btn"
                      aria-label={showPassword ? t("auth.hidePassword") : t("auth.showPassword")}
                      onClick={() => setShowPassword((s) => !s)}
                    >
                      {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </div>
                <label className="mf-auth-consent">
                  <input
                    id="auth-signup-legal"
                    type="checkbox"
                    required
                    checked={acceptedLegal}
                    onChange={(e) => setAcceptedLegal(e.target.checked)}
                  />
                  <span>
                    {t("auth.consentPrefix")}{" "}
                    <button type="button" className="mf-link-btn" onClick={onOpenTerms}>
                      {t("menu.terms")}
                    </button>{" "}
                    {t("auth.consentAnd")}{" "}
                    <button type="button" className="mf-link-btn" onClick={onOpenPrivacy}>
                      {t("menu.privacy")}
                    </button>
                    {t("auth.consentSuffix")}
                  </span>
                </label>
                <button
                  type="submit"
                  className="mf-btn mf-btn-primary"
                  disabled={busy}
                  aria-busy={busyAction === "signup"}
                >
                  {busyAction === "signup" && (
                    <Loader2 size={14} className="mf-spin" aria-hidden="true" />
                  )}
                  <span>
                    {busyAction === "signup" ? t("auth.creatingAccount") : t("auth.tabCreate")}
                  </span>
                </button>
              </form>
            )}

            {tab === "reset" && (
              <form className="mf-auth-form" onSubmit={handleResetSubmit}>
                <div className="mf-form-field">
                  <label htmlFor="auth-reset-email">{t("auth.resetEmailLabel")}</label>
                  <div className="mf-input-adorned">
                    <Mail size={14} className="mf-input-icon" aria-hidden="true" />
                    <input
                      id="auth-reset-email"
                      name="email"
                      type="email"
                      autoComplete="username"
                      spellCheck={false}
                      enterKeyHint="done"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder={t("auth.emailPlaceholder")}
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  className="mf-btn mf-btn-primary"
                  disabled={busy}
                  aria-busy={busyAction === "reset"}
                >
                  {busyAction === "reset" && (
                    <Loader2 size={14} className="mf-spin" aria-hidden="true" />
                  )}
                  <span>
                    {busyAction === "reset" ? t("auth.sendingReset") : t("auth.sendResetLink")}
                  </span>
                </button>
              </form>
            )}
          </>
        ) : (
          <div className="mf-alert-box is-info">
            <AlertCircle size={15} aria-hidden="true" />
            <div className="mf-alert-content">
              <strong>{t("auth.firebaseMissingTitle")}</strong>
              <p style={{ margin: "4px 0 0" }}>
                {t("auth.firebaseMissingDesc")}
              </p>
              {isDevEnv && (
                <div className="mf-inline-actions" style={{ marginTop: 8 }}>
                  <button
                    type="button"
                    className="mf-btn mf-btn-primary"
                    disabled={busy}
                    aria-busy={busyAction === "dev-user"}
                    onClick={() => handleDevLogin("user")}
                  >
                    {busyAction === "dev-user" && (
                      <Loader2 size={14} className="mf-spin" aria-hidden="true" />
                    )}
                    <span>
                      {busyAction === "dev-user" ? t("auth.signingIn") : t("auth.devUserBtn")}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="mf-btn mf-btn-outline"
                    disabled={busy}
                    aria-busy={busyAction === "dev-admin"}
                    onClick={() => handleDevLogin("admin")}
                  >
                    {busyAction === "dev-admin" ? (
                      <Loader2 size={14} className="mf-spin" aria-hidden="true" />
                    ) : (
                      <Shield size={14} aria-hidden="true" />
                    )}{" "}
                    <span>
                      {busyAction === "dev-admin" ? t("auth.signingIn") : t("auth.devAdminBtn")}
                    </span>
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        <div className="mf-auth-legal-links">
          <button type="button" className="mf-link-btn" onClick={onOpenTerms}>
            {t("menu.terms")}
          </button>
          <span aria-hidden="true">·</span>
          <button type="button" className="mf-link-btn" onClick={onOpenPrivacy}>
            {t("menu.privacy")}
          </button>
        </div>
      </div>
    </NativeDialog>
  );
}
