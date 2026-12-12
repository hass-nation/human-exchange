import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Avatar, ErrorBox, KindBadge, Skeleton, Tags, useLoad, useTitle } from '../components/ui'
import { getCommunityStats, listBoard } from '../lib/data'
import type { CommunityStats } from '../lib/game'
import { communityGoals } from '../lib/game'
import { useLive } from '../lib/live'
import type { Signal, SortKey, Ticker } from '../lib/market'
import {
  ago,
  buildTickers,
  HISTORY_DAYS,
  loadWatchlist,
  opportunities,
  orderBook,
  positions,
  ratioText,
  saveWatchlist,
  SIGNAL_LABELS,
  sortTickers,
  SORT_LABELS,
  summarize,
  tape,
} from '../lib/market'
import { sampleMarket } from '../lib/sampleMarket'
import type { RangeId } from '../lib/marketHistory'
import { candles, fmtIndex, RANGES } from '../lib/marketHistory'
import type { Alert } from '../lib/marketStats'
import { checkAlerts, loadAlerts, makeAlert, movers, saveAlerts } from '../lib/marketStats'
import { CommunityGoals, ForecastGame } from './market/Game'
import { Heatmap, MARKET_INDEX, MoversPanel, Terminal, useQuotes } from './market/Terminal'
import { useMe } from '../lib/session'
import type { Listing, Profile } from '../lib/types'
import { categoryKey, DELIVERY_LABELS, slotsText } from '../lib/types'

type Category = string

/** How often the signed-in market re-reads the board. */
const POLL_MS = 30_000

/** Signed-in market: live listings from the backend, refreshed every 30s. */
export default function MarketScreen() {
  useTitle('Market')
  const { userId } = useMe()
  const { version } = useLive()
  const { data, error, loading, reload } = useLoad(listBoard, [])
  const community = useLoad(() => getCommunityStats().catch(() => null), [version])
  const [updatedAt, setUpdatedAt] = useState(() => Date.now())

  useEffect(() => {
    if (data) setUpdatedAt(Date.now())
  }, [data])

  // Re-read on a timer and whenever an exchange changes.
  useEffect(() => {
    const t = setInterval(() => void reload(), POLL_MS)
    return () => clearInterval(t)
  }, [reload])
  useEffect(() => {
    if (version) void reload()
  }, [version, reload])

  if (loading) return <MarketSkeleton />
  if (error) return <ErrorBox message={`Couldn't load the market: ${error}`} onRetry={reload} />
  return (
    <MarketView
      listings={data!.listings}
      profiles={data!.profiles}
      me={userId}
      updatedAt={updatedAt}
      onRefresh={() => void reload()}
      community={community.data ?? null}
    />
  )
}

/** Signed-out market: fictional students, clearly labelled. */
export function SampleMarketScreen({ note }: { note?: string }) {
  useTitle('Market')
  const [{ listings, profiles }] = useState(() => sampleMarket())
  return <MarketView listings={listings} profiles={profiles} me={null} sample note={note} />
}

function MarketSkeleton() {
  return (
    <div aria-busy="true">
      <div className="market-head">
        <div>
          <p className="eyebrow">Skills market</p>
          <h1 className="market-title">Loading the market…</h1>
        </div>
      </div>
      <Skeleton count={3} variant="row" />
    </div>
  )
}

type View = 'all' | 'watch' | Signal

function MarketView({
  listings,
  profiles,
  me,
  sample,
  note,
  updatedAt,
  onRefresh,
  community = null,
}: {
  listings: Listing[]
  profiles: Map<string, Profile>
  me: string | null
  sample?: boolean
  note?: string
  updatedAt?: number
  onRefresh?: () => void
  community?: CommunityStats | null
}) {
  const now = useNow(15_000)
  const tickers = useMemo(() => buildTickers(listings), [listings])
  const summary = useMemo(() => summarize(tickers, listings), [tickers, listings])
  const [sort, setSort] = useState<SortKey>('demand')
  const [view, setView] = useState<View>('all')
  const [watch, setWatch] = useState(() => loadWatchlist(me))
  const [selected, setSelected] = useState<string | null>(null)
  const [range, setRange] = useState<RangeId>('30d')
  const [params] = useSearchParams()
  const [tab, setTab] = useState<'screener' | 'movers' | 'forecast' | 'heatmap' | 'book' | 'tape'>(() =>
    params.get('tab') === 'forecast' ? 'forecast' : 'screener',
  )
  const tabsRef = useRef<HTMLElement>(null)
  useEffect(() => {
    if (params.get('tab') === 'forecast') tabsRef.current?.scrollIntoView({ block: 'start' })
  }, [params])
  const forecastPool = useMemo(() => {
    const now = Date.now()
    return tickers
      .filter((t) => t.signal !== 'quiet')
      .map((t) => ({ key: t.category, symbol: t.symbol, label: t.label, series: candles(listings, t.category, 'all', now) }))
  }, [tickers, listings])
  const goals = useMemo(
    () => communityGoals(tickers, summary.newThisWeek, tickers.reduce((n, t) => n + t.lastWeek, 0), community),
    [tickers, summary.newThisWeek, community],
  )
  const [alerts, setAlerts] = useState<Alert[]>(() => loadAlerts(me))
  const [fired, setFired] = useState<Alert[]>([])
  const detailRef = useRef<HTMLElement>(null)
  const termRef = useRef<HTMLDivElement>(null)
  const quotes = useQuotes(listings, tickers, range)
  const quoteBy = new Map(quotes.map((q) => [q.key, q]))
  const move = useMemo(() => movers(quotes.filter((q) => q.key !== MARKET_INDEX.key)), [quotes])
  const rangeLabel = RANGES.find((r) => r.id === range)!.label

  // Check alerts against today's index whenever the listings change.
  const alertsRef = useRef(alerts)
  useEffect(() => {
    alertsRef.current = alerts
  }, [alerts])
  useEffect(() => {
    const r = checkAlerts(alertsRef.current, new Map(quotes.map((q) => [q.key, q.change.last])))
    if (!r.fired.length) return
    alertsRef.current = r.alerts
    setAlerts(r.alerts)
    saveAlerts(me, r.alerts)
    setFired((f) => [...f, ...r.fired])
  }, [quotes, me])

  function addAlert(q: { key: string; symbol: string; label: string; change: { last: number } }, level: number) {
    const next = [...alerts.filter((a) => !(a.key === q.key && a.level === level)), makeAlert(q, level, q.change.last)]
    setAlerts(next)
    saveAlerts(me, next)
  }
  function removeAlert(id: string) {
    const next = alerts.filter((a) => a.id !== id)
    setAlerts(next)
    saveAlerts(me, next)
  }

  const shown = sortTickers(tickers, sort).filter((t) =>
    view === 'all' ? true : view === 'watch' ? watch.has(t.category) : t.signal === view,
  )
  const maxDepth = Math.max(1, ...tickers.map((t) => t.wants + t.offers))
  // The chart can show the whole market; the order book needs one skill.
  const active = selected ?? summary.hottest?.category ?? MARKET_INDEX.key
  const bookKey = active === MARKET_INDEX.key ? (summary.hottest?.category ?? shown[0]?.category) : active
  const activeTicker = tickers.find((t) => t.category === bookKey) ?? null

  function toggleWatch(c: Category) {
    const next = new Set(watch)
    if (next.has(c)) next.delete(c)
    else next.add(c)
    setWatch(next)
    saveWatchlist(me, next)
  }

  /** Load a skill into the chart, like picking a symbol. */
  function open(c: string, scroll = true) {
    setSelected(c)
    if (scroll) {
      requestAnimationFrame(() => {
        const top = termRef.current?.getBoundingClientRect().top ?? 0
        if (top < 0 || top > window.innerHeight * 0.6) termRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      })
    }
  }

  return (
    <div className="market">
      <TickerTape tickers={sortTickers(tickers, 'demand')} onPick={open} />

      <div className="market-head">
        <div>
          <p className="eyebrow">Skills market{sample ? ' · sample data' : ''}</p>
          <h1 className="market-title">What students want to learn, and who can teach it</h1>
          <p className="hint">
            Every skill trades like a stock, but nothing costs money. <strong>Wants</strong> are open
            requests to learn; <strong>offers</strong> are students ready to teach. Where wants
            outnumber offers, your knowledge is in demand.
          </p>
        </div>
        <div className="market-clock">
          {sample ? (
            <span className="sample-flag">Sample data · fictional students</span>
          ) : (
            <>
              <span className="live-pill live-live" title="Re-reads the board every 30 seconds">Auto-updating</span>
              <span className="hint">Updated {ago(new Date(updatedAt ?? now).toISOString(), now)}</span>
              {onRefresh && (
                <button className="text-button" onClick={onRefresh}>
                  Refresh
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {note && <div className="notice market-note">{note}</div>}

      <div className="kpi-row">
        <Kpi label="Open listings" value={summary.listings} />
        <Kpi label="Wants" value={summary.wants} hint="students looking to learn" />
        <Kpi label="Offers" value={summary.offers} hint="students ready to teach" />
        <Kpi label="Students trading" value={summary.traders} />
        <Kpi label="New this week" value={summary.newThisWeek} />
        <Kpi
          label="Most wanted"
          value={summary.hottest ? summary.hottest.symbol : '—'}
          hint={
            summary.hottest
              ? `${summary.hottest.label}: ${plural(summary.hottest.wants, 'want')}, ${plural(summary.hottest.offers, 'offer')}`
              : 'no shortages right now'
          }
        />
      </div>

      <CommunityGoals goals={goals} sample={sample} />

      {!sample && me && <Portfolio me={me} listings={listings} tickers={tickers} onPick={open} />}

      <div ref={termRef} className="term-anchor">
        <Terminal
          quotes={quotes}
          active={active}
          onPick={(k) => open(k, false)}
          range={range}
          onRange={setRange}
          watch={watch}
          onToggleWatch={toggleWatch}
          alerts={alerts}
          onAddAlert={addAlert}
          onRemoveAlert={removeAlert}
          fired={fired}
          onDismissFired={() => setFired([])}
        />
      </div>

      <section className="panel market-tabs" ref={tabsRef}>
        <div className="tab-bar" role="tablist" aria-label="Market views">
          {(
            [
              ['screener', 'Screener'],
              ['movers', 'Top movers'],
              ['forecast', 'Forecast game'],
              ['heatmap', 'Heatmap'],
              ['book', `Order book${activeTicker ? ` · ${activeTicker.symbol}` : ''}`],
              ['tape', 'Latest listings'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              id={`tab-${id}`}
              role="tab"
              aria-selected={tab === id}
              className={tab === id ? 'tab on' : 'tab'}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === 'forecast' && (
          <div role="tabpanel" aria-labelledby="tab-forecast" className="tab-body">
            <ForecastGame
              pool={forecastPool}
              me={me}
              practicePool={() => {
                const sample = sampleMarket().listings
                return buildTickers(sample)
                  .filter((t) => t.signal !== 'quiet')
                  .map((t) => ({ key: t.category, symbol: t.symbol, label: t.label, series: candles(sample, t.category, 'all') }))
              }}
            />
          </div>
        )}
        {tab === 'movers' && (
          <div role="tabpanel" aria-labelledby="tab-movers" className="tab-body">
            <MoversPanel
              quotes={quotes}
              rangeLabel={rangeLabel}
              onPick={(k) => open(k)}
              gainers={move.gainers}
              losers={move.losers}
              active={move.active}
              breadth={move.breadth}
            />
          </div>
        )}
        {tab === 'screener' && (
        <div className="market-board" role="tabpanel" aria-labelledby="tab-screener">
          <div className="board-bar">
            <h2 id="board-title" className="sr-only">Screener</h2>
            <div className="board-controls">
              <div className="filter-pills" role="group" aria-label="Show">
                {(
                  [
                    ['all', 'All'],
                    ['teachers_needed', 'Teachers needed'],
                    ['learners_needed', 'Learners needed'],
                    ['watch', `Watchlist${watch.size ? ` · ${watch.size}` : ''}`],
                  ] as [View, string][]
                ).map(([v, label]) => (
                  <button
                    key={v}
                    className={view === v ? 'pill selected' : 'pill'}
                    aria-pressed={view === v}
                    onClick={() => setView(v)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <label className="sort-select">
                <span className="hint">Sort</span>
                <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
                  {(Object.keys(SORT_LABELS) as SortKey[]).map((k) => (
                    <option key={k} value={k}>
                      {SORT_LABELS[k]}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          <div className="depth-legend" aria-hidden="true">
            <span>
              <i className="swatch swatch-want" /> Wants
            </span>
            <span>
              <i className="swatch swatch-offer" /> Offers
            </span>
            <span className="hint">Bar length = listings open in that skill</span>
          </div>

          {shown.length === 0 ? (
            <p className="hint board-empty">
              {view === 'watch'
                ? 'Star a skill to add it to your watchlist.'
                : 'No skills match this filter right now.'}
            </p>
          ) : (
            <div className="board-scroll">
              <table className="board">
                <thead>
                  <tr>
                    <th scope="col">
                      <span className="sr-only">Watch</span>
                    </th>
                    <th scope="col">Skill</th>
                    <th scope="col" className="num">
                      Wants
                    </th>
                    <th scope="col" className="num">
                      Offers
                    </th>
                    <th scope="col" className="col-depth">
                      Depth
                    </th>
                    <th scope="col" className="num">
                      <abbr title="Wants per offer">Demand</abbr>
                    </th>
                    <th scope="col" className="num">
                      <abbr title="Demand index: (wants + 1) ÷ (offers + 1)">Index</abbr>
                    </th>
                    <th scope="col" className="num">
                      Chg {RANGES.find((r) => r.id === range)!.label}
                    </th>
                    <th scope="col" className="col-trend">
                      <abbr title={`New listings per day, last ${HISTORY_DAYS} days`}>Activity</abbr>
                    </th>
                    <th scope="col">Signal</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((t) => (
                    <tr key={t.category} className={t.category === active ? 'is-active' : undefined}>
                      <td>
                        <button
                          className={watch.has(t.category) ? 'star on' : 'star'}
                          aria-pressed={watch.has(t.category)}
                          aria-label={`${watch.has(t.category) ? 'Remove' : 'Add'} ${t.label} ${watch.has(t.category) ? 'from' : 'to'} watchlist`}
                          onClick={() => toggleWatch(t.category)}
                        >
                          {watch.has(t.category) ? '★' : '☆'}
                        </button>
                      </td>
                      <th scope="row">
                        <button className="ticker-name" onClick={() => open(t.category)}>
                          <span className="symbol">{t.symbol}</span>
                          <span className="ticker-label">{t.label}</span>
                        </button>
                      </th>
                      <td className="num">{t.wants}</td>
                      <td className="num">{t.offers}</td>
                      <td className="col-depth">
                        <DepthBar wants={t.wants} offers={t.offers} max={maxDepth} />
                      </td>
                      <td className="num">{ratioText(t)}</td>
                      <td className="num">{quoteBy.get(t.category) ? fmtIndex(quoteBy.get(t.category)!.change.last) : '—'}</td>
                      <td className="num">
                        <QuoteChange q={quoteBy.get(t.category)} />
                      </td>
                      <td className="col-trend">
                        <Sparkline values={t.activity} label={t.label} now={now} />
                        <span className="trend-note">
                          {t.thisWeek} this week
                          <Delta now={t.thisWeek} before={t.lastWeek} />
                        </span>
                      </td>
                      <td title={SIGNAL_LABELS[t.signal]}>
                        <SignalBadge signal={t.signal} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        )}
        {tab === 'heatmap' && (
          <div className="tab-body" role="tabpanel" aria-labelledby="tab-heatmap">
            <Heatmap quotes={quotes} active={active} onPick={open} />
          </div>
        )}
        {tab === 'book' && activeTicker && (
          <div className="tab-body" role="tabpanel" aria-labelledby="tab-book">
            <OrderBook
              ref={detailRef}
              ticker={activeTicker}
              listings={listings}
              profiles={profiles}
              me={me}
              sample={sample}
              now={now}
            />
          </div>
        )}
        {tab === 'tape' && (
          <div className="tab-body" role="tabpanel" aria-labelledby="tab-tape">
            <Tape listings={listings} profiles={profiles} me={me} now={now} onPick={open} />
          </div>
        )}
      </section>
    </div>
  )
}

function QuoteChange({ q }: { q: { change: { abs: number; pct: number | null } } | undefined }) {
  if (!q) return <>—</>
  const { abs, pct } = q.change
  const d = abs > 0.0001 ? 'up' : abs < -0.0001 ? 'down' : 'flat'
  return (
    <span className={`qchg ${d}`}>
      {d === 'up' ? '▲' : d === 'down' ? '▼' : '■'} {pct === null ? '—' : `${Math.abs(pct).toFixed(1)}%`}
    </span>
  )
}

function Kpi({ label, value, hint }: { label: string; value: number | string; hint?: string }) {
  return (
    <div className="kpi">
      <span className="kpi-label">{label}</span>
      <strong className="kpi-value">{value}</strong>
      {hint && <span className="kpi-hint">{hint}</span>}
    </div>
  )
}

const SIGNAL_ICON: Record<Signal, string> = {
  teachers_needed: '▲',
  balanced: '●',
  learners_needed: '▼',
  quiet: '–',
}

function SignalBadge({ signal }: { signal: Signal }) {
  return (
    <span className={`signal signal-${signal}`}>
      <span aria-hidden="true">{SIGNAL_ICON[signal]}</span>
      <span className="signal-text">{SIGNAL_LABELS[signal]}</span>
    </span>
  )
}

function Delta({ now, before }: { now: number; before: number }) {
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
function DepthBar({ wants, offers, max }: { wants: number; offers: number; max: number }) {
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
function Sparkline({ values, label, now }: { values: number[]; label: string; now: number }) {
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

/** Scrolling strip of every active skill. Pauses on hover; static with reduced motion. */
function TickerTape({ tickers, onPick }: { tickers: Ticker[]; onPick: (c: Category) => void }) {
  const live = tickers.filter((t) => t.signal !== 'quiet')
  if (!live.length) return null
  const items = (hidden: boolean) =>
    live.map((t) => (
      <button
        key={`${hidden}-${t.category}`}
        className="tape-item"
        onClick={() => onPick(t.category)}
        tabIndex={hidden ? -1 : 0}
        aria-hidden={hidden || undefined}
      >
        <strong>{t.symbol}</strong>
        <span className={`signal-${t.signal}`}>{SIGNAL_ICON[t.signal]}</span>
        <span>
          {plural(t.wants, 'want')} · {plural(t.offers, 'offer')}
        </span>
        <span className="tape-ratio">{ratioText(t)}</span>
      </button>
    ))
  return (
    <div className="ticker-tape" aria-label="Skills ticker">
      <div className="ticker-track">
        {items(false)}
        {items(true)}
      </div>
    </div>
  )
}

function OrderBook({
  ref,
  ticker,
  listings,
  profiles,
  me,
  sample,
  now,
}: {
  ref: React.Ref<HTMLElement>
  ticker: Ticker
  listings: Listing[]
  profiles: Map<string, Profile>
  me: string | null
  sample?: boolean
  now: number
}) {
  const book = orderBook(listings, ticker.category)
  const side = (title: string, rows: Listing[], kind: 'want' | 'offer') => (
    <div className={`book-side book-${kind}`}>
      <h4>
        <i className={`swatch swatch-${kind}`} aria-hidden="true" /> {title}{' '}
        <span className="hint">({rows.length})</span>
      </h4>
      {rows.length === 0 ? (
        <p className="hint">{kind === 'want' ? 'Nobody is asking yet.' : 'Nobody is teaching this yet.'}</p>
      ) : (
        <ul>
          {rows.slice(0, 6).map((l) => {
            const name = l.ownerId === me ? 'You' : (profiles.get(l.ownerId)?.displayName ?? 'A student')
            return (
              <li key={l.id}>
                <Avatar name={name} size="small" />
                <div>
                  <strong>{l.title}</strong>
                  <span className="hint">
                    {name} · {slotsText(l.availabilitySlots)} · {DELIVERY_LABELS[l.deliveryMode]} ·{' '}
                    {ago(l.createdAt, now)}
                  </span>
                </div>
              </li>
            )
          })}
          {rows.length > 6 && <li className="hint">and {rows.length - 6} more</li>}
        </ul>
      )}
    </div>
  )

  return (
    <section className="panel order-book" ref={ref} aria-labelledby="book-title">
      <p className="eyebrow">Order book</p>
      <h3 id="book-title">
        <span className="symbol">{ticker.symbol}</span> {ticker.label}
      </h3>
      <div className="book-stats">
        <SignalBadge signal={ticker.signal} />
        <span className="hint">
          {ticker.traders} {ticker.traders === 1 ? 'student' : 'students'} · demand {ratioText(ticker)}
        </span>
      </div>
      {ticker.topTags.length > 0 && <Tags tags={ticker.topTags.map((t) => t.tag)} />}
      <div className="book-sides">
        {side('Wants', book.wants, 'want')}
        {side('Offers', book.offers, 'offer')}
      </div>
      <div className="book-actions">
        {sample ? (
          <Link className="button button-dark" to="/signin">
            Sign in to trade skills →
          </Link>
        ) : (
          <>
            <Link className="button button-dark" to={`/skills?new=offer&category=${encodeURIComponent(ticker.label)}`}>
              Teach {ticker.label.toLowerCase()}
            </Link>
            <Link className="button button-outline" to={`/skills?new=request&category=${encodeURIComponent(ticker.label)}`}>
              Learn it
            </Link>
            <Link className="text-button" to="/matches">
              See my matches
            </Link>
          </>
        )}
      </div>
    </section>
  )
}

function Tape({
  listings,
  profiles,
  me,
  now,
  onPick,
}: {
  listings: Listing[]
  profiles: Map<string, Profile>
  me: string | null
  now: number
  onPick: (c: Category) => void
}) {
  const items = tape(listings, profiles, 10, me)
  const cat = new Map(listings.map((l) => [l.id, categoryKey(l.category)]))
  return (
    <section className="panel tape" aria-labelledby="tape-title">
      <h3 id="tape-title">Latest listings</h3>
      {items.length === 0 ? (
        <p className="hint">Nothing posted yet.</p>
      ) : (
        <ul>
          {items.map((i) => (
            <li key={i.id}>
              <button onClick={() => onPick(cat.get(i.id)!)}>
                <span className={`side side-${i.side}`}>{i.side === 'want' ? 'WANT' : 'OFFER'}</span>
                <span className="symbol">{i.symbol}</span>
                <span className="tape-title">
                  {i.title} <span className="hint">· {i.who}</span>
                </span>
                <span className="hint tape-time">{ago(i.at, now)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** The viewer's own listings as positions, plus where they are needed most. */
function Portfolio({
  me,
  listings,
  tickers,
  onPick,
}: {
  me: string
  listings: Listing[]
  tickers: Ticker[]
  onPick: (c: Category) => void
}) {
  const mine = positions(me, listings, tickers)
  const ideas = opportunities(me, listings, tickers)
  return (
    <div className="portfolio">
      <section className="panel" aria-labelledby="pos-title">
        <h3 id="pos-title">Your positions</h3>
        {mine.length === 0 ? (
          <p className="hint">
            You have no active listings. <Link to="/skills?new=offer">Post something you can teach</Link> to
            get on the board.
          </p>
        ) : (
          <ul className="positions">
            {mine.map((p) => (
              <li key={p.listing.id}>
                <button onClick={() => onPick(categoryKey(p.listing.category))}>
                  <KindBadge kind={p.listing.kind} short />
                  <span className="pos-title">
                    <strong>{p.listing.title}</strong>
                    <span className="symbol">{p.ticker.symbol}</span>
                  </span>
                  <span className="pos-count">
                    <strong>{p.counterparties}</strong>{' '}
                    {p.listing.kind === 'offer'
                      ? p.counterparties === 1
                        ? 'student wants this'
                        : 'students want this'
                      : p.counterparties === 1
                        ? 'student can teach this'
                        : 'students can teach this'}
                    {p.closeFits > 0 && <span className="hint"> · {p.closeFits} share your tags</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="panel" aria-labelledby="opp-title">
        <h3 id="opp-title">Where you're needed</h3>
        {ideas.length === 0 ? (
          <p className="hint">No skill is short of teachers right now.</p>
        ) : (
          <ul className="positions">
            {ideas.map((t) => (
              <li key={t.category}>
                <button onClick={() => onPick(t.category)}>
                  <span className="symbol">{t.symbol}</span>
                  <span className="pos-title">
                    <strong>{t.label}</strong>
                  </span>
                  <span className="pos-count">
                    {plural(t.wants, 'want')}, {plural(t.offers, 'offer')}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/** Re-render on an interval so "5m ago" stays true. */
function useNow(ms: number) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(t)
  }, [ms])
  return now
}
