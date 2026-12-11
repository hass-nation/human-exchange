/**
 * The market terminal: a symbol header, chart toolbar, price chart and a
 * watchlist sidebar, plus the heatmap. Everything is derived from listings
 * (see src/lib/marketHistory.ts); nothing here writes.
 */
import { useMemo, useState } from 'react'
import type { Ticker } from '../../lib/market'
import { ratioText, SIGNAL_LABELS } from '../../lib/market'
import type { Candle, Change, RangeId } from '../../lib/marketHistory'
import { candles, change, demandIndex, fmtChange, fmtIndex, RANGES } from '../../lib/marketHistory'
import type { Listing } from '../../lib/types'
import PriceChart, { type ChartType } from './PriceChart'

/** The whole-market composite, listed first like an index. */
export const MARKET_INDEX = { key: '*', symbol: 'HXI', label: 'All skills' }

export interface Quote {
  key: string
  symbol: string
  label: string
  series: Candle[]
  change: Change
  ticker: Ticker | null
}

export function useQuotes(listings: Listing[], tickers: Ticker[], range: RangeId): Quote[] {
  return useMemo(() => {
    const now = Date.now()
    const market = candles(listings, null, range, now)
    return [
      { ...MARKET_INDEX, series: market, change: change(market), ticker: null },
      ...tickers
        .filter((t) => t.signal !== 'quiet')
        .map((t) => {
          const s = candles(listings, t.category, range, now)
          return { key: t.category, symbol: t.symbol, label: t.label, series: s, change: change(s), ticker: t }
        }),
    ]
  }, [listings, tickers, range])
}

const dir = (v: number) => (v > 0.0001 ? 'up' : v < -0.0001 ? 'down' : 'flat')
const arrow = (v: number) => (v > 0.0001 ? '▲' : v < -0.0001 ? '▼' : '■')

export function Terminal({
  quotes,
  active,
  onPick,
  range,
  onRange,
  watch,
  onToggleWatch,
}: {
  quotes: Quote[]
  active: string
  onPick: (key: string) => void
  range: RangeId
  onRange: (r: RangeId) => void
  watch: Set<string>
  onToggleWatch: (key: string) => void
}) {
  const [type, setType] = useState<ChartType>('candles')
  const [avg, setAvg] = useState(true)
  const [vol, setVol] = useState(true)
  const [table, setTable] = useState(false)
  const [query, setQuery] = useState('')
  const q = quotes.find((x) => x.key === active) ?? quotes[0]
  const lastDay = q.series.at(-1)!

  const matches = query.trim()
    ? quotes.filter((x) => `${x.symbol} ${x.label}`.toLowerCase().includes(query.trim().toLowerCase()))
    : []

  return (
    <section className="terminal" aria-label="Skills market chart">
      <div className="term-main">
        <div className="term-head">
          <form
            className="term-search"
            role="search"
            onSubmit={(e) => {
              e.preventDefault()
              if (matches[0]) {
                onPick(matches[0].key)
                setQuery('')
              }
            }}
          >
            <span aria-hidden="true">⌕</span>
            <input
              aria-label="Find a skill"
              placeholder="Find a skill"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {matches.length > 0 && (
              <ul className="term-suggest" role="listbox">
                {matches.slice(0, 6).map((m) => (
                  <li key={m.key}>
                    <button
                      type="button"
                      onClick={() => {
                        onPick(m.key)
                        setQuery('')
                      }}
                    >
                      <b>{m.symbol}</b> {m.label}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </form>
          <div className="term-symbol">
            <h2>
              <span className="term-sym">{q.symbol}</span> {q.label}
            </h2>
            <div className="term-quote">
              <strong>{fmtIndex(q.change.last)}</strong>
              <span className={`chg ${dir(q.change.abs)}`}>
                {arrow(q.change.abs)} {fmtChange(q.change)}
              </span>
              <span className="term-sub">
                demand index · {lastDay.wants} {lastDay.wants === 1 ? 'want' : 'wants'}, {lastDay.offers}{' '}
                {lastDay.offers === 1 ? 'offer' : 'offers'} open
                {q.ticker ? ` · ${SIGNAL_LABELS[q.ticker.signal]}` : ''}
              </span>
            </div>
          </div>
        </div>

        <div className="term-toolbar" role="toolbar" aria-label="Chart settings">
          <div className="term-group" role="group" aria-label="Time range">
            {RANGES.map((r) => (
              <button key={r.id} className={range === r.id ? 'on' : ''} aria-pressed={range === r.id} onClick={() => onRange(r.id)}>
                {r.label}
              </button>
            ))}
          </div>
          <div className="term-group" role="group" aria-label="Chart type">
            <button className={type === 'candles' ? 'on' : ''} aria-pressed={type === 'candles'} onClick={() => setType('candles')}>
              Candles
            </button>
            <button className={type === 'line' ? 'on' : ''} aria-pressed={type === 'line'} onClick={() => setType('line')}>
              Line
            </button>
          </div>
          <div className="term-group" role="group" aria-label="Indicators">
            <button className={avg ? 'on' : ''} aria-pressed={avg} onClick={() => setAvg(!avg)}>
              7-day avg
            </button>
            <button className={vol ? 'on' : ''} aria-pressed={vol} onClick={() => setVol(!vol)}>
              Volume
            </button>
          </div>
          <button className="term-link" aria-expanded={table} onClick={() => setTable(!table)}>
            {table ? 'Hide data' : 'Data table'}
          </button>
        </div>

        <PriceChart data={q.series} type={type} showAverage={avg} showVolume={vol} label={`${q.symbol} · ${q.label}`} />

        <div className="term-keys">
          <span>
            <i className="k-up" /> Rising day (hollow)
          </span>
          <span>
            <i className="k-down" /> Falling day (filled)
          </span>
          {vol && (
            <span>
              <i className="k-want" /> New wants <i className="k-offer" /> New offers
            </span>
          )}
          <span className="term-note">
            Demand index = (open wants + 1) ÷ (open offers + 1). Above 1.00, more students want it than can teach it.
            Built from when today's open listings were posted.
          </span>
        </div>

        {table && <DataTable series={q.series} />}
      </div>

      <aside className="term-watch" aria-label="Watchlist">
        <div className="tw-head">
          <h3>Watchlist</h3>
          <span>{RANGES.find((r) => r.id === range)!.label} chg</span>
        </div>
        <WatchRows
          rows={quotes.filter((x) => x.key === MARKET_INDEX.key || watch.has(x.key))}
          active={q.key}
          onPick={onPick}
          watch={watch}
          onToggleWatch={onToggleWatch}
          empty="Star a skill to pin it here."
        />
        <div className="tw-head tw-sub">
          <h3>All skills</h3>
        </div>
        <WatchRows
          rows={quotes.filter((x) => x.key !== MARKET_INDEX.key && !watch.has(x.key))}
          active={q.key}
          onPick={onPick}
          watch={watch}
          onToggleWatch={onToggleWatch}
        />
      </aside>
    </section>
  )
}

function WatchRows({
  rows,
  active,
  onPick,
  watch,
  onToggleWatch,
  empty,
}: {
  rows: Quote[]
  active: string
  onPick: (key: string) => void
  watch: Set<string>
  onToggleWatch: (key: string) => void
  empty?: string
}) {
  if (!rows.length) return empty ? <p className="tw-empty">{empty}</p> : null
  return (
    <ul className="tw-list">
      {rows.map((r) => (
        <li key={r.key} className={r.key === active ? 'on' : undefined}>
          {r.key !== MARKET_INDEX.key ? (
            <button
              className={watch.has(r.key) ? 'tw-star on' : 'tw-star'}
              aria-pressed={watch.has(r.key)}
              aria-label={`${watch.has(r.key) ? 'Unpin' : 'Pin'} ${r.label}`}
              onClick={() => onToggleWatch(r.key)}
            >
              {watch.has(r.key) ? '★' : '☆'}
            </button>
          ) : (
            <span className="tw-star" aria-hidden="true" />
          )}
          <button className="tw-row" onClick={() => onPick(r.key)} aria-current={r.key === active || undefined}>
            <span className="tw-sym">
              <b>{r.symbol}</b>
              <small>{r.label}</small>
            </span>
            <MiniLine series={r.series} />
            <span className="tw-last">{fmtIndex(r.change.last)}</span>
            <span className={`tw-chg ${dir(r.change.abs)}`}>
              {arrow(r.change.abs)} {r.change.pct === null ? '—' : `${Math.abs(r.change.pct).toFixed(1)}%`}
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}

function MiniLine({ series }: { series: Candle[] }) {
  const W = 46
  const H = 18
  const vals = series.map((c) => c.close)
  const lo = Math.min(...vals)
  const hi = Math.max(...vals)
  const y = (v: number) => H - 2 - ((v - lo) / (hi - lo || 1)) * (H - 4)
  const d = vals.map((v, i) => `${i ? 'L' : 'M'}${((i / Math.max(1, vals.length - 1)) * W).toFixed(1)},${y(v).toFixed(1)}`).join('')
  const rising = vals.at(-1)! >= series[0].open
  return (
    <svg className={`tw-mini ${rising ? 'up' : 'down'}`} width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      <path d={d} />
    </svg>
  )
}

function DataTable({ series }: { series: Candle[] }) {
  return (
    <div className="term-table">
      <table>
        <caption className="sr-only">Daily demand index and new listings</caption>
        <thead>
          <tr>
            <th scope="col">Day</th>
            <th scope="col">Open</th>
            <th scope="col">High</th>
            <th scope="col">Low</th>
            <th scope="col">Close</th>
            <th scope="col">New wants</th>
            <th scope="col">New offers</th>
            <th scope="col">Open wants</th>
            <th scope="col">Open offers</th>
          </tr>
        </thead>
        <tbody>
          {[...series].reverse().map((c) => (
            <tr key={c.t}>
              <th scope="row">{new Date(c.t).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}</th>
              <td>{fmtIndex(c.open)}</td>
              <td>{fmtIndex(c.high)}</td>
              <td>{fmtIndex(c.low)}</td>
              <td>{fmtIndex(c.close)}</td>
              <td>{c.newWants}</td>
              <td>{c.newOffers}</td>
              <td>{c.wants}</td>
              <td>{c.offers}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/**
 * Heatmap: one tile per active skill, sized by open listings, coloured by
 * demand index (warm = teachers needed, cool = learners needed, grey =
 * balanced). Every tile prints its symbol, index and change, so colour is
 * never the only cue.
 */
export function Heatmap({ quotes, active, onPick }: { quotes: Quote[]; active: string; onPick: (key: string) => void }) {
  const tiles = quotes.filter((q) => q.ticker).sort((a, b) => depth(b) - depth(a))
  return (
    <div>
      <div className="heat-legend" aria-hidden="true">
        <span>Learners needed</span>
        <i className="heat-scale" />
        <span>Teachers needed</span>
        <span className="hint">Tile size = open listings</span>
      </div>
      <div className="heatmap">
        {tiles.map((q) => {
          const t = q.ticker!
          const idx = demandIndex(t.wants, t.offers)
          return (
            <button
              key={q.key}
              className={q.key === active ? 'heat-tile on' : 'heat-tile'}
              style={{ flexGrow: depth(q), flexBasis: `${Math.max(110, depth(q) * 26)}px`, background: heatColor(idx) }}
              onClick={() => onPick(q.key)}
              aria-label={`${q.label}: demand index ${fmtIndex(idx)}, ${t.wants} ${t.wants === 1 ? 'want' : 'wants'}, ${t.offers} ${t.offers === 1 ? 'offer' : 'offers'}, ${fmtChange(q.change)} over the range`}
            >
              <b>{q.symbol}</b>
              <span>{q.label}</span>
              <span className="heat-num">
                {fmtIndex(idx)} · {ratioText(t)}
              </span>
              <span className="heat-chg">
                {arrow(q.change.abs)} {q.change.pct === null ? '—' : `${Math.abs(q.change.pct).toFixed(1)}%`}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

const depth = (q: Quote) => (q.ticker ? q.ticker.wants + q.ticker.offers : 0)

/** Diverging blue ↔ grey ↔ red on log2 of the index, clamped at 4× either way. */
function heatColor(idx: number) {
  const x = Math.max(-1, Math.min(1, Math.log2(idx) / 2))
  const mid = [56, 58, 64]
  const warm = [190, 64, 58]
  const cool = [36, 92, 170]
  const to = x >= 0 ? warm : cool
  const k = Math.abs(x)
  const c = mid.map((m, i) => Math.round(m + (to[i] - m) * k))
  return `rgb(${c.join(',')})`
}
