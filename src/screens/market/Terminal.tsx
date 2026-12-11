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
import type { Alert } from '../../lib/marketStats'
import { bands, keyStats, rebase, volumeOf } from '../../lib/marketStats'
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
  alerts,
  onAddAlert,
  onRemoveAlert,
  fired,
  onDismissFired,
}: {
  quotes: Quote[]
  active: string
  onPick: (key: string) => void
  range: RangeId
  onRange: (r: RangeId) => void
  watch: Set<string>
  onToggleWatch: (key: string) => void
  alerts: Alert[]
  onAddAlert: (q: Quote, level: number) => void
  onRemoveAlert: (id: string) => void
  /** Alerts that fired since the page was opened, shown as a banner. */
  fired: Alert[]
  onDismissFired: () => void
}) {
  const [type, setType] = useState<ChartType>('candles')
  const [avg, setAvg] = useState(true)
  const [vol, setVol] = useState(true)
  const [showBands, setShowBands] = useState(false)
  const [compareKey, setCompareKey] = useState('')
  const [table, setTable] = useState(false)
  const [query, setQuery] = useState('')
  const [alertOpen, setAlertOpen] = useState(false)
  const [alertLevel, setAlertLevel] = useState('')
  const q = quotes.find((x) => x.key === active) ?? quotes[0]
  const lastDay = q.series.at(-1)!
  const cmp = compareKey && compareKey !== q.key ? quotes.find((x) => x.key === compareKey) : undefined
  const band = useMemo(() => (showBands ? bands(q.series, 7, 2) : undefined), [showBands, q.series])
  const stats = useMemo(() => keyStats(q.series), [q.series])
  const myAlerts = alerts.filter((a) => a.key === q.key)
  const rangeLabel = RANGES.find((r) => r.id === range)!.label

  function submitAlert(e: React.FormEvent) {
    e.preventDefault()
    const v = Number(alertLevel)
    if (!Number.isFinite(v) || v <= 0) return
    onAddAlert(q, Math.round(v * 100) / 100)
    setAlertOpen(false)
    setAlertLevel('')
  }

  const matches = query.trim()
    ? quotes.filter((x) => `${x.symbol} ${x.label}`.toLowerCase().includes(query.trim().toLowerCase()))
    : []

  return (
    <section className="terminal" aria-label="Skills market chart">
      <div className="term-main">
        {fired.length > 0 && (
          <div className="term-fired" role="status">
            <span aria-hidden="true">🔔</span>
            <span>
              {fired
                .map((a) => `${a.symbol} reached ${fmtIndex(a.firedValue ?? a.level)} (${a.dir} ${fmtIndex(a.level)})`)
                .join(' · ')}
            </span>
            <button className="term-link" onClick={onDismissFired}>
              Dismiss
            </button>
          </div>
        )}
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
            <button
              className={showBands ? 'on' : ''}
              aria-pressed={showBands}
              onClick={() => setShowBands(!showBands)}
              title="7-day average ± 2 standard deviations"
            >
              Bands
            </button>
          </div>
          <label className="term-compare">
            <span>Compare</span>
            <select value={cmp ? cmp.key : ''} onChange={(e) => setCompareKey(e.target.value)}>
              <option value="">None</option>
              {quotes
                .filter((x) => x.key !== q.key)
                .map((x) => (
                  <option key={x.key} value={x.key}>
                    {x.symbol} · {x.label}
                  </option>
                ))}
            </select>
          </label>
          <button
            className={alertOpen ? 'term-alert-btn on' : 'term-alert-btn'}
            aria-expanded={alertOpen}
            onClick={() => {
              setAlertOpen(!alertOpen)
              if (!alertLevel) setAlertLevel(fmtIndex(Math.max(0.05, Math.round((q.change.last + 0.25) * 4) / 4)))
            }}
          >
            🔔 Alert
          </button>
          <button className="term-link" aria-expanded={table} onClick={() => setTable(!table)}>
            {table ? 'Hide data' : 'Data table'}
          </button>
        </div>

        {alertOpen && (
          <form className="term-alert-form" onSubmit={submitAlert}>
            <label>
              Tell me when <b>{q.symbol}</b> reaches
              <input
                type="number"
                inputMode="decimal"
                min="0.05"
                step="0.05"
                value={alertLevel}
                onChange={(e) => setAlertLevel(e.target.value)}
                aria-describedby="alert-help"
              />
            </label>
            <button className="button button-dark" type="submit">
              Create alert
            </button>
            <span id="alert-help" className="hint">
              Now {fmtIndex(q.change.last)}. Checked whenever the market refreshes in this browser; nothing is sent anywhere.
            </span>
          </form>
        )}

        <PriceChart
          data={q.series}
          type={type}
          showAverage={avg}
          showVolume={vol}
          label={`${q.symbol} · ${q.label}`}
          band={band}
          compare={cmp ? { symbol: cmp.symbol, values: rebase(q.series, cmp.series) } : undefined}
          alerts={myAlerts.map((a) => ({ level: a.level, fired: Boolean(a.firedAt) }))}
        />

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
          {showBands && (
            <span>
              <i className="k-band" /> Bands: 7-day average ± 2 standard deviations
            </span>
          )}
          {cmp && (
            <span>
              <i className="k-cmp" /> {cmp.symbol}, rescaled to start at {q.symbol}'s level ({fmtChange(cmp.change)} over {rangeLabel})
            </span>
          )}
          <span className="term-note">
            Demand index = (open wants + 1) ÷ (open offers + 1). Above 1.00, more students want it than can teach it.
            Built from when today's open listings were posted.
          </span>
        </div>

        <dl className="term-stats" aria-label={`${q.symbol} key stats, ${rangeLabel}`}>
          <div>
            <dt>{rangeLabel} range</dt>
            <dd>
              {fmtIndex(stats.low)} – {fmtIndex(stats.high)}
            </dd>
          </div>
          <div>
            <dt>Days teachers needed</dt>
            <dd>
              {stats.daysTeachersNeeded} of {stats.days}
            </dd>
          </div>
          <div>
            <dt>New listings</dt>
            <dd>
              {stats.newWants} {stats.newWants === 1 ? 'want' : 'wants'} · {stats.newOffers}{' '}
              {stats.newOffers === 1 ? 'offer' : 'offers'}
            </dd>
          </div>
          <div>
            <dt>Avg per day</dt>
            <dd>{stats.avgVolume.toFixed(1)}</dd>
          </div>
          <div>
            <dt>Busiest day</dt>
            <dd>
              {stats.busiestDay
                ? `${new Date(stats.busiestDay.t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} · ${stats.busiestDay.volume}`
                : '—'}
            </dd>
          </div>
          <div>
            <dt>Streak</dt>
            <dd className={`chg ${stats.streak.dir}`}>
              {stats.streak.dir === 'flat'
                ? `Flat ${stats.streak.days} ${stats.streak.days === 1 ? 'day' : 'days'}`
                : `${arrow(stats.streak.dir === 'up' ? 1 : -1)} ${stats.streak.days} ${stats.streak.days === 1 ? 'day' : 'days'} ${stats.streak.dir}`}
            </dd>
          </div>
        </dl>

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
        <div className="tw-head tw-sub">
          <h3>Alerts</h3>
          <span>{alerts.filter((a) => !a.firedAt).length} active</span>
        </div>
        {alerts.length === 0 ? (
          <p className="tw-empty">Use 🔔 Alert to hear when a skill's demand index reaches a level.</p>
        ) : (
          <ul className="tw-alerts">
            {[...alerts].reverse().map((a) => (
              <li key={a.id} className={a.firedAt ? 'fired' : undefined}>
                <button className="tw-alert-main" onClick={() => onPick(a.key)}>
                  <b>{a.symbol}</b> {a.dir === 'above' ? '≥' : '≤'} {fmtIndex(a.level)}
                  <small>{a.firedAt ? `Triggered at ${fmtIndex(a.firedValue ?? a.level)}` : 'Waiting'}</small>
                </button>
                <button className="tw-alert-x" aria-label={`Remove ${a.symbol} alert at ${fmtIndex(a.level)}`} onClick={() => onRemoveAlert(a.id)}>
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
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

/**
 * Top movers: biggest risers and fallers in the demand index over the range,
 * the busiest skills by new listings, and how many skills rose or fell.
 */
export function MoversPanel({
  quotes,
  rangeLabel,
  onPick,
  gainers,
  losers,
  active,
  breadth,
}: {
  quotes: Quote[]
  rangeLabel: string
  onPick: (key: string) => void
  gainers: Quote[]
  losers: Quote[]
  active: Quote[]
  breadth: { advancing: number; declining: number; unchanged: number }
}) {
  const total = Math.max(1, breadth.advancing + breadth.declining + breadth.unchanged)
  const list = (title: string, rows: Quote[], value: (q: Quote) => string, empty: string, colour = true) => (
    <div className="mv-col">
      <h3>{title}</h3>
      {rows.length === 0 ? (
        <p className="hint">{empty}</p>
      ) : (
        <ol>
          {rows.map((r) => (
            <li key={r.key}>
              <button onClick={() => onPick(r.key)}>
                <span className="mv-sym">
                  <b>{r.symbol}</b> <small>{r.label}</small>
                </span>
                <span className="mv-last">{fmtIndex(r.change.last)}</span>
                <span className={`mv-val ${colour ? dir(r.change.abs) : 'flat'}`}>{value(r)}</span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
  const pct = (q: Quote) => `${arrow(q.change.abs)} ${q.change.pct === null ? '—' : `${Math.abs(q.change.pct).toFixed(1)}%`}`
  return (
    <div className="movers">
      <div className="breadth" aria-label={`Over ${rangeLabel}: ${breadth.advancing} skills rose, ${breadth.declining} fell, ${breadth.unchanged} unchanged`}>
        <div className="breadth-bar" aria-hidden="true">
          <i className="b-up" style={{ width: `${(breadth.advancing / total) * 100}%` }} />
          <i className="b-flat" style={{ width: `${(breadth.unchanged / total) * 100}%` }} />
          <i className="b-down" style={{ width: `${(breadth.declining / total) * 100}%` }} />
        </div>
        <p>
          <span className="chg up">▲ {breadth.advancing} rising</span>
          <span className="chg flat">■ {breadth.unchanged} unchanged</span>
          <span className="chg down">▼ {breadth.declining} falling</span>
          <span className="hint">demand index, {rangeLabel}</span>
        </p>
      </div>
      <div className="mv-grid">
        {list('Rising demand', gainers, pct, 'No skill rose over this range.')}
        {list('Falling demand', losers, pct, 'No skill fell over this range.')}
        {list(
          'Most active',
          active,
          (q) => `${volumeOf(q.series)} new`,
          'No new listings over this range.',
          false,
        )}
      </div>
      <p className="hint mv-note">
        {quotes.length - 1} skills tracked. Rising demand means wants grew faster than offers: a good place to offer teaching.
      </p>
    </div>
  )
}
