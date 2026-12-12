import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ErrorBox, Skeleton, useLoad, useTitle } from '../components/ui'
import { getCommunityStats, listBoard } from '../lib/data'
import type { CommunityStats } from '../lib/game'
import { communityGoals } from '../lib/game'
import { useLive } from '../lib/live'
import {
  ago,
  buildTickers,
  loadWatchlist,
  saveWatchlist,
  sortTickers,
  summarize,
} from '../lib/market'
import { sampleMarket } from '../lib/sampleMarket'
import type { RangeId } from '../lib/marketHistory'
import { candles, RANGES } from '../lib/marketHistory'
import type { Alert } from '../lib/marketStats'
import { checkAlerts, loadAlerts, makeAlert, movers, saveAlerts } from '../lib/marketStats'
import { CommunityGoals, ForecastGame } from './market/Game'
import { Heatmap, MARKET_INDEX, MoversPanel, Terminal, useQuotes } from './market/Terminal'
import { OrderBook, Portfolio, Tape, TickerTape } from './market/Panels'
import { Screener } from './market/Screener'
import { Kpi, plural, useNow } from './market/Widgets'
import { useMe } from '../lib/session'
import type { Listing, Profile } from '../lib/types'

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

  // The chart can show the whole market; the order book needs one skill.
  const active = selected ?? summary.hottest?.category ?? MARKET_INDEX.key
  const bookKey = active === MARKET_INDEX.key ? (summary.hottest?.category ?? tickers[0]?.category) : active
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
        {!(sample && note) && (
        <div className="market-clock">
          {sample ? (
            !note && <span className="sample-flag">Sample data · fictional students</span>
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
        )}
      </div>

      {note && <div className="notice market-note">{note}</div>}

      <div className="kpi-row">
        <Kpi label="Open listings" value={summary.listings} />
        <Kpi label="Wants" value={summary.wants} hint="students looking to learn" />
        <Kpi label="Offers" value={summary.offers} hint="students ready to teach" />
        <Kpi label="Students" value={summary.traders} />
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
          <Screener
            tickers={tickers}
            watch={watch}
            onToggleWatch={toggleWatch}
            active={active}
            onPick={(c) => open(c)}
            quoteBy={quoteBy}
            rangeLabel={rangeLabel}
            now={now}
          />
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

      <CommunityGoals goals={goals} sample={sample} />
    </div>
  )
}
