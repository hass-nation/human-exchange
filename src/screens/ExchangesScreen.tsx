import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { Empty, ErrorBox, Spinner, StatusBadge, useLoad } from '../components/ui'
import { getListings, getProfiles, listMyExchanges, subscribeToExchanges } from '../lib/data'
import { useMe } from '../lib/session'
import type { Exchange } from '../lib/types'

const ORDER: Record<Exchange['status'], number> = {
  proposed: 0,
  accepted: 1,
  completed: 2,
  declined: 3,
  cancelled: 4,
}

export default function ExchangesScreen() {
  const { userId } = useMe()
  const { data, error, loading, reload } = useLoad(async () => {
    const exchanges = await listMyExchanges()
    const [profiles, listings] = await Promise.all([
      getProfiles(exchanges.flatMap((e) => [e.proposerId, e.recipientId])),
      getListings(exchanges.flatMap((e) => [e.proposerOfferListingId, e.recipientOfferListingId])),
    ])
    return { exchanges, profiles, listings }
  }, [])

  useEffect(() => subscribeToExchanges(() => void reload()), [reload])

  const sorted = [...(data?.exchanges ?? [])].sort(
    (a, b) => ORDER[a.status] - ORDER[b.status] || b.updatedAt.localeCompare(a.updatedAt),
  )

  return (
    <section>
      <div className="page-head">
        <h1>Exchanges</h1>
      </div>
      {loading && <Spinner />}
      {error && <ErrorBox message={error} onRetry={reload} />}
      {data && sorted.length === 0 && (
        <Empty title="No exchanges yet">
          Propose a swap from <Link to="/matches">your matches</Link>. Proposals you send or receive
          show up here.
        </Empty>
      )}
      <ul className="list">
        {sorted.map((e) => {
          const iProposed = e.proposerId === userId
          const partner = data?.profiles.get(iProposed ? e.recipientId : e.proposerId)
          const mine = data?.listings.get(iProposed ? e.proposerOfferListingId : e.recipientOfferListingId)
          const theirs = data?.listings.get(iProposed ? e.recipientOfferListingId : e.proposerOfferListingId)
          const needsMe = e.status === 'proposed' && !iProposed
          return (
            <li key={e.id}>
              <Link to={`/exchanges/${e.id}`} className={`card exchange-row ${needsMe ? 'needs-me' : ''}`}>
                <div>
                  <strong>{partner?.displayName ?? 'Student'}</strong>
                  <div className="muted">
                    {mine?.title ?? 'Your skill'} ⇄ {theirs?.title ?? 'their skill'}
                  </div>
                  {needsMe && <div className="hint">Waiting for your answer</div>}
                </div>
                <StatusBadge status={e.status} />
              </Link>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
