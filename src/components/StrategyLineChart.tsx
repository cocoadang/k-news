import {useEffect, useRef, useState, type PointerEvent} from 'react';

const dot = (date: string) => date.replace(/-/g, '.');

export type Line = {key: string; label: string; color: string; dashed?: boolean; width?: number; points: {t: number; y: number}[]};
export function LineChart({lines, yFormat, height = 240, ariaLabel}: {lines: Line[]; yFormat: (v: number) => string; height?: number; ariaLabel: string}) {
  const [hover, setHover] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null), [W, setW] = useState(720);
  useEffect(() => { const el = box.current; if (!el) return; const ro = new ResizeObserver(e => setW(Math.max(300, Math.round(e[0].contentRect.width)))); ro.observe(el); return () => ro.disconnect(); }, []);
  const inspecting = hover !== null;
  useEffect(() => {
    if (!inspecting) return;
    const outside = (event: globalThis.PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setHover(null);
    };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setHover(null); };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [inspecting]);
  const narrow = W < 520, H = narrow ? Math.round(height * 0.85) : height, L = narrow ? 48 : 56, R = 8, T = 10, B = 24;
  const all = lines.flatMap(l => l.points);
  if (!all.length) return null;
  const t0 = Math.min(...all.map(p => p.t)), t1 = Math.max(...all.map(p => p.t));
  let y0 = Math.min(...all.map(p => p.y)), y1 = Math.max(...all.map(p => p.y));
  if (y0 === y1) { y0 -= 1; y1 += 1; }
  const pad = (y1 - y0) * 0.06; const nonNeg = y0 >= 0; y0 -= pad; y1 += pad; if (nonNeg && y0 < 0) y0 = 0;
  const x = (t: number) => L + (t1 === t0 ? 0 : ((t - t0) / (t1 - t0)) * (W - L - R));
  const y = (v: number) => T + (1 - (v - y0) / (y1 - y0)) * (H - T - B);
  const ticks = [0, 1, 2, 3, 4].map(i => y0 + ((y1 - y0) * i) / 4);
  const short = t1 - t0 < 150 * 86400000;
  const fmtT = (t: number) => { const d = new Date(t); return short ? `${d.getMonth() + 1}.${d.getDate()}` : `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}`; };
  const xt = (narrow ? [0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1]).map(f => t0 + (t1 - t0) * f);
  const visible = lines.filter(line => line.points.length);
  const base = visible[0].points;
  const hp = hover === null ? null : base[hover];
  const readings = hp ? visible.map(line => ({line, point: near(line, hp.t)})) : [];
  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect(), px = ((e.clientX - r.left) / r.width) * W;
    let best = 0, bd = Infinity; base.forEach((p, i) => { const d = Math.abs(x(p.t) - px); if (d < bd) { bd = d; best = i; } });
    setHover(best);
  };
  function near(line: Line, t: number) {
    return line.points.reduce((best, point) => Math.abs(point.t - t) < Math.abs(best.t - t) ? point : best);
  }
  return <div className="min-w-0" ref={box}>
    <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-400">{lines.map(l => <span key={l.key} className="inline-flex items-center">
      <span className="mr-1.5 inline-block w-4" style={{borderTop: `2px ${l.dashed ? 'dashed' : 'solid'} ${l.color}`, opacity: l.dashed && !l.width ? 0.6 : 1}}/>{l.label}</span>)}</div>
    <div className="relative isolate">
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="block h-auto w-full max-w-full touch-pan-y select-none"
        role="img" aria-label={ariaLabel} onPointerDown={onMove} onPointerMove={onMove}
        onPointerCancel={() => setHover(null)} onPointerLeave={e => { if (e.pointerType !== 'touch') setHover(null); }}>
        {ticks.map((v, i) => <g key={i}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="#1e293b"/><text x={L - 6} y={y(v) + 4} textAnchor="end" fontSize="11" fill="#94a3b8">{yFormat(v)}</text></g>)}
        {xt.map((t, i) => <text key={i} x={x(t)} y={H - 6} textAnchor={i === 0 ? 'start' : i === xt.length - 1 ? 'end' : 'middle'} fontSize="11" fill="#94a3b8">{fmtT(t)}</text>)}
        {lines.map(l => <polyline key={l.key} fill="none" stroke={l.color} strokeWidth={l.width ?? (l.dashed ? 1 : 2)} strokeDasharray={l.dashed ? (l.width ? '6 5' : '4 4') : undefined} strokeLinejoin="round"
          points={l.points.map(p => `${x(p.t).toFixed(1)},${y(p.y).toFixed(1)}`).join(' ')}/>)}
        {hp && <line x1={x(hp.t)} x2={x(hp.t)} y1={T} y2={H - B} stroke="#94a3b8" strokeDasharray="3 3"/>}
        {hp && readings.map(({line, point}) => <circle key={line.key} cx={x(point.t)} cy={y(point.y)} r={3.25}
          fill={line.color} stroke="#0f172a" strokeWidth={1.25}/>)}
      </svg>
      {/* Keep the readout outside layout flow, even when long labels wrap on a phone. */}
      <div aria-live="polite" aria-atomic="true" className={`pointer-events-none absolute top-1 w-max max-w-[70%] ${hp && x(hp.t) > W / 2 ? 'left-1' : 'right-1'}`}>
        {hp && <div className="rounded-lg border border-slate-600/80 bg-slate-950/95 px-2.5 py-2 text-[11px] leading-4 text-slate-200 shadow-lg tabular-nums sm:px-3 sm:text-xs">
          <div className="mb-1 font-semibold text-white">{dot(new Date(hp.t).toISOString().slice(0, 10))}</div>
          {readings.map(({line, point}) => <div key={line.key} className="flex items-baseline justify-between gap-3 sm:gap-5 sm:py-0.5">
            <span className="min-w-0 [overflow-wrap:anywhere]">
              <span className="mr-1.5 inline-block size-2 rounded-full" style={{backgroundColor: line.color}}/>{line.label}
            </span>
            <strong className="whitespace-nowrap font-semibold text-white">{yFormat(point.y)}</strong>
          </div>)}
        </div>}
      </div>
    </div>
  </div>;
}
