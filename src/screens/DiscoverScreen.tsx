import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Avatar,
  Empty,
  ErrorBox,
  KindBadge,
  SectionHeading,
  Spinner,
  Tags,
  slotsShort,
  useLoad,
} from '../components/ui'
import { findReciprocalMatches } from '../domain/matching'
import { getProfiles, listActiveListings } from '../lib/data'
import { useMe } from '../lib/session'
import { suggestionsFor } from '../lib/suggestions'
import type { DeliveryMode, ListingKind } from '../lib/types'
import { CATEGORIES, DELIVERY_LABELS } from '../lib/types'
import { WelcomeArt } from './AuthScreen'

export default function DiscoverScreen() {
  const { userId } = useMe()
  const [category, setCategory] = useState('')
  const [delivery, setDelivery] = useState<DeliveryMode | ''>('')
  const [kind, setKind] = useState<ListingKind | ''>('')

  // One fetch of active listings powers the stats, the match count and the board.
  const { data, error, loading, reload } = useLoad(async () => {
    const listings = await listActiveListings()
    const profiles = await getProfiles(listings.map((l) => l.ownerId))
    const matchCount = suggestionsFor(userId, findReciprocalMatches(listings), [], new Set()).length
    return { listings, profiles, matchCount }
  }, [userId])

  const board =
    data?.listings.filter(
      (l) =>
        l.ownerId !== userId &&
        (!category || l.category === category) &&
        (!kind || l.kind === kind) &&
        // "either" suits both remote and in-person seekers.
        (!delivery || l.deliveryMode === delivery || l.deliveryMode === 'either'),
    ) ?? []

  const reset = () => {
    setCategory('')
    setDelivery('')
    setKind('')
  }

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
          <Link className="button button-dark" to="/skills?new=1">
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
            {CATEGORIES.map((c) => (
              <option key={c}>{c}</option>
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

      {loading && <Spinner />}
      {error && <ErrorBox message={error} onRetry={reload} />}
      {data && board.length === 0 && (
        <Empty icon="⌕" title="No listings match those filters">
          <p>Try another category or clear the filters.</p>
          <button className="button button-outline" onClick={reset}>
            Show everything
          </button>
        </Empty>
      )}
      {board.length > 0 && (
        <div className="listing-grid">
          {board.map((l) => {
            const owner = data?.profiles.get(l.ownerId)
            const name = owner?.displayName ?? 'Student'
            return (
              <article className="listing-card" key={l.id}>
                <div className="card-topline">
                  <KindBadge kind={l.kind} />
                  <span className="category-label">{l.category}</span>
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
                      <strong>{name}</strong>
                      <small>{owner?.campusLabel ?? 'Campus details private'}</small>
                    </span>
                  </div>
                  <span className="availability">{slotsShort(l.availabilitySlots)}</span>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </>
  )
}
