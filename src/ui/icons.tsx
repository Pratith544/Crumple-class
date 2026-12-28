/** Small drawings of each supply. */
export function SupplyIcon({ kind }: { kind: number }) {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" stroke="#2b2d42" strokeWidth="2.4" strokeLinejoin="round">
      {kind === 0 && <g transform="rotate(45 24 24)"><path d="M20 6h8v26l-4 9-4-9z" fill="#f7b92b" /><path d="M20 32h8l-4 9z" fill="#f1cd98" /><path d="M20 6h8v5h-8z" fill="#ef8f9b" /></g>}
      {kind === 1 && <path d="M11 17l8-8 12 1 8 9-1 12-9 8-12-1-8-9zM19 9l4 10 8-9M23 19l-12-2M23 19l3 12 12 0M26 31l-9 7M23 19l16 0" fill="#fffdf7" />}
      {kind === 2 && <g transform="rotate(-24 24 24)"><path d="M6 16h15v16H6z" fill="#ef8f9b" /><path d="M21 16h21v16H21z" fill="#3f8fd0" /></g>}
      {kind === 3 && <><path d="M8 32l5-18h22l5 18z" fill="#e8573f" /><path d="M18 14l12 0-5 18-11 0z" fill="#eef3f6" /><circle cx="22" cy="23" r="2.6" fill="#8e9aa3" /></>}
      {kind === 4 && <><path d="M7 27h34v11H7z" fill="#59606b" /><path d="M14 27v11M24 27v11M34 27v11" stroke="#dfe3e6" /><path d="M5 17h38v10H5z" fill="#f1cd98" /><path d="M15 12h18v5H15z" fill="#e8573f" /></>}
      {kind === 5 && <><path d="M19 6h10v12l11 20a3 3 0 0 1-3 4H11a3 3 0 0 1-3-4l11-20z" fill="#eef9fa" /><path d="M15 26h18l7 12a3 3 0 0 1-3 4H11a3 3 0 0 1-3-4z" fill="#6fd03a" /><path d="M17 6h14" /><circle cx="21" cy="34" r="2" fill="#d6ff9e" /><circle cx="28" cy="31" r="1.6" fill="#d6ff9e" /></>}
    </svg>
  );
}
