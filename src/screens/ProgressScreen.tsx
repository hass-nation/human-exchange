/**
 * Progress: the student's level and XP (with how it's worked out), quests,
 * badges, forecast record and community goals.
 */
import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { ErrorBox, Skeleton, useLoad, useTitle } from '../components/ui'
import { getCommunityStats, getListings, getXpStats, listBoard, listMyExchanges, listMyListings } from '../lib/data'
import type { XpStats } from '../lib/game'
import { badges, communityGoals, levelFor, LEVELS, loadRecord, localXpStats, quests, xpBreakdown } from '../lib/game'
import { useLive } from '../lib/live'
import { buildTickers, loadWatchlist, summarize } from '../lib/market'
import { loadAlerts } from '../lib/marketStats'
import { useMe } from '../lib/session'
import { CommunityGoals } from './market/Game'

export default function ProgressScreen() {
  useTitle('Progress')
  const { userId, profile } = useMe()
  const { version } = useLive()
  const { data, error, loading, reload } = useLoad(async () => {
    const [mine, exchanges, board, server, community] = await Promise.all([
      listMyListings(),
      listMyExchanges(),
      listBoard(),
      getXpStats([userId]).catch(() => null),
      getCommunityStats().catch(() => null),
    ])
    let stats: XpStats | undefined = server?.get(userId)
    if (!stats) {
      // Game migration not deployed: count from my own data instead.
      const offerIds = exchanges
        .filter((e) => e.status === 'completed')
        .map((e) => (e.proposerId === userId ? e.proposerOfferListingId : e.recipientOfferListingId))
      const offers = await getListings(offerIds)
      stats = localXpStats(userId, profile, mine, exchanges, (id) => offers.get(id)?.category)
    }
    return { mine, exchanges, board, stats, public: server !== null, community }
  }, [userId, profile, version])

  const derived = useMemo(() => {
    if (!data) return null
    const tickers = buildTickers(data.board.listings)
    const summary = summarize(tickers, data.board.listings)
    const forecast = loadRecord(userId)
    const input = {
      me: userId,
      profile,
      myListings: data.mine,
      exchanges: data.exchanges,
      tickers,
      stats: data.stats,
      forecast,
      alerts: loadAlerts(userId).length,
      watching: loadWatchlist(userId).size,
    }
    const incoming = data.exchanges.filter((e) => e.recipientId === userId && e.status === 'proposed').length
    return {
      xp: xpBreakdown(data.stats),
      badges: badges(input),
      quests: quests({ ...input, incoming }),
      forecast,
      goals: communityGoals(tickers, summary.newThisWeek, tickers.reduce((n, t) => n + t.lastWeek, 0), data.community),
    }
  }, [data, userId, profile])

  if (loading) return <Skeleton count={3} />
  if (error || !data || !derived) return <ErrorBox message={error ?? 'Could not load your progress.'} onRetry={reload} />

  const lv = levelFor(derived.xp.total)
  const earned = derived.badges.filter((b) => b.earned).length
  const openQuests = derived.quests.filter((q) => !q.done)

  return (
    <div className="progress-page">
      <section className="level-card" aria-labelledby="level-title">
        <div className={`level-badge lv-${lv.level}`} aria-hidden="true">
          <small>Lv</small>
          {lv.level}
        </div>
        <div className="level-main">
          <p className="eyebrow">Your progress</p>
          <h1 id="level-title">
            {lv.name} <span className="level-xp">{lv.xp} XP</span>
          </h1>
          <div
            className="xp-bar"
            role="progressbar"
            aria-label={lv.next ? `XP to level ${lv.level + 1}` : 'Top level reached'}
            aria-valuemin={lv.floor}
            aria-valuemax={lv.next ?? lv.xp}
            aria-valuenow={lv.xp}
          >
            <i style={{ width: `${Math.round(lv.progress * 100)}%` }} />
          </div>
          <p className="hint">
            {lv.next
              ? `${lv.next - lv.xp} XP to level ${lv.level + 1} · ${LEVELS[lv.level].name}`
              : 'Top level. Legendary.'}
            {' · '}
            {data.public
              ? 'Other students see your level and XP next to your name.'
              : 'Shown only to you until the game update is deployed to the backend.'}
          </p>
        </div>
        <details className="xp-how">
          <summary>How XP works</summary>
          <ul>
            {derived.xp.lines.map((l) => (
              <li key={l.label}>
                <span>{l.label}</span>
                <b>{l.xp}</b>
              </li>
            ))}
          </ul>
          <p className="hint">
            XP can't be spent or traded. It only comes from activity the server can count, so everyone sees the same
            number.
          </p>
        </details>
      </section>

      <div className="progress-grid">
        <section className="panel" aria-labelledby="quests-title">
          <div className="panel-head">
            <h2 id="quests-title">Quests</h2>
            <span className="hint">
              {derived.quests.length - openQuests.length} of {derived.quests.length} done
            </span>
          </div>
          <ol className="quest-list">
            {derived.quests.map((q) => (
              <li key={q.id} className={q.done ? 'quest done' : 'quest'}>
                <span className="quest-check" aria-hidden="true">
                  {q.done ? '✓' : ''}
                </span>
                <div>
                  <strong>{q.title}</strong>
                  <p className="hint">{q.detail}</p>
                </div>
                <span className="quest-reward">{q.reward}</span>
                {!q.done && (
                  <Link className="button button-outline quest-go" to={q.to} aria-label={`${q.title}: go`}>
                    Go
                  </Link>
                )}
                <span className="sr-only">{q.done ? 'Done.' : 'Not done yet.'}</span>
              </li>
            ))}
          </ol>
        </section>

        <section className="panel" aria-labelledby="badges-title">
          <div className="panel-head">
            <h2 id="badges-title">Badges</h2>
            <span className="hint">
              {earned} of {derived.badges.length} · only you see these
            </span>
          </div>
          <ul className="badge-grid">
            {derived.badges.map((b) => (
              <li key={b.id} className={b.earned ? 'badge earned' : 'badge'}>
                <span className="badge-icon" aria-hidden="true">
                  {b.icon}
                </span>
                <strong>{b.name}</strong>
                <small>{b.how}</small>
                {b.progress && !b.earned && (
                  <span className="badge-progress">
                    <i style={{ width: `${(b.progress[0] / b.progress[1]) * 100}%` }} />
                    <span className="sr-only">
                      {b.progress[0]} of {b.progress[1]}
                    </span>
                  </span>
                )}
                <span className="sr-only">{b.earned ? 'Earned.' : 'Not earned yet.'}</span>
              </li>
            ))}
          </ul>
          <p className="hint badge-foot">
            Forecast record: {derived.forecast.correct} right of {derived.forecast.played}, best streak{' '}
            {derived.forecast.best}. <Link to="/market?tab=forecast">Play a round →</Link>
          </p>
        </section>
      </div>

      <CommunityGoals goals={derived.goals} />
    </div>
  )
}
