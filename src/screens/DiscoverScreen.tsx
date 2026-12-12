import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Avatar,
  Empty,
  ErrorBox,
  KindBadge,
  SectionHeading,
  Skeleton,
  Tags,
  availabilityText,
  useLoad,
  useTitle,
} from '../components/ui'
import { findReciprocalMatches } from '../domain/matching'
import { listBoard, listMyExchanges } from '../lib/data'
import { useLive } from '../lib/live'
import { useMe } from '../lib/session'
import { useXp, XpChip } from '../lib/xp'
import { suggestionsFor } from '../lib/suggestions'
import type { DeliveryMode, ListingKind } from '../lib/types'
import { CATEGORIES, DELIVERY_LABELS, categoryKey, categoryLabel } from '../lib/types'
import { WelcomeArt } from './AuthScreen'

export default function DiscoverScreen() {
  useTitle('Discover')
  const { userId, profile } = useMe()
  const { version } = useLive()
  const [category, setCategory] = useState('')
  const [delivery, setDelivery] = useState<DeliveryMode | ''>('')
  const [kind, setKind] = useState<ListingKind | ''>('')

  // One read of the board powers the stats, the checklist and the grid.
  const { data, error, loading, reload } = useLoad(async () => {
    const [{ listings, profiles }, exchanges] = await Promise.all([listBoard(), listMyExchanges()])
    const matchCount = suggestionsFor(userId, findReciprocalMatches(listings), exchanges, new Set()).length
    return { listings, profiles, matchCount, exchanges }
  }, [userId, version])

  const board =
    data?.listings.filter(
      (l) =>
        l.ownerId !== userId &&
        (!category || categoryKey(l.category) === categoryKey(category)) &&
        (!kind || l.kind === kind) &&
        // "either" suits both remote and in-person seekers.
        (!delivery || l.deliveryMode === delivery || l.deliveryMode === 'either'),
    ) ?? []

  // Suggested categories plus any a student typed, so every listing is reachable.
  const categories = [...CATEGORIES] as string[]
  for (const l of data?.listings ?? []) {
    if (!categories.some((c) => categoryKey(c) === categoryKey(l.category))) categories.push(categoryLabel(l.category))
  }

  const reset = () => {
    setCategory('')
    setDelivery('')
    setKind('')
  }

  const mine = data?.listings.filter((l) => l.ownerId === userId) ?? []
  const steps = data && [
    { done: profile.bio.trim().length > 0, label: 'Add a short bio', to: '/profile' },
    { done: mine.some((l) => l.kind === 'offer'), label: 'Post something you can teach', to: '/skills?new=offer' },
    { done: mine.some((l) => l.kind === 'request'), label: 'Post something you want to learn', to: '/skills?new=request' },
    { done: data.matchCount > 0 || data.exchanges.length > 0, label: 'Get a two-way match', to: '/matches' },
    {
      done: data.exchanges.some((e) => e.status === 'accepted' || e.status === 'completed'),
      label: 'Agree a swap and chat',
      to: '/exchanges',
    },
  ]
  const remaining = steps?.filter((s) => !s.done).length ?? 0

  const xp = useXp(board.map((l) => l.ownerId))

  return (
    <>
      <section className="welcome">
        <div>
          <p className="eyebrow">A campus community built on give and take</p>
          <h1>
            Trade what you know.
            <br />
            <span>Learn what you don’t.</span>
          </h1>
          <p className="welcome-copy">
            Share a skill, find someone to learn from, and make the exchange fair for both of you.
          </p>
          <Link className="button button-dark" to="/skills?new=offer">
            ＋ Post a skill
          </Link>
        </div>
        <WelcomeArt />
      </section>

      <section className="stats-row" aria-label="Community overview">
        <div>
          <strong>{data ? data.profiles.size : '–'}</strong>
          <span>students with live skills</span>
        </div>
        <div>
          <strong>{data ? data.listings.length : '–'}</strong>
          <span>skills on the board</span>
        </div>
        <div>
          <Link to="/matches" className="stat-link">
            <strong>{data ? data.matchCount : '–'}</strong>
            <span>reciprocal matches for you →</span>
          </Link>
        </div>
        <div className="trust-note">
          <span className="trust-icon" aria-hidden="true">◎</span>
          <span>Only broad campus areas. Never share an address.</span>
        </div>
      </section>

      {steps && remaining > 0 && (
        <section className="checklist" aria-label="Getting started">
          <div className="checklist-head">
            <p className="eyebrow">Getting started</p>
            <span className="result-count">
              {steps.length - remaining} of {steps.length} done
            </span>
          </div>
          <div className="checklist-bar" aria-hidden="true">
            <span style={{ width: `${((steps.length - remaining) / steps.length) * 100}%` }} />
          </div>
          <ol>
            {steps.map((s) => (
              <li key={s.label} className={s.done ? 'done' : ''}>
                <span className="check" aria-hidden="true">{s.done ? '✓' : ''}</span>
                {s.done ? (
                  <span>{s.label}</span>
                ) : (
                  <Link to={s.to}>{s.label} →</Link>
                )}
                <span className="sr-only">{s.done ? '(done)' : '(to do)'}</span>
              </li>
            ))}
          </ol>
        </section>
      )}

      <SectionHeading
        eyebrow="Find your next exchange"
        title="Skills on the board"
        aside={data && <span className="result-count">{board.length} listings</span>}
      />
      <div className="filters">
        <label className="filter-select">
          <span>Category</span>
          <select value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">All skills</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        <label className="filter-select">
          <span>Format</span>
          <select value={delivery} onChange={(e) => setDelivery(e.target.value as DeliveryMode | '')}>
            <option value="">Any</option>
            <option value="remote">{DELIVERY_LABELS.remote}</option>
            <option value="in_person">{DELIVERY_LABELS.in_person}</option>
          </select>
        </label>
        <div className="filter-pills" role="group" aria-label="Listing type">
          {(['', 'offer', 'request'] as const).map((k) => (
            <button
              key={k || 'all'}
              className={kind === k ? 'pill selected' : 'pill'}
              aria-pressed={kind === k}
              onClick={() => setKind(k)}
            >
              {k === '' ? 'All' : k === 'offer' ? 'Offers' : 'Requests'}
            </button>
          ))}
        </div>
        <button className="text-button" onClick={reset}>
          Reset filters
        </button>
      </div>

      {loading && <Skeleton count={6} />}
      {error && <ErrorBox message={error} onRetry={reload} />}
      {data && board.length === 0 && (
        <Empty icon="⌕" title="No listings match those filters">
          <p>Try another category or clear the filters.</p>
          <button className="button button-outline" onClick={reset}>
            Show everything
          </button>
        </Empty>
      )}
      {!loading && board.length > 0 && (
        <div className="listing-grid">
          {board.map((l) => {
            const owner = data?.profiles.get(l.ownerId)
            const name = owner?.displayName ?? 'Student'
            return (
              <article className="listing-card" key={l.id}>
                <div className="card-topline">
                  <KindBadge kind={l.kind} />
                  <span className="category-label">{categoryLabel(l.category)}</span>
                </div>
                <h3>{l.title}</h3>
                <Tags tags={l.tags} />
                <div className="card-meta">
                  <span>◷ {l.sessionMinutes} min</span>
                  <span>◎ {DELIVERY_LABELS[l.deliveryMode]}</span>
                </div>
                <div className="card-bottom">
                  <div className="person">
                    <Avatar name={name} />
                    <span>
                      <strong>
                        {name} <XpChip stats={xp.get(l.ownerId)} compact />
                      </strong>
                      <small>{owner?.campusLabel ?? 'Campus details private'}</small>
                    </span>
                  </div>
                  <span className="availability">{availabilityText(l)}</span>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </>
  )
}
