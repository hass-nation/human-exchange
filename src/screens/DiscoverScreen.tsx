import { useState } from 'react'
import { Empty, ErrorBox, KindBadge, ListingMeta, Spinner, Tags, useLoad } from '../components/ui'
import { getProfiles, listActiveListings } from '../lib/data'
import { useMe } from '../lib/session'
import type { DeliveryMode, ListingKind } from '../lib/types'
import { CATEGORIES, DELIVERY_LABELS } from '../lib/types'

export default function DiscoverScreen() {
  const { userId } = useMe()
  const [category, setCategory] = useState('')
  const [delivery, setDelivery] = useState<DeliveryMode | ''>('')
  const [kind, setKind] = useState<ListingKind | ''>('')

  const { data, error, loading, reload } = useLoad(async () => {
    const listings = (
      await listActiveListings({
        category: category || undefined,
        deliveryMode: delivery || undefined,
      })
    ).filter((l) => l.ownerId !== userId)
    const profiles = await getProfiles(listings.map((l) => l.ownerId))
    return { listings, profiles }
  }, [category, delivery, userId])

  const shown = data?.listings.filter((l) => !kind || l.kind === kind) ?? []

  return (
    <section>
      <div className="page-head">
        <h1>Discover</h1>
      </div>
      <div className="filters" role="group" aria-label="Filters">
        <label>
          Category
          <select value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">All categories</option>
            {CATEGORIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label>
          Delivery
          <select value={delivery} onChange={(e) => setDelivery(e.target.value as DeliveryMode | '')}>
            <option value="">Any</option>
            <option value="remote">{DELIVERY_LABELS.remote}</option>
            <option value="in_person">{DELIVERY_LABELS.in_person}</option>
          </select>
        </label>
        <label>
          Showing
          <select value={kind} onChange={(e) => setKind(e.target.value as ListingKind | '')}>
            <option value="">Offers and requests</option>
            <option value="offer">What people can teach</option>
            <option value="request">What people want to learn</option>
          </select>
        </label>
      </div>

      {loading && <Spinner />}
      {error && <ErrorBox message={error} onRetry={reload} />}
      {data && shown.length === 0 && (
        <Empty title="No listings match these filters">Try another category or delivery mode.</Empty>
      )}
      <ul className="grid">
        {shown.map((l) => {
          const owner = data?.profiles.get(l.ownerId)
          return (
            <li key={l.id} className="card listing">
              <div className="listing-head">
                <KindBadge kind={l.kind} />
                <span className="owner">{owner?.displayName ?? 'Student'}</span>
              </div>
              <h3>{l.title}</h3>
              <ListingMeta listing={l} />
              <Tags tags={l.tags} />
            </li>
          )
        })}
      </ul>
    </section>
  )
}
