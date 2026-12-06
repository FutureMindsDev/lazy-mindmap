import lazyBearMarkUrl from "../assets/lazy-bear-mark.webp";

interface LazyBearMarkProps {
  size?: number;
  animated?: boolean;
  decorative?: boolean;
  className?: string;
}

export function LazyBearMark({
  size = 28,
  animated = false,
  decorative = true,
  className = "",
}: LazyBearMarkProps) {
  const classes = ["mf-bear-mark-img", animated ? "is-thinking" : "", className]
    .filter(Boolean)
    .join(" ");

  return (
    <img
      src={lazyBearMarkUrl}
      width={size}
      height={size}
      decoding="async"
      alt={decorative ? "" : "Lazy Bear mascot"}
      aria-hidden={decorative ? "true" : undefined}
      className={classes}
    />
  );
}

const LOCKUP_SIZE_PX = {
  sm: 28,
  md: 34,
  lg: 42,
} as const;

interface LazyBearLockupProps {
  size?: keyof typeof LOCKUP_SIZE_PX;
  hideWordmarkOnMobile?: boolean;
  className?: string;
}

export function LazyBearLockup({
  size = "sm",
  hideWordmarkOnMobile = false,
  className = "",
}: LazyBearLockupProps) {
  const px = LOCKUP_SIZE_PX[size];
  const classes = [
    "mf-brand",
    `is-size-${size}`,
    hideWordmarkOnMobile ? "" : "is-static-lockup",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={classes}>
      <LazyBearMark size={px} decorative />
      <span className="mf-brand-name">
        Lazy<em>Mindmap</em>
      </span>
    </div>
  );
}
