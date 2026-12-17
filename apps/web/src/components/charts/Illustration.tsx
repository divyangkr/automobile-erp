import type { ReactNode } from 'react';

/** Small pictures for empty states. Decorative: the words next to them carry the message. */
export type Art = 'done' | 'road' | 'garage' | 'search' | 'people' | 'papers' | 'calendar';

const INK = '#344054';
const SOFT = '#dbe9fb';
const BLUE = '#257de0';
const LINE = '#98a2b3';

/** A car parked on the ground line. */
function Car({ x }: { x: number }) {
  return (
    <g transform={`translate(${x} 37.5)`}>
      <path d="M2.5 18V15C2.5 12.6 4.5 12 9 11.4L14.5 6.6C15.8 5.5 17 5 19 5H27C29 5 30.2 5.6 31.6 7L35.8 11L42 12C44.8 12.5 45.8 13.6 45.8 16V18Z" fill={BLUE} />
      <path d="M15.6 11L19 7.9Q19.7 7.2 20.8 7.2H23.4V11ZM25.2 7.2H27.4Q28.8 7.2 29.8 8.1L32.6 11H25.2Z" fill="#fff" opacity=".85" />
      <circle cx="12" cy="18" r="4.4" fill={INK} />
      <circle cx="37" cy="18" r="4.4" fill={INK} />
    </g>
  );
}

const ART: Record<Art, ReactNode> = {
  done: (
    <>
      <circle cx="24" cy="18" r="8" fill="#fbdf9a" />
      <Car x={36} />
      <path d="M96 16V60" stroke={INK} strokeWidth="2" strokeLinecap="round" />
      <path d="M97 17H115V32H97Z" fill="#fff" stroke={INK} strokeWidth="1.2" />
      <path d="M97 17H103V22H97ZM109 17H115V22H109ZM103 22H109V27H103ZM97 27H103V32H97ZM109 27H115V32H109Z" fill={INK} />
      <circle cx="61" cy="22" r="10" fill="#00b894" />
      <path d="M56.4 22.2L59.8 25.6L65.8 19" stroke="#fff" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  road: (
    <>
      <path d="M8 60C20 40 34 40 46 48S74 54 84 42S106 34 112 40V60Z" fill={SOFT} />
      <path d="M42 60L56 32H62L76 60Z" fill={INK} />
      <path d="M59 35V38M59 43V47M59 52V58" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
      <path d="M92 28V60" stroke={LINE} strokeWidth="2.4" />
      <path d="M80 16H100L106 22L100 28H80Z" fill={BLUE} />
    </>
  ),
  garage: (
    <>
      <path d="M22 60V28L60 12L98 28V60Z" fill={SOFT} />
      <path d="M18 29L60 11L102 29" stroke={BLUE} strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M34 60V33H86V60" fill="#fff" stroke={LINE} strokeWidth="1.6" />
      <path d="M34 37H86M34 41H86" stroke={LINE} strokeWidth="1.4" />
      <path d="M46 56H74" stroke={LINE} strokeWidth="1.6" strokeDasharray="4 3" />
    </>
  ),
  search: (
    <>
      <g opacity=".35">
        <Car x={26} />
      </g>
      <circle cx="72" cy="32" r="15" fill="#fff" fillOpacity=".75" stroke={BLUE} strokeWidth="3.4" />
      <path d="M83 43L95 55" stroke={INK} strokeWidth="5" strokeLinecap="round" />
    </>
  ),
  people: (
    <>
      {[34, 86].map((x, i) => (
        <g key={x} fill={i ? '#84b9f3' : BLUE}>
          <circle cx={x} cy="34" r="7.5" />
          <path d={`M${x - 12} 60V55C${x - 12} 48 ${x - 7} 44 ${x} 44S${x + 12} 48 ${x + 12} 55V60Z`} />
        </g>
      ))}
      <path d="M48 8H76A4 4 0 0 1 80 12V22A4 4 0 0 1 76 26H58L48 33V26A4 4 0 0 1 44 22V12A4 4 0 0 1 48 8Z" fill="#fff" stroke={LINE} strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M53 17H53.1M62 17H62.1M71 17H71.1" stroke={LINE} strokeWidth="3.4" strokeLinecap="round" />
    </>
  ),
  papers: (
    <>
      <path d="M40 14H74V58H40Z" fill={SOFT} transform="rotate(-8 57 36)" />
      <path d="M42 10H68L80 22V60H42Z" fill="#fff" stroke={LINE} strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M68 10V22H80" fill={SOFT} stroke={LINE} strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M49 30H72M49 38H72M49 46H62" stroke={LINE} strokeWidth="2" strokeLinecap="round" />
      <circle cx="84" cy="49" r="9.5" fill={BLUE} />
      <path d="M80.5 45H87.5M80.5 48H87.5M82.5 45C87 45 87 51 81 51L86 54.5" stroke="#fff" strokeWidth="1.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  calendar: (
    <>
      <path d="M36 16H84A4 4 0 0 1 88 20V60H32V20A4 4 0 0 1 36 16Z" fill="#fff" stroke={LINE} strokeWidth="1.6" />
      <path d="M36 16H84A4 4 0 0 1 88 20V28H32V20A4 4 0 0 1 36 16Z" fill={BLUE} />
      <path d="M44 11V20M76 11V20" stroke={INK} strokeWidth="2.6" strokeLinecap="round" />
      {Array.from({ length: 8 }, (_, i) => (
        <rect key={i} x={39 + (i % 4) * 11.5} y={34 + Math.floor(i / 4) * 12} width="7.5" height="7.5" rx="2" fill={SOFT} />
      ))}
    </>
  ),
};

export function Illustration({ art, width = 120 }: { art: Art; width?: number }) {
  return (
    <svg width={width} height={(width * 66) / 120} viewBox="0 0 120 66" aria-hidden="true" focusable="false">
      {ART[art]}
      <path d="M6 60.5H114" stroke="#d0d5dd" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}
