import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { Avatar, Empty, ErrorBox, SectionHeading, Spinner, StatusBadge, useLoad } from '../components/ui'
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
    <>
      <SectionHeading
        eyebrow="Proposals you sent and received"
        title="Exchanges"
        aside={data && <span className="result-count">{sorted.length} total</span>}
      />
      {loading && <Spinner />}
      {error && <ErrorBox message={error} onRetry={reload} />}
      {data && sorted.length === 0 && (
        <Empty icon="⇄" title="No exchanges yet">
          <p>Propose a swap from your matches. Proposals you send or receive show up here.</p>
          <Link className="button button-dark" to="/matches">
            See your matches <span>→</span>
          </Link>
        </Empty>
      )}
      {sorted.length > 0 && (
        <div className="my-listings">
          {sorted.map((e) => {
            const iProposed = e.proposerId === userId
            const partner = data?.profiles.get(iProposed ? e.recipientId : e.proposerId)
            const name = partner?.displayName ?? 'Student'
            const mine = data?.listings.get(iProposed ? e.proposerOfferListingId : e.recipientOfferListingId)
            const theirs = data?.listings.get(iProposed ? e.recipientOfferListingId : e.proposerOfferListingId)
            const needsMe = e.status === 'proposed' && !iProposed
            return (
              <Link key={e.id} to={`/exchanges/${e.id}`} className={needsMe ? 'my-listing exchange-row needs-me' : 'my-listing exchange-row'}>
                <Avatar name={name} />
                <div className="my-listing-main">
                  <h3>{name}</h3>
                  <p>
                    You give {mine?.title ?? 'your skill'} ⇄ you get {theirs?.title ?? 'their skill'}
                  </p>
                  {needsMe && <p className="needs-me-note">Waiting for your answer</p>}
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
