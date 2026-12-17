/**
 * Original decorative SVG artwork for the CancerSense AI theme (awareness ribbon, cell clusters, scan
 * illustration, wave ornaments). Purely decorative: all elements are aria-hidden and carry no data.
 */

import { useId } from "react";

const RIBBON = "M 28 134 L 63 70 C 80 40 71 10 50 10 C 29 10 20 40 37 70 L 72 134";

// SVG ids must be unique per instance: the logo and waves render twice (desktop sidebar + mobile header), and a
// url(#id) that resolves to the copy inside a display:none container does not paint.
export function RibbonLogo({ className = "h-12 w-9" }: { className?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg viewBox="0 0 100 140" className={className} aria-hidden>
      <defs>
        <linearGradient id={`rl-g-${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#7CF2C4" /><stop offset="1" stopColor="#0F9F6E" />
        </linearGradient>
      </defs>
      <path d={RIBBON} fill="none" stroke={`url(#rl-g-${id})`} strokeWidth="17" strokeLinejoin="round" />
      <path d="M 46 96 L 54 82" stroke="#04120D" strokeWidth="3" opacity="0.5" />
    </svg>
  );
}

// Deterministic pseudo-random points for the network mesh (no Math.random: stable renders and screenshots)
function mesh(n: number, seed: number, w: number, h: number) {
  let s = seed;
  const r = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  return Array.from({ length: n }, () => [r() * w, r() * h] as const);
}

export function HeroArt({ className = "" }: { className?: string }) {
  const pts = mesh(160, 7, 100, 140).filter(([x, y]) => {
    // keep points near the ribbon band (rough mask) so the mesh hugs the ribbon
    const loop = Math.hypot(x - 50, y - 38) < 34 && Math.hypot(x - 50, y - 38) > 14;
    const tails = y > 60 && Math.abs(Math.abs(x - 50) - (y - 60) * 0.52) < 9;
    return loop || tails;
  });
  const cells = [
    { cx: 330, cy: 300, r: 120, o: 0.9 }, { cx: 420, cy: 150, r: 70, o: 0.55 }, { cx: 250, cy: 420, r: 60, o: 0.5 },
    { cx: 455, cy: 395, r: 85, o: 0.45 }, { cx: 380, cy: 40, r: 45, o: 0.35 },
  ];
  return (
    <svg viewBox="0 0 520 470" className={className} aria-hidden preserveAspectRatio="xMidYMid slice">
      <defs>
        <radialGradient id="cell-g" cx="0.4" cy="0.35" r="0.7">
          <stop offset="0" stopColor="#3FE0B0" stopOpacity="0.9" /><stop offset="0.55" stopColor="#127A5D" stopOpacity="0.7" />
          <stop offset="1" stopColor="#06261C" stopOpacity="0" />
        </radialGradient>
        <pattern id="cell-dots" width="9" height="9" patternUnits="userSpaceOnUse">
          <circle cx="3" cy="3" r="1.6" fill="#8FF5D0" opacity="0.35" /><circle cx="7.5" cy="7" r="1.1" fill="#0B3D2E" opacity="0.6" />
        </pattern>
        <filter id="glow" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="6" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
        <filter id="soft"><feGaussianBlur stdDeviation="3" /></filter>
        <linearGradient id="rib-g" x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0" stopColor="#7CF2C4" stopOpacity="0.95" /><stop offset="1" stopColor="#1FB57A" stopOpacity="0.85" />
        </linearGradient>
      </defs>
      {/* cell clusters */}
      {cells.map((c, i) => (
        <g key={i} opacity={c.o} filter={i > 0 ? "url(#soft)" : undefined}>
          {/* bumpy membrane: small lobes around the rim */}
          {Array.from({ length: 18 }, (_, k) => {
            const a = (k / 18) * Math.PI * 2;
            return <circle key={k} cx={c.cx + Math.cos(a) * c.r * 0.9} cy={c.cy + Math.sin(a) * c.r * 0.9} r={c.r * 0.16} fill="url(#cell-g)" />;
          })}
          <circle cx={c.cx} cy={c.cy} r={c.r} fill="url(#cell-g)" />
          <circle cx={c.cx} cy={c.cy} r={c.r * 0.92} fill="url(#cell-dots)" />
        </g>
      ))}
      {/* network lines in the background */}
      <g stroke="#2EE59D" strokeOpacity="0.12" strokeWidth="0.8">
        {mesh(22, 3, 520, 470).map(([x, y], i, a) => i > 0 && <line key={i} x1={x} y1={y} x2={a[i - 1][0]} y2={a[i - 1][1]} />)}
      </g>
      {/* ribbon */}
      <g transform="translate(95 22) scale(2.3)" filter="url(#glow)">
        {/* translucent luminous body */}
        <path d={RIBBON} fill="none" stroke="url(#rib-g)" strokeWidth="19" strokeLinejoin="round" opacity="0.55" />
        {/* bright rim on both edges */}
        <path d={RIBBON} fill="none" stroke="#B9FBE3" strokeWidth="19.5" strokeLinejoin="round" strokeOpacity="0.85" />
        <path d={RIBBON} fill="none" stroke="#1FB57A" strokeWidth="18" strokeLinejoin="round" strokeOpacity="0.85" />
        <path d={RIBBON} fill="none" stroke="url(#rib-g)" strokeWidth="18" strokeLinejoin="round" opacity="0.45" />
        {/* fine network mesh over the ribbon */}
        <g stroke="#D7FFF0" strokeOpacity="0.55" strokeWidth="0.3">
          {pts.map(([x, y], i) => pts.slice(i + 1).filter(([x2, y2]) => Math.hypot(x2 - x, y2 - y) < 11)
            .map(([x2, y2], j) => <line key={`${i}-${j}`} x1={x} y1={y} x2={x2} y2={y2} />))}
        </g>
        {pts.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="0.8" fill="#EFFFF8" />)}
      </g>
    </svg>
  );
}

export function ScanArt({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 300 200" className={className} aria-hidden>
      <defs>
        <radialGradient id="tumor" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#FFD2C4" /><stop offset="0.35" stopColor="#FF6B5A" /><stop offset="1" stopColor="#FF6B5A" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="tissue" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#5EEAD4" stopOpacity="0.15" /><stop offset="1" stopColor="#2DD4BF" stopOpacity="0.55" />
        </linearGradient>
        <radialGradient id="scan-fade" cx="0.6" cy="0.6" r="0.6">
          <stop offset="0.55" stopColor="#fff" /><stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <mask id="scan-mask"><rect width="300" height="200" fill="url(#scan-fade)" /></mask>
        <filter id="scan-glow"><feGaussianBlur stdDeviation="2.5" /></filter>
        <pattern id="grid" width="16" height="16" patternUnits="userSpaceOnUse">
          <path d="M16 0H0V16" fill="none" stroke="#2EE59D" strokeOpacity="0.08" strokeWidth="1" />
        </pattern>
      </defs>
      <g mask="url(#scan-mask)">
      <rect width="300" height="200" fill="url(#grid)" />
      {/* stylised side profile of the chest wall and breast tissue */}
      <path d="M 120 0 C 135 30 150 55 190 80 C 235 108 240 150 205 178 C 185 194 160 196 140 200 L 300 200 L 300 0 Z"
        fill="url(#tissue)" />
      <path d="M 120 0 C 135 30 150 55 190 80 C 235 108 240 150 205 178 C 185 194 160 196 140 200"
        fill="none" stroke="#B9FBE3" strokeWidth="3" strokeOpacity="0.9" filter="url(#scan-glow)" />
      <path d="M 120 0 C 135 30 150 55 190 80 C 235 108 240 150 205 178 C 185 194 160 196 140 200"
        fill="none" stroke="#E6FFF6" strokeWidth="1.2" strokeOpacity="0.9" />
      <g stroke="#2DD4BF" strokeOpacity="0.25" fill="none">
        <path d="M 160 60 C 185 85 200 120 185 160" /><path d="M 175 70 C 205 100 212 130 198 170" /><path d="M 150 75 C 170 100 175 135 165 175" />
      </g>
      {/* glowing cell cluster */}
      <circle cx="190" cy="128" r="34" fill="url(#tumor)" opacity="0.9" />
      {[[184, 122], [196, 120], [190, 132], [180, 134], [200, 132], [192, 112], [176, 126]].map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r="4.5" fill="#FF8B78" stroke="#FFD2C4" strokeWidth="0.8" opacity="0.9" />
      ))}
      </g>
    </svg>
  );
}

/** Irregular nucleus outline (deterministic), as a closed SVG path around (cx, cy). */
function nucleusPath(cx: number, cy: number, r: number, a: number, b: number) {
  const pts = Array.from({ length: 48 }, (_, i) => {
    const t = (i / 48) * Math.PI * 2;
    const rr = r * (1 + 0.09 * Math.sin(3 * t + a) + 0.05 * Math.sin(5 * t + b) - 0.07 * Math.max(0, Math.sin(2 * t + a + b)) ** 6);
    return `${(cx + Math.cos(t) * rr).toFixed(1)} ${(cy + Math.sin(t) * rr * 0.86).toFixed(1)}`;
  });
  return `M ${pts.join(" L ")} Z`;
}

/** Microscopy-style illustration of cell nuclei with the measurements the WDBC features describe. */
export function NucleiArt({ className = "" }: { className?: string }) {
  const id = useId().replace(/:/g, "");
  const others = [
    { cx: 62, cy: 60, r: 26, a: 1.1, b: 2.3 }, { cx: 250, cy: 52, r: 22, a: 2.4, b: 0.7 },
    { cx: 70, cy: 158, r: 20, a: 0.3, b: 1.9 }, { cx: 245, cy: 155, r: 28, a: 3.0, b: 1.2 },
    { cx: 128, cy: 30, r: 14, a: 1.7, b: 2.8 }, { cx: 186, cy: 178, r: 15, a: 0.9, b: 0.4 },
  ];
  const main = { cx: 155, cy: 100, r: 50, a: 0.6, b: 1.5 };
  const concave = [[118, 78], [196, 120], [139, 139]];
  return (
    <svg viewBox="0 0 300 200" className={className} aria-hidden>
      <defs>
        <radialGradient id={`nuc-${id}`} cx="0.42" cy="0.38" r="0.7">
          <stop offset="0" stopColor="#5EEAD4" stopOpacity="0.55" /><stop offset="1" stopColor="#0F9F6E" stopOpacity="0.12" />
        </radialGradient>
        <radialGradient id={`main-${id}`} cx="0.42" cy="0.38" r="0.75">
          <stop offset="0" stopColor="#7CF2C4" stopOpacity="0.55" /><stop offset="1" stopColor="#0F9F6E" stopOpacity="0.2" />
        </radialGradient>
        <pattern id={`chrom-${id}`} width="7" height="7" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r="1.1" fill="#D7FFF0" opacity="0.35" /><circle cx="5.5" cy="5" r="0.8" fill="#04120D" opacity="0.45" />
        </pattern>
        <filter id={`glow-${id}`}><feGaussianBlur stdDeviation="2.2" /></filter>
        <radialGradient id={`fade-${id}`} cx="0.5" cy="0.5" r="0.62">
          <stop offset="0.6" stopColor="#fff" /><stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <mask id={`mask-${id}`}><rect width="300" height="200" fill={`url(#fade-${id})`} /></mask>
        <pattern id={`grid-${id}`} width="16" height="16" patternUnits="userSpaceOnUse">
          <path d="M16 0H0V16" fill="none" stroke="#2EE59D" strokeOpacity="0.08" />
        </pattern>
      </defs>
      <g mask={`url(#mask-${id})`}>
        <rect width="300" height="200" fill={`url(#grid-${id})`} />
        {others.map((n, i) => (
          <g key={i} opacity="0.75">
            <path d={nucleusPath(n.cx, n.cy, n.r, n.a, n.b)} fill={`url(#nuc-${id})`} stroke="#2DD4BF" strokeOpacity="0.55" strokeWidth="1.2" />
            <path d={nucleusPath(n.cx, n.cy, n.r, n.a, n.b)} fill={`url(#chrom-${id})`} />
          </g>
        ))}
        {/* highlighted nucleus with a traced contour */}
        <path d={nucleusPath(main.cx, main.cy, main.r, main.a, main.b)} fill={`url(#main-${id})`} />
        <path d={nucleusPath(main.cx, main.cy, main.r, main.a, main.b)} fill={`url(#chrom-${id})`} />
        <path d={nucleusPath(main.cx, main.cy, main.r, main.a, main.b)} fill="none" stroke="#B9FBE3" strokeWidth="3" strokeOpacity="0.8" filter={`url(#glow-${id})`} />
        <path d={nucleusPath(main.cx, main.cy, main.r, main.a, main.b)} fill="none" stroke="#E6FFF6" strokeWidth="1.2" strokeDasharray="4 3" />
        {/* radius measurement */}
        <line x1={main.cx} y1={main.cy} x2={main.cx + main.r * 1.02} y2={main.cy - 4} stroke="#F2F7F5" strokeWidth="1.3" strokeDasharray="3 2" />
        <circle cx={main.cx} cy={main.cy} r="2.6" fill="#F2F7F5" />
        <text x={main.cx + 16} y={main.cy - 8} fill="#F2F7F5" fontSize="10" fontFamily="Inter, sans-serif">radius</text>
        {/* concave points */}
        {concave.map(([x, y], i) => (
          <g key={i}><circle cx={x} cy={y} r="5" fill="#D9603F" opacity="0.35" /><circle cx={x} cy={y} r="2.4" fill="#FF8B78" /></g>
        ))}
        <text x="96" y="70" fill="#FF8B78" fontSize="9" fontFamily="Inter, sans-serif">concave points</text>
      </g>
    </svg>
  );
}

export function Wave({ className = "", phase = 0 }: { className?: string; phase?: number }) {
  const id = useId().replace(/:/g, "");
  const d = Array.from({ length: 41 }, (_, i) => {
    const x = (i / 40) * 300;
    const y = 22 + Math.sin(i / 40 * Math.PI * 2.2 + phase) * 8 + Math.sin(i / 40 * Math.PI * 5 + phase) * 3;
    return `${i ? "L" : "M"} ${x.toFixed(1)} ${y.toFixed(1)}`;
  }).join(" ");
  return (
    <svg viewBox="0 0 300 44" className={className} preserveAspectRatio="none" aria-hidden>
      <defs><linearGradient id={`wv-${id}`} x1="0" x2="1"><stop offset="0" stopColor="#2EE59D" stopOpacity="0.15" /><stop offset="1" stopColor="#2EE59D" stopOpacity="0.9" /></linearGradient></defs>
      <path d={d} fill="none" stroke={`url(#wv-${id})`} strokeWidth="2" />
    </svg>
  );
}
