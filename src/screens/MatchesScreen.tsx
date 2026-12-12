import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Avatar, Empty, ErrorBox, SectionHeading, Spinner, StatusBadge, useLoad, useTitle } from '../components/ui'
import { findReciprocalMatches, type SkillListing } from '../domain/matching'
import { listBoard, listMyExchanges, propose } from '../lib/data'
import { useLive } from '../lib/live'
import { useXp, XpChip } from '../lib/xp'
import { useMe } from '../lib/session'
import { humanizeReason, suggestionsFor, type Suggestion } from '../lib/suggestions'
import type { Profile } from '../lib/types'
import { DELIVERY_LABELS } from '../lib/types'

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
  useTitle('Matches')
  const { userId } = useMe()
  const { version } = useLive()
  const { passed, pass, reset } = usePassed(userId)

  const { data, error, loading, reload } = useLoad(async () => {
    const [{ listings, profiles }, exchanges] = await Promise.all([listBoard(), listMyExchanges()])
    const matches = findReciprocalMatches(listings)
    const mine = listings.filter((l) => l.ownerId === userId)
    return {
      matches,
      exchanges,
      profiles,
      hasOffer: mine.some((l) => l.kind === 'offer'),
      hasRequest: mine.some((l) => l.kind === 'request'),
    }
  }, [userId, version])

  const suggestions = useMemo(
    () => (data ? suggestionsFor(userId, data.matches, data.exchanges, passed) : []),
    [data, userId, passed],
  )

  return (
    <>
      <SectionHeading
        eyebrow="Fair swaps, made simple"
        title="Your reciprocal matches"
        aside={
          <span className="result-count">
            {data && `${suggestions.length} found`}
            {passed.size > 0 && (
              <button className="text-button" onClick={reset}>
                Show {passed.size} passed
              </button>
            )}
          </span>
        }
      />

      {loading && <Spinner label="Finding reciprocal matches…" />}
      {error && <ErrorBox message={error} onRetry={reload} />}

      {data && (!data.hasOffer || !data.hasRequest) && (
        <Empty icon="↗" title="A fair match starts with two skills">
          <p>
            Add one thing you can teach and one thing you want to learn. We’ll find students whose
            swap fits both ways.
          </p>
          <Link className="button button-dark" to="/skills">
            Post your skills <span>→</span>
          </Link>
        </Empty>
      )}
      {data && data.hasOffer && data.hasRequest && suggestions.length === 0 && (
        <Empty icon="↗" title="No reciprocal matches yet">
          <p>
            Nobody’s needs mirror yours right now. Try broader tags or more available times, or
            check back as more students post.
          </p>
        </Empty>
      )}

      {suggestions.length > 0 && (
        <div className="matches-list">
          {suggestions.map((s) => (
            <MatchCard
              key={s.key}
              s={s}
              partner={data?.profiles.get(s.partnerId)}
              me={userId}
              onPass={() => pass(s.key)}
            />
          ))}
        </div>
      )}
      <p className="matching-note">
        Matches require a fit in both directions, a shared time, and compatible session formats.
      </p>
    </>
  )
}

function MatchCard({
  s,
  partner,
  me,
  onPass,
}: {
  s: Suggestion
  partner: Profile | undefined
  me: string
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
      // All four listings are stored; I am the proposer.
      const ex = await propose({
        recipientId: s.partnerId,
        myOfferId: s.myOffer.id,
        myRequestId: s.myRequest.id,
        theirOfferId: s.theirOffer.id,
        theirRequestId: s.theirRequest.id,
      })
      navigate(`/exchanges/${ex.id}`)
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  const waitingOnMe = s.existing?.status === 'proposed' && s.existing.recipientId === me

  const xp = useXp([s.partnerId])

  return (
    <article className="match-card">
      <div className="match-person">
        <Avatar name={name} size="large" />
        <div>
          <h3>
            {name} <XpChip stats={xp.get(s.partnerId)} />
          </h3>
          <p>
            {partner?.campusLabel ?? 'Campus details private'} ·{' '}
            {partner?.remotePreference === 'either' || !partner
              ? 'Flexible'
              : DELIVERY_LABELS[partner.remotePreference]}
          </p>
        </div>
        {s.existing ? <StatusBadge status={s.existing.status} /> : <span className="match-score">Two-way fit</span>}
      </div>
      {partner?.bio && <p className="match-bio">{partner.bio}</p>}

      <div className="swap-legs" aria-label="The swap">
        <SwapLeg label="YOU GIVE" listing={s.myOffer} note={`for their “${s.theirRequest.title}”`} />
        <span className="swap-arrow" aria-hidden="true">⇄</span>
        <SwapLeg label="YOU GET" listing={s.theirOffer} note={`for your “${s.myRequest.title}”`} />
      </div>

      <div className="match-reasons">
        <span className="reasons-title">Why this fits</span>
        {s.reasons.map((r) => (
          <span key={r}>✓ {humanizeReason(r, s.viewerIs, name)}</span>
        ))}
        {s.alternatives > 0 && (
          <span className="legend">
            {s.alternatives} other combination{s.alternatives > 1 ? 's' : ''} of your listings
            also fit{s.alternatives > 1 ? '' : 's'}; this is the strongest.
          </span>
        )}
      </div>

      {error && <ErrorBox message={error} />}
      {s.existing ? (
        <Link className="button button-dark" to={`/exchanges/${s.existing.id}`}>
          {waitingOnMe ? `Review ${name}’s proposal` : 'Open exchange'} <span>→</span>
        </Link>
      ) : (
        <div className="match-actions">
          <button className="text-button" onClick={onPass} disabled={busy}>
            Pass
          </button>
          <button className="button button-dark" onClick={send} disabled={busy}>
            {busy ? 'Sending…' : 'Propose this exchange'} <span>→</span>
          </button>
        </div>
      )}
    </article>
  )
}

function SwapLeg({ label, listing, note }: { label: string; listing: SkillListing; note: string }) {
  return (
    <div className="swap-leg">
      <span className="leg-label">{label}</span>
      <strong>{listing.title}</strong>
      <span>{note}</span>
    </div>
  )
}
