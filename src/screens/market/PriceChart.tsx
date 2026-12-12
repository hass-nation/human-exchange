/**
 * The market's price chart: daily candles (or a line) of the demand index,
 * an optional 7-day average, a "balanced" reference at 1.00, and a volume
 * pane of new wants and offers per day. A crosshair follows the pointer, or
 * the arrow keys when the chart has focus, and the legend above shows that
 * day's open / high / low / close.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Candle } from '../../lib/marketHistory'
import { fmtIndex, movingAverage } from '../../lib/marketHistory'
import type { Band } from '../../lib/marketStats'

export type ChartType = 'candles' | 'line'

const H = 360
const VOL_H = 64
const GAP = 14
const AXIS_W = 52
const X_AXIS_H = 22
const PAD_TOP = 12

const dayLabel = (t: number, long = false) =>
  new Date(t).toLocaleDateString(undefined, long ? { weekday: 'short', day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short' })

/** Round numbers for an axis between lo and hi, about `count` of them. */
function ticks(lo: number, hi: number, count: number): number[] {
  const span = hi - lo || 1
  const raw = span / count
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw
  const out: number[] = []
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(Number(v.toFixed(6)))
  return out
}

export default function PriceChart({
  data,
  type,
  showAverage,
  showVolume,
  label,
  band,
  compare,
  alerts = [],
  shadeFrom,
  shadeLabel,
}: {
  data: Candle[]
  type: ChartType
  showAverage: boolean
  showVolume: boolean
  label: string
  /** Indicator bands, one per day (null before enough days). */
  band?: (Band | null)[]
  /** Another skill's closes, already rebased to start where this one starts. */
  compare?: { symbol: string; values: number[] }
  /** Alert levels drawn as dashed lines. */
  alerts?: { level: number; fired: boolean }[]
  /** Shade the days from this index on (the forecast game's reveal). */
  shadeFrom?: number
  shadeLabel?: string
}) {
  const wrap = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(800)
  const [hover, setHover] = useState<number | null>(null)

  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(280, Math.floor(e.contentRect.width))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const ma = useMemo(() => movingAverage(data, 7), [data])
  const n = data.length
  const plotW = width - AXIS_W
  const volH = showVolume ? VOL_H : 0
  const priceH = H - X_AXIS_H - PAD_TOP - (showVolume ? VOL_H + GAP : 0)
  const step = plotW / Math.max(n, 1)
  const cx = (i: number) => step * i + step / 2
  const body = Math.max(1, Math.min(14, step * 0.62))

  // Price scale: always include 1.00 (balanced) so the reference line shows.
  const values = data.flatMap((c) => (type === 'candles' ? [c.high, c.low] : [c.close]))
  const maVals = showAverage ? (ma.filter((v) => v !== null) as number[]) : []
  const bandVals = band ? band.flatMap((b) => (b ? [b.upper, b.lower] : [])) : []
  const extra = [...maVals, ...bandVals, ...(compare?.values ?? []), ...alerts.map((a) => a.level)]
  let lo = Math.min(1, ...values, ...extra)
  let hi = Math.max(1, ...values, ...extra)
  const padV = (hi - lo || 1) * 0.08
  lo = Math.max(0, lo - padV)
  hi += padV
  const py = (v: number) => PAD_TOP + (1 - (v - lo) / (hi - lo)) * priceH
  const yTicks = ticks(lo, hi, 5)

  const volMax = Math.max(1, ...data.map((c) => c.volume))
  const volTop = PAD_TOP + priceH + GAP
  const vy = (v: number) => volTop + volH - (v / volMax) * volH

  const xEvery = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(plotW / 78))))
  const at = hover ?? n - 1
  const c = data[at]
  const prev = at > 0 ? data[at - 1].close : c?.open
  const last = data[n - 1]

  function move(e: React.PointerEvent<SVGSVGElement>) {
    const r = e.currentTarget.getBoundingClientRect()
    const x = ((e.clientX - r.left) / r.width) * width
    if (x > plotW) return setHover(null)
    setHover(Math.min(n - 1, Math.max(0, Math.floor(x / step))))
  }

  function key(e: React.KeyboardEvent) {
    if (e.key === 'ArrowLeft') setHover(Math.max(0, (hover ?? n - 1) - 1))
    else if (e.key === 'ArrowRight') setHover(Math.min(n - 1, (hover ?? n - 1) + 1))
    else if (e.key === 'Escape') setHover(null)
    else return
    e.preventDefault()
  }

  const linePath = (pts: (number | null)[]) =>
    pts
      .map((v, i) => (v === null ? null : `${cx(i).toFixed(1)},${py(v).toFixed(1)}`))
      .reduce<string>((d, p, i, arr) => (p === null ? d : d + (arr[i - 1] == null ? 'M' : 'L') + p), '')

  if (!c) return null
  const up = c.close >= c.open
  const dayChange = c.close - (prev ?? c.open)

  return (
    <div className="pchart" ref={wrap}>
      <div className="pchart-legend" aria-live="polite">
        <span className="pchart-legend-name">{label}</span>
        <span className="hint">{dayLabel(c.t, true)}</span>
        <span>
          O <b>{fmtIndex(c.open)}</b>
        </span>
        <span>
          H <b>{fmtIndex(c.high)}</b>
        </span>
        <span>
          L <b>{fmtIndex(c.low)}</b>
        </span>
        <span>
          C <b>{fmtIndex(c.close)}</b>
        </span>
        <span className={dayChange > 0 ? 'chg up' : dayChange < 0 ? 'chg down' : 'chg'}>
          {dayChange > 0 ? '▲' : dayChange < 0 ? '▼' : '■'} {dayChange >= 0 ? '+' : '−'}
          {Math.abs(dayChange).toFixed(2)}
        </span>
        <span>
          Vol <b>{c.volume}</b> <span className="hint">({c.newWants} new {c.newWants === 1 ? 'want' : 'wants'}, {c.newOffers}{' '}
            {c.newOffers === 1 ? 'offer' : 'offers'})</span>
        </span>
        {band?.[at] && (
          <span className="pchart-band-key">
            <i aria-hidden="true" /> Bands <b>{fmtIndex(band[at]!.lower)}</b>–<b>{fmtIndex(band[at]!.upper)}</b>
          </span>
        )}
        {compare && compare.values[at] !== undefined && (
          <span className="pchart-cmp-key">
            <i aria-hidden="true" /> {compare.symbol} <b>{fmtIndex(compare.values[at])}</b>{' '}
            <span className="hint">rebased</span>
          </span>
        )}
        {showAverage && ma[at] !== null && (
          <span className="pchart-ma-key">
            <i aria-hidden="true" /> 7-day avg <b>{fmtIndex(ma[at]!)}</b>
          </span>
        )}
      </div>

      <svg
        className="pchart-svg"
        width={width}
        height={H}
        viewBox={`0 0 ${width} ${H}`}
        role="img"
        tabIndex={0}
        aria-label={`${label} demand index, ${dayLabel(data[0].t, true)} to ${dayLabel(last.t, true)}: from ${fmtIndex(data[0].open)} to ${fmtIndex(last.close)}. Use the left and right arrow keys to read each day.`}
        onPointerMove={move}
        onPointerLeave={() => setHover(null)}
        onKeyDown={key}
        onBlur={() => setHover(null)}
      >
        {/* grid + price axis */}
        {yTicks.map((v) => (
          <g key={v}>
            <line className="pc-grid" x1={0} x2={plotW} y1={py(v)} y2={py(v)} />
            <text className="pc-axis" x={plotW + 8} y={py(v) + 4}>
              {fmtIndex(v)}
            </text>
          </g>
        ))}
        {data.map((d, i) =>
          i % xEvery === 0 ? (
            <g key={d.t}>
              <line className="pc-grid" x1={cx(i)} x2={cx(i)} y1={PAD_TOP} y2={H - X_AXIS_H} />
              {cx(i) > 26 && cx(i) < plotW - 26 && (
                <text className="pc-axis" x={cx(i)} y={H - 6} textAnchor="middle">
                  {dayLabel(d.t)}
                </text>
              )}
            </g>
          ) : null,
        )}

        {shadeFrom !== undefined && shadeFrom < n && (
          <g className="pc-shade">
            <rect x={step * shadeFrom} y={PAD_TOP} width={plotW - step * shadeFrom} height={H - X_AXIS_H - PAD_TOP} />
            {shadeLabel && (
              <text x={step * shadeFrom + 6} y={PAD_TOP + 14}>
                {shadeLabel}
              </text>
            )}
          </g>
        )}

        {/* balanced reference */}
        <line className="pc-ref" x1={0} x2={plotW} y1={py(1)} y2={py(1)} />
        <text className="pc-ref-label" x={6} y={py(1) - 5}>
          1.00 balanced
        </text>

        {/* bands */}
        {band && (
          <>
            <path
              className="pc-band-fill"
              d={
                linePath(band.map((b) => (b ? b.upper : null))) +
                band
                  .map((b, i) => (b ? `L${cx(i).toFixed(1)},${py(b.lower).toFixed(1)}` : ''))
                  .reverse()
                  .join('') +
                'Z'
              }
            />
            <path className="pc-band" d={linePath(band.map((b) => (b ? b.upper : null)))} />
            <path className="pc-band" d={linePath(band.map((b) => (b ? b.lower : null)))} />
          </>
        )}

        {/* alerts */}
        {alerts.map((a) => (
          <g key={a.level} className={a.fired ? 'pc-alert fired' : 'pc-alert'}>
            <line x1={0} x2={plotW} y1={py(a.level)} y2={py(a.level)} />
            <text x={plotW - 6} y={py(a.level) - 5} textAnchor="end">
              {a.fired ? '✓' : '🔔'} {fmtIndex(a.level)}
            </text>
          </g>
        ))}

        {/* price */}
        {type === 'candles' ? (
          data.map((d, i) => {
            const rising = d.close >= d.open
            const top = py(Math.max(d.open, d.close))
            const h = Math.max(1, Math.abs(py(d.open) - py(d.close)))
            return (
              <g key={d.t} className={rising ? 'pc-up' : 'pc-down'}>
                <line x1={cx(i)} x2={cx(i)} y1={py(d.high)} y2={py(d.low)} className="pc-wick" />
                <rect
                  x={cx(i) - body / 2}
                  y={top}
                  width={body}
                  height={h}
                  rx={Math.min(2, body / 4)}
                  className={rising ? 'pc-body hollow' : 'pc-body'}
                />
              </g>
            )
          })
        ) : (
          <>
            <path className="pc-area" d={`${linePath(data.map((d) => d.close))}L${cx(n - 1)},${PAD_TOP + priceH}L${cx(0)},${PAD_TOP + priceH}Z`} />
            <path className="pc-line" d={linePath(data.map((d) => d.close))} />
          </>
        )}
        {showAverage && <path className="pc-ma" d={linePath(ma)} />}
        {compare && <path className="pc-cmp" d={linePath(compare.values)} />}

        {/* volume */}
        {showVolume &&
          data.map((d, i) => {
            const w = Math.max(1, body)
            return (
              <g key={`v${d.t}`}>
                {d.newWants > 0 && (
                  <rect className="pc-vol-want" x={cx(i) - w / 2} y={vy(d.newWants)} width={w} height={volTop + volH - vy(d.newWants)} />
                )}
                {d.newOffers > 0 && (
                  <rect
                    className="pc-vol-offer"
                    x={cx(i) - w / 2}
                    y={vy(d.volume)}
                    width={w}
                    height={Math.max(0, vy(d.newWants) - vy(d.volume) - (d.newWants > 0 ? 1 : 0))}
                  />
                )}
              </g>
            )
          })}
        {showVolume && <text className="pc-axis" x={plotW + 8} y={volTop + 10}>{volMax}</text>}

        {/* last value tag on the axis */}
        <line className={`pc-last ${last.close >= last.open ? 'up' : 'down'}`} x1={0} x2={plotW} y1={py(last.close)} y2={py(last.close)} />
        <g className={`pc-tag ${last.close >= data[0].open ? 'up' : 'down'}`}>
          <rect x={plotW + 2} y={py(last.close) - 9} width={AXIS_W - 4} height={18} rx={3} />
          <text x={plotW + AXIS_W / 2} y={py(last.close) + 4} textAnchor="middle">
            {fmtIndex(last.close)}
          </text>
        </g>

        {/* crosshair */}
        {hover !== null && (
          <g className="pc-cross" pointerEvents="none">
            <line x1={cx(hover)} x2={cx(hover)} y1={PAD_TOP} y2={H - X_AXIS_H} />
            <line x1={0} x2={plotW} y1={py(c.close)} y2={py(c.close)} />
            <rect x={plotW + 2} y={py(c.close) - 9} width={AXIS_W - 4} height={18} rx={3} />
            <text x={plotW + AXIS_W / 2} y={py(c.close) + 4} textAnchor="middle">
              {fmtIndex(c.close)}
            </text>
            <rect x={Math.min(plotW - 92, Math.max(0, cx(hover) - 46))} y={H - X_AXIS_H + 2} width={92} height={18} rx={3} />
            <text x={Math.min(plotW - 46, Math.max(46, cx(hover)))} y={H - 7} textAnchor="middle">
              {dayLabel(c.t, true)}
            </text>
          </g>
        )}
      </svg>
      <span className="sr-only">{up ? 'Rising' : 'Falling'} day.</span>
    </div>
  )
}
