import { Link } from 'react-router-dom'
import { Avatar, Empty, ErrorBox, SectionHeading, Skeleton, StatusBadge, useLoad, useTitle } from '../components/ui'
import { getListings, getProfiles, listMyExchanges } from '../lib/data'
import { useLive } from '../lib/live'
import { useMe } from '../lib/session'
import type { Exchange } from '../lib/types'

const ORDER: Record<Exchange['status'], number> = {
  proposed: 0,
  accepted: 1,
  completed: 2,
  declined: 3,
  cancelled: 4,
}

/** What the viewer needs to do next, if anything. */
export function nextStep(e: Exchange, me: string): string | null {
  const iProposed = e.proposerId === me
  if (e.status === 'proposed') return iProposed ? null : 'Waiting for your answer'
  if (e.status === 'accepted') {
    const mine = iProposed ? e.proposerCompleted : e.recipientCompleted
    const theirs = iProposed ? e.recipientCompleted : e.proposerCompleted
    if (!mine && theirs) return 'They confirmed. Confirm to complete'
  }
  return null
}

export default function ExchangesScreen() {
  useTitle('Exchanges')
  const { userId } = useMe()
  const { version } = useLive()
  const { data, error, loading, reload } = useLoad(async () => {
    const exchanges = await listMyExchanges()
    const [profiles, listings] = await Promise.all([
      getProfiles(exchanges.flatMap((e) => [e.proposerId, e.recipientId])),
      getListings(exchanges.map((e) => e.offerListingId)),
    ])
    return { exchanges, profiles, listings }
  }, [version])

  const sorted = [...(data?.exchanges ?? [])].sort(
    (a, b) =>
      Number(Boolean(nextStep(b, userId))) - Number(Boolean(nextStep(a, userId))) ||
      ORDER[a.status] - ORDER[b.status] ||
      b.updatedAt.localeCompare(a.updatedAt),
  )

  return (
    <>
      <SectionHeading
        eyebrow="Proposals you sent and received"
        title="Exchanges"
        aside={data && <span className="result-count">{sorted.length} total</span>}
      />
      {loading && <Skeleton count={3} variant="row" />}
      {error && <ErrorBox message={error} onRetry={reload} />}
      {data && sorted.length === 0 && (
        <Empty icon="⇄" title="No exchanges yet">
          <p>Propose a swap from your matches. Proposals you send or receive show up here.</p>
          <Link className="button button-dark" to="/matches">
            See your matches <span>→</span>
          </Link>
        </Empty>
      )}
      {!loading && sorted.length > 0 && (
        <div className="my-listings">
          {sorted.map((e) => {
            const iProposed = e.proposerId === userId
            const partner = data?.profiles.get(iProposed ? e.recipientId : e.proposerId)
            const name = partner?.displayName ?? 'Student'
            const offer = data?.listings.get(e.offerListingId)
            const todo = nextStep(e, userId)
            return (
              <Link
                key={e.id}
                to={`/exchanges/${e.id}`}
                className={todo ? 'my-listing exchange-row needs-me' : 'my-listing exchange-row'}
              >
                <Avatar name={name} />
                <div className="my-listing-main">
                  <h3>{name}</h3>
                  <p>
                    {iProposed ? 'You proposed' : `${name} proposed`} ·{' '}
                    {offer ? `${iProposed ? 'you teach' : 'they teach'} “${offer.title}”` : 'skill swap'}
                  </p>
                  {todo && <p className="needs-me-note">{todo}</p>}
                </div>
                <StatusBadge status={e.status} />
              </Link>
            )
          })}
        </div>
      )}
    </>
  )
}
