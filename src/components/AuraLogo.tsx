interface AuraLogoProps {
  className?: string;
}

/**
 * Minimal geometric "A" + radar trajectory convergence mark for AURA.
 */
export function AuraLogo({ className = 'w-5 h-5' }: AuraLogoProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Outer radar arc */}
      <path
        d="M4.5 19.5C6.2 14.5 8.8 7.5 12 3.5C15.2 7.5 17.8 14.5 19.5 19.5"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Converging horizon sweep */}
      <path
        d="M7.5 14.5C9.4 13.6 14.6 13.6 16.5 14.5"
        stroke="#3B82F6"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
      {/* Apex trajectory node */}
      <circle cx="12" cy="9.5" r="1.6" fill="#3B82F6" />
    </svg>
  );
}
