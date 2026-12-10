import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Empty, ErrorBox, Spinner, StatusBadge, useLoad } from '../components/ui'
import { findReciprocalMatches, type SkillListing } from '../domain/matching'
import { getProfiles, listActiveListings, listMyExchanges, propose } from '../lib/data'
import { useMe } from '../lib/session'
import { suggestionsFor, type Suggestion } from '../lib/suggestions'
import type { Profile } from '../lib/types'
import { DELIVERY_LABELS, slotLabel } from '../lib/types'

/** "Pass" only hides a suggestion for this browser; nothing is sent to the other student. */
function usePassed(userId: string) {
  const storageKey = `hx:passed:${userId}`
  const [passed, setPassed] = useState<Set<string>>(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(storageKey) ?? '[]') as string[])
    } catch {
      return new Set()
    }
  })
  const update = (next: Set<string>) => {
    setPassed(next)
    localStorage.setItem(storageKey, JSON.stringify([...next]))
  }
  return {
    passed,
    pass: (key: string) => update(new Set(passed).add(key)),
    reset: () => update(new Set()),
  }
}

export default function MatchesScreen() {
  const { userId } = useMe()
  const { passed, pass, reset } = usePassed(userId)

  const { data, error, loading, reload } = useLoad(async () => {
    const [listings, exchanges] = await Promise.all([listActiveListings(), listMyExchanges()])
    const matches = findReciprocalMatches(listings)
    const profiles = await getProfiles(listings.map((l) => l.ownerId))
    const mine = listings.filter((l) => l.ownerId === userId)
    return {
      matches,
      exchanges,
      profiles,
      hasOffer: mine.some((l) => l.kind === 'offer'),
      hasRequest: mine.some((l) => l.kind === 'request'),
    }
  }, [userId])

  const suggestions = useMemo(
    () => (data ? suggestionsFor(userId, data.matches, data.exchanges, passed) : []),
    [data, userId, passed],
  )

  return (
    <section>
      <div className="page-head">
        <h1>Your matches</h1>
        {passed.size > 0 && (
          <button className="btn btn-ghost btn-small" onClick={reset}>
            Show {passed.size} passed
          </button>
        )}
      </div>
      <p className="lead">
        A match means you can each teach what the other wants, at a time and in a way that suits
        you both.
      </p>

      {loading && <Spinner label="Finding reciprocal matches…" />}
      {error && <ErrorBox message={error} onRetry={reload} />}

      {data && (!data.hasOffer || !data.hasRequest) && (
        <Empty title="Add an offer and a request to get matches">
          You need at least one active thing you can teach and one thing you want to learn.{' '}
          <Link to="/skills">Add skills →</Link>
        </Empty>
      )}
      {data && data.hasOffer && data.hasRequest && suggestions.length === 0 && (
        <Empty title="No reciprocal matches yet">
          Nobody's needs mirror yours right now. Try broader tags or more available times, or check
          back as more students post.
        </Empty>
      )}

      <ul className="matches">
        {suggestions.map((s) => (
          <MatchCard
            key={s.key}
            s={s}
            partner={data?.profiles.get(s.partnerId)}
            onPass={() => pass(s.key)}
          />
        ))}
      </ul>
    </section>
  )
}

function MatchCard({
  s,
  partner,
  onPass,
}: {
  s: Suggestion
  partner: Profile | undefined
  onPass: () => void
}) {
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const name = partner?.displayName ?? 'This student'

  async function send() {
    setBusy(true)
    setError(null)
    try {
      const ex = await propose({
        recipientId: s.partnerId,
        proposerOfferListingId: s.myOffer.id,
        proposerRequestListingId: s.myRequest.id,
        recipientOfferListingId: s.theirOffer.id,
        recipientRequestListingId: s.theirRequest.id,
      })
      navigate(`/exchanges/${ex.id}`)
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <li className="card match">
      <header className="match-head">
        <div>
          <h2>{name}</h2>
          {partner?.bio && <p className="muted">{partner.bio}</p>}
        </div>
        {s.existing && <StatusBadge status={s.existing.status} />}
      </header>

      <div className="swap" aria-label="The swap">
        <SwapLeg from="You teach" listing={s.myOffer} to={`${name} wants`} want={s.theirRequest} />
        <span className="swap-arrow" aria-hidden="true">
          ⇄
        </span>
        <SwapLeg from={`${name} teaches`} listing={s.theirOffer} to="You want" want={s.myRequest} />
      </div>

      <div className="why">
        <h3>Why this fits</h3>
        <ul>
          {s.reasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
        <p className="legend">
          Student A is {s.viewerIs === 'A' ? 'you' : name}; Student B is{' '}
          {s.viewerIs === 'B' ? 'you' : name}.
        </p>
        <p className="fit-facts">
          <span>Shared times: {s.availabilityOverlap.map(slotLabel).join(', ')}</span>
          <span>
            Meet:{' '}
            {s.compatibleDeliveryModes
              .map((m) => DELIVERY_LABELS[m as keyof typeof DELIVERY_LABELS] ?? m)
              .join(' or ')}
          </span>
        </p>
        {s.alternatives > 0 && (
          <p className="hint">
            {s.alternatives} other combination{s.alternatives > 1 ? 's' : ''} of your listings also
            fit{s.alternatives > 1 ? '' : 's'}; this is the strongest.
          </p>
        )}
      </div>

      {error && <ErrorBox message={error} />}
      <div className="actions">
        {s.existing ? (
          <Link className="btn btn-primary" to={`/exchanges/${s.existing.id}`}>
            Open exchange
          </Link>
        ) : (
          <>
            <button className="btn btn-ghost" onClick={onPass} disabled={busy}>
              Pass
            </button>
            <button className="btn btn-primary" onClick={send} disabled={busy}>
              {busy ? 'Sending…' : `Propose swap to ${name}`}
            </button>
          </>
        )}
      </div>
    </li>
  )
}

function SwapLeg({
  from,
  listing,
  to,
  want,
}: {
  from: string
  listing: SkillListing
  to: string
  want: SkillListing
}) {
  return (
    <div className="leg">
      <span className="leg-label">{from}</span>
      <strong>{listing.title}</strong>
      <span className="leg-label">
        {to}: “{want.title}”
      </span>
    </div>
  )
}
