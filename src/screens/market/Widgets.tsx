/** Small market widgets shared by the Market screen's panels. */
import { useEffect, useState } from 'react'
import type { Signal } from '../../lib/market'
import { SIGNAL_LABELS } from '../../lib/market'

export function QuoteChange({ q }: { q: { change: { abs: number; pct: number | null } } | undefined }) {
  if (!q) return <>—</>
  const { abs, pct } = q.change
  const d = abs > 0.0001 ? 'up' : abs < -0.0001 ? 'down' : 'flat'
  return (
    <span className={`qchg ${d}`}>
      {d === 'up' ? '▲' : d === 'down' ? '▼' : '■'} {pct === null ? '—' : `${Math.abs(pct).toFixed(1)}%`}
    </span>
  )
}

export function Kpi({ label, value, hint }: { label: string; value: number | string; hint?: string }) {
  return (
    <div className="kpi">
      <span className="kpi-label">{label}</span>
      <strong className="kpi-value">{value}</strong>
      {hint && <span className="kpi-hint">{hint}</span>}
    </div>
  )
}

export const SIGNAL_ICON: Record<Signal, string> = {
  teachers_needed: '▲',
  balanced: '●',
  learners_needed: '▼',
  quiet: '–',
}

export function SignalBadge({ signal }: { signal: Signal }) {
  return (
    <span className={`signal signal-${signal}`}>
      <span aria-hidden="true">{SIGNAL_ICON[signal]}</span>
      <span className="signal-text">{SIGNAL_LABELS[signal]}</span>
    </span>
  )
}

export function Delta({ now, before }: { now: number; before: number }) {
  const d = now - before
  if (d === 0) return null
  return (
    <span className={d > 0 ? 'delta up' : 'delta down'}>
      {d > 0 ? ' ▲' : ' ▼'}
      {Math.abs(d)}
      <span className="sr-only"> vs last week</span>
    </span>
  )
}

/** Thin two-part bar: wants then offers, length relative to the deepest skill. */
export function DepthBar({ wants, offers, max }: { wants: number; offers: number; max: number }) {
  const total = wants + offers
  if (!total) return <span className="depth depth-empty" aria-hidden="true" />
  return (
    <span
      className="depth"
      style={{ width: `${(total / max) * 100}%` }}
      role="img"
      aria-label={`${wants} wants, ${offers} offers`}
      title={`${wants} wants · ${offers} offers`}
    >
      {wants > 0 && <span className="depth-want" style={{ flexGrow: wants }} />}
      {offers > 0 && <span className="depth-offer" style={{ flexGrow: offers }} />}
    </span>
  )
}

/** Single-series sparkline of new listings per day, with a hover/focus readout. */
export function Sparkline({ values, label, now }: { values: number[]; label: string; now: number }) {
  const W = 84
  const H = 30
  const pad = 3
  const max = Math.max(1, ...values)
  const x = (i: number) => pad + (i * (W - pad * 2)) / (values.length - 1)
  const y = (v: number) => H - pad - (v / max) * (H - pad * 2)
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('')
  const [hover, setHover] = useState<number | null>(null)
  const last = values.length - 1
  const at = hover ?? last
  const day = new Date(now - (last - at) * 86_400_000)
  const dayText = at === last ? 'Today' : day.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })

  function move(e: React.PointerEvent<SVGSVGElement>) {
    const r = e.currentTarget.getBoundingClientRect()
    const i = Math.round(((e.clientX - r.left) / r.width) * last)
    setHover(Math.min(last, Math.max(0, i)))
  }

  return (
    <span className="spark">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width={W}
        height={H}
        role="img"
        aria-label={`${label}: ${values.reduce((a, b) => a + b, 0)} new listings in ${values.length} days`}
        onPointerMove={move}
        onPointerLeave={() => setHover(null)}
      >
        <line x1={pad} x2={W - pad} y1={H - pad} y2={H - pad} className="spark-base" />
        {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={pad} y2={H - pad} className="spark-hair" />}
        <path d={d} className="spark-line" />
        <circle cx={x(at)} cy={y(values[at])} r={3.5} className="spark-dot" />
      </svg>
      {hover !== null && (
        <span className="spark-tip" role="status">
          {dayText}: {values[hover]} new
        </span>
      )}
    </span>
  )
}

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/** Re-render on an interval so "5m ago" stays true. */
export function useNow(ms: number) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(t)
  }, [ms])
  return now
}
