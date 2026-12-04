interface LoadingSpinnerProps {
  size?: number;
  strokeWidth?: number;
  label?: string;
  className?: string;
}

/**
 * Reusable accessible SVG loading spinner.
 */
export function LoadingSpinner({
  size = 18,
  strokeWidth = 2.6,
  label,
  className = "",
}: LoadingSpinnerProps) {
  const svg = (
    <svg
      className={label ? "mf-loading-spinner" : `mf-loading-spinner ${className}`.trim()}
      viewBox="0 0 24 24"
      width={size}
      height={size}
      aria-hidden="true"
    >
      <circle
        className="mf-loading-spinner-track"
        cx="12"
        cy="12"
        r="9"
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        opacity="0.22"
      />
      <circle
        className="mf-loading-spinner-arc"
        cx="12"
        cy="12"
        r="9"
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeDasharray="34 24"
      />
    </svg>
  );

  if (label) {
    return (
      <span
        className={`mf-loading-spinner-wrap ${className}`.trim()}
        role="status"
        aria-live="polite"
        aria-label={label}
      >
        {svg}
      </span>
    );
  }

  return svg;
}
