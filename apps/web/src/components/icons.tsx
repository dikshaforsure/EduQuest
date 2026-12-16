import type { SVGProps } from "react";

/**
 * The app's icons (UI redesign): one 24px grid, 1.8px round strokes, currentColor.
 * Decorative by default; give the control around an icon its accessible name.
 */
const paths = {
  list: "M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01",
  progress: "M4 20V11M10 20V5M16 20v-6M21 20H3",
  coach: "M4 5h16v11H9l-5 4V5ZM8 9h8M8 12h5",
  ask: "M6 3h9l4 4v14H6V3ZM10 10.5a2.5 2.5 0 1 1 3 2.45V14M12.5 17v.01",
  dashboard: "M4 4h7v7H4V4ZM13 4h7v4h-7V4ZM13 10h7v10h-7V10ZM4 13h7v7H4v-7Z",
  school: "M3 9.5 12 5l9 4.5-9 4.5-9-4.5ZM7 11.5V16c1.5 1.4 3.2 2 5 2s3.5-.6 5-2v-4.5M21 9.5V15",
  people: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2.5 20c.6-3.4 3.2-5.5 6.5-5.5s5.9 2.1 6.5 5.5M16 4.3a3.5 3.5 0 0 1 0 6.4M18 14.8c2 .8 3.2 2.6 3.5 5.2",
  traces: "M4 6h16M4 12h10M4 18h6M17 15l3 3-3 3",
  games: "M7 8h10a4 4 0 0 1 4 4v1a4 4 0 0 1-7 2.6h-4A4 4 0 0 1 3 13v-1a4 4 0 0 1 4-4ZM8 11v3M6.5 12.5h3M15.5 12h.01M17.5 14h.01",
  documents: "M7 3h7l5 5v13H7V3ZM14 3v5h5M10 13h6M10 17h4",
  copilot: "M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8L12 3ZM18 15l.8 2.2L21 18l-2.2.8L18 21l-.8-2.2L15 18l2.2-.8L18 15Z",
  questions: "M5 4h14v16H5V4ZM9 9h6M9 13h6M9 17h3",
  insights: "M4 4h4v4H4V4ZM10 4h4v4h-4V4ZM16 4h4v4h-4V4ZM4 10h4v4H4v-4ZM10 10h4v4h-4v-4ZM4 16h4v4H4v-4Z",
  quality: "M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6l7-3ZM8.5 12l2.5 2.5 4.5-5",
  children: "M8 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM16.5 11a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM3 20c.4-3.6 2.4-6 5-6s4.6 2.4 5 6M13.5 20c.3-2.8 1.5-4.8 3-4.8 1.8 0 3.2 1.9 3.5 4.8",
  feedback: "M4 4h16v12h-6l-4 4v-4H4V4ZM9 9.5h.01M15 9.5h.01M9 12.5c1.7 1.3 4.3 1.3 6 0",
  bell: "M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15L6 16ZM10 20.5a2 2 0 0 0 4 0",
  menu: "M4 7h16M4 12h16M4 17h16",
  close: "M6 6l12 12M18 6 6 18",
  trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5",
  check: "M5 12.5l4.5 4.5L19 7",
  cross: "M7 7l10 10M17 7 7 17",
  minus: "M6 12h12",
  alert: "M12 8v5M12 16.5v.01M10.3 3.9 2.6 17.5A2 2 0 0 0 4.3 20.5h15.4a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z",
  info: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 11v5M12 7.5v.01",
  signOut: "M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10",
  key: "M14.5 9.5a4.5 4.5 0 1 1-1.3-3.2M13.2 6.3 20 13v3h-3v-2h-2v-2h-2",
  chevronDown: "M6 9l6 6 6-6",
  chevronRight: "M9 6l6 6-6 6",
  arrowLeft: "M19 12H5M11 6l-6 6 6 6",
  external: "M14 4h6v6M20 4l-9 9M18 14v6H4V6h6",
  thumbUp: "M7 10v10H4V10h3ZM7 10l4-7c1.4 0 2.3 1 2 2.5L12.5 9H19a2 2 0 0 1 2 2.3l-1.2 7A2 2 0 0 1 17.8 20H7",
  thumbDown: "M7 14V4H4v10h3ZM7 14l4 7c1.4 0 2.3-1 2-2.5l-.5-3.5H19a2 2 0 0 0 2-2.3l-1.2-7A2 2 0 0 0 17.8 4H7",
  play: "M7 4.5v15l12-7.5-12-7.5Z",
  page: "M7 3h7l5 5v13H7V3ZM14 3v5h5",
  refresh: "M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7",
  eye: "M2.5 12S6 5 12 5s9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7ZM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z",
  eyeOff: "M3 3l18 18M10.6 5.1A9 9 0 0 1 12 5c6 0 9.5 7 9.5 7a16.8 16.8 0 0 1-2.9 3.9M6.6 6.6C3.9 8.4 2.5 12 2.5 12S6 19 12 19c1.8 0 3.3-.6 4.6-1.4M9.9 9.9a3 3 0 0 0 4.2 4.2",
  globe: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM3 12h18M12 3c2.5 2.5 3.8 5.5 3.8 9s-1.3 6.5-3.8 9c-2.5-2.5-3.8-5.5-3.8-9S9.5 5.5 12 3Z",
} as const;

export type IconName = keyof typeof paths;

export function Icon({ name, size = 20, ...p }: { name: IconName; size?: number } & SVGProps<SVGSVGElement>) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...p}
    >
      <path d={paths[name]} />
    </svg>
  );
}

/** The EduQuest mark: a 3 by 3 pulli grid with one kolam loop drawn around it. */
export function KolamMark({ size = 28, loop = "var(--color-turmeric)" }: { size?: number; loop?: string }) {
  const dots = [5, 14, 23];
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" aria-hidden="true" focusable="false">
      <g fill="currentColor">
        {dots.flatMap((y) => dots.map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r={2} />))}
      </g>
      <path d="M14 1.5C19 1.5 26.5 9 26.5 14S19 26.5 14 26.5 1.5 19 1.5 14 9 1.5 14 1.5Z" fill="none" stroke={loop} strokeWidth={1.6} />
    </svg>
  );
}

/**
 * A pulli kolam: an n×n grid of dots turned 45°, a scalloped border that loops round every edge dot,
 * and the lattice lines between the dots. The dots are there first; the line draws once (kolam-draw),
 * the way a kolam is made. Decorative.
 */
export function KolamFigure({
  n = 5,
  className,
  draw = true,
  dot = "currentColor",
  line = "var(--color-turmeric)",
}: {
  n?: number;
  className?: string;
  draw?: boolean;
  dot?: string;
  line?: string;
}) {
  const s = 24;
  const size = n * s;
  const c = size / 2;
  const r = s / 2;
  let border = "M0 0";
  for (let k = 0; k < n; k++) border += `A${r} ${r} 0 0 1 ${(k + 1) * s} 0`;
  for (let k = 0; k < n; k++) border += `A${r} ${r} 0 0 1 ${size} ${(k + 1) * s}`;
  for (let k = n; k > 0; k--) border += `A${r} ${r} 0 0 1 ${(k - 1) * s} ${size}`;
  for (let k = n; k > 0; k--) border += `A${r} ${r} 0 0 1 0 ${(k - 1) * s}`;
  const lattice: string[] = [];
  for (let k = 1; k < n; k++) lattice.push(`M${k * s} 0V${size}`, `M0 ${k * s}H${size}`);
  const half = c * Math.SQRT2 + r + 4;
  const drawStyle = (delay: number) =>
    draw
      ? ({ strokeDasharray: 1, ["--kolam-length" as string]: 1, animationDuration: "900ms", animationDelay: `${delay}ms` } as React.CSSProperties)
      : undefined;
  return (
    <svg
      viewBox={`${c - half} ${c - half} ${half * 2} ${half * 2}`}
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <g transform={`rotate(45 ${c} ${c})`}>
        <g fill="none" stroke={line} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
          <path d={border} pathLength={1} className={draw ? "animate-kolam-draw" : undefined} style={drawStyle(0)} />
          {lattice.map((d, i) => (
            <path key={d} d={d} pathLength={1} className={draw ? "animate-kolam-draw" : undefined} style={drawStyle(500 + i * 60)} />
          ))}
        </g>
        <g fill={dot}>
          {Array.from({ length: n * n }, (_, i) => (
            <circle key={i} cx={((i % n) + 0.5) * s} cy={(Math.floor(i / n) + 0.5) * s} r={2.6} />
          ))}
        </g>
      </g>
    </svg>
  );
}
