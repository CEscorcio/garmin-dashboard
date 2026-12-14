import { Component, type CSSProperties, type ErrorInfo, type ReactNode } from 'react';
import { useDataState } from '../data/store';
import { RANGES, useRange, type Range } from '../lib/range';

/** Shows a value, a grey placeholder while the data loads, or an em dash when it is missing. */
export function V({ children }: { children: ReactNode }) {
  const s = useDataState();
  if (s.status === 'loading') return <span className="dash-skeleton">—</span>;
  return <>{children ?? '—'}</>;
}

export function Fail({ text = 'Failed to load' }: { text?: string }) {
  return <div className="gp-fail"><i />{text}</div>;
}
export function Empty({ text }: { text: string }) {
  return <div className="gp-fail gp-empty">{text}</div>;
}

/** Keeps one broken card from taking the whole page down. */
export class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e: Error, info: ErrorInfo) { console.error(e, info.componentStack); }
  render() { return this.state.failed ? <Fail /> : this.props.children; }
}

/** A chart area: placeholder while loading, an error note if the files failed, otherwise the chart. */
export function ChartBox({ id, className = 'gp-chart', style, children }: { id?: string; className?: string; style?: CSSProperties; children: () => ReactNode }) {
  const s = useDataState();
  return (
    <div id={id} className={className + (s.status === 'loading' ? ' dash-skeleton' : '')} style={style}>
      {s.status === 'error' ? <Fail /> : s.status === 'ok' ? <Boundary>{children()}</Boundary> : null}
    </div>
  );
}

export type RangeKind = 'daily' | 'weekly' | 'monthly';
const MIN_NOTE: Record<RangeKind, string> = {
  daily: 'Showing at least the last 7 days.', weekly: 'Showing at least the last 4 weeks.', monthly: 'Showing at least the last 2 months.',
};

export function RangeButtons({ id }: { id: string }) {
  const [range, setRange] = useRange(id);
  return (
    <div className="gp-range" role="group" aria-label="Time range">
      {RANGES.map((r) => (
        <button key={r} type="button" className="gp-range-btn" aria-pressed={r === range} onClick={() => setRange(r)}>{r}</button>
      ))}
    </div>
  );
}

function RangeNote({ id, kind }: { id: string; kind: RangeKind }) {
  const [r] = useRange(id);
  const short = (x: Range) => (kind === 'monthly' ? x !== '6M' && x !== '1Y' : kind === 'weekly' ? x === '1D' || x === '1W' : x === '1D');
  return short(r) ? <p className="gp-note gp-range-note">{MIN_NOTE[kind]}</p> : null;
}

interface CardProps {
  id?: string;
  title: ReactNode;
  /** Chart id whose time range the card's buttons set. */
  range?: string;
  /** Show "Showing at least…" when the range is shorter than the chart can show. */
  rangeKind?: RangeKind;
  note?: ReactNode;
  legend?: ReactNode;
  head?: ReactNode;
  className?: string;
  children: ReactNode;
}
export function Card({ id, title, range, rangeKind, note, legend, head, className = '', children }: CardProps) {
  return (
    <article className={('gp-card ' + className).trim()} id={id}>
      <div className="gp-card-head"><h2>{title}</h2>{head}{range && <RangeButtons id={range} />}</div>
      {range && rangeKind && <RangeNote id={range} kind={rangeKind} />}
      {note && <p className="gp-note">{note}</p>}
      {legend && <div className="gp-legend">{legend}</div>}
      {children}
    </article>
  );
}

type SwatchKind = 'line' | 'bar' | 'dashed';
export function Key({ color, kind = 'line', style, children }: { color: string; kind?: SwatchKind; style?: CSSProperties; children: ReactNode }) {
  const sw: CSSProperties = kind === 'dashed' ? { borderTopColor: color } : { background: color };
  return (
    <span className="gp-key">
      <span className={'gp-sw' + (kind === 'bar' ? ' bar' : kind === 'dashed' ? ' dashed' : '')} style={{ ...sw, ...style }} />
      {children}
    </span>
  );
}

export function Tile({ label, big, unit, sub, after, className = 'gp-tile plain', children }: { label: ReactNode; big?: ReactNode; unit?: string; sub?: ReactNode; after?: ReactNode; className?: string; children?: ReactNode }) {
  return (
    <div className={className}>
      <span className="gp-label">{label}</span>
      {children}
      {big !== undefined && <span className="gp-big"><V>{big}</V>{unit && <> <span className="gp-sub">{unit}</span></>}</span>}
      {sub && <span className="gp-sub">{sub}</span>}
      {after}
    </div>
  );
}

const ICONS: Record<string, ReactNode> = {
  run: <><circle cx="14" cy="4" r="2" fill="currentColor" stroke="none" /><path d="M6 21l3.5-5.5 3 2.5 1 3.5M9.5 15.5l1.5-6 3.5 2.5 3.5 1M11 9.5L8 10.5 6.5 13" /></>,
  bike: <><circle cx="5.5" cy="17" r="3.5" /><circle cx="18.5" cy="17" r="3.5" /><path d="M5.5 17L9 10h6.5l3 7M9 10l3.5 7H5.5M14 6h2.5l-1 4" /></>,
  moon: <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" fill="currentColor" stroke="none" />,
  heart: <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" fill="currentColor" stroke="none" />,
  bolt: <path d="M13 2L4 14h7l-1 8 9-12h-7z" fill="currentColor" stroke="none" />,
  sun: <path d="M3 18h18M6 18a6 6 0 0 1 12 0M12 4v3M4.9 8.9l2.1 2.1M19.1 8.9 17 11" />,
};
export function Icon({ kind, color, className = 'gp-ico' }: { kind: keyof typeof ICONS | string; color?: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" style={color ? { color } : undefined}>
      {ICONS[kind]}
    </svg>
  );
}
