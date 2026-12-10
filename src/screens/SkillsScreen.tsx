import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Empty, ErrorBox, KindBadge, ListingMeta, Spinner, Tags, useLoad } from '../components/ui'
import { createListing, listMyListings, setListingStatus } from '../lib/data'
import type { DeliveryMode, Listing, ListingKind } from '../lib/types'
import { AVAILABILITY_SLOTS, CATEGORIES, DELIVERY_LABELS } from '../lib/types'

export default function SkillsScreen() {
  const { data, error, loading, reload } = useLoad(listMyListings, [])
  const [formKind, setFormKind] = useState<ListingKind | null>(null)

  const offers = data?.filter((l) => l.kind === 'offer') ?? []
  const requests = data?.filter((l) => l.kind === 'request') ?? []
  const ready = offers.some((l) => l.status === 'active') && requests.some((l) => l.status === 'active')

  return (
    <section>
      <div className="page-head">
        <h1>Your skills</h1>
        <div className="actions">
          <button className="btn" onClick={() => setFormKind('offer')}>
            + I can teach
          </button>
          <button className="btn" onClick={() => setFormKind('request')}>
            + I want to learn
          </button>
        </div>
      </div>

      {formKind && (
        <ListingForm
          kind={formKind}
          onCancel={() => setFormKind(null)}
          onCreated={() => {
            setFormKind(null)
            void reload()
          }}
        />
      )}

      {loading && <Spinner />}
      {error && <ErrorBox message={error} onRetry={reload} />}

      {data && (
        <>
          {ready ? (
            <p className="callout">
              You have an active offer and request. <Link to="/matches">See your matches →</Link>
            </p>
          ) : (
            <p className="callout callout-muted">
              Matches need at least one active <strong>offer</strong> and one active{' '}
              <strong>request</strong>.
            </p>
          )}
          <div className="two-col">
            <ListingColumn title="I can teach" items={offers} onChange={reload} kind="offer" />
            <ListingColumn title="I want to learn" items={requests} onChange={reload} kind="request" />
          </div>
        </>
      )}
    </section>
  )
}

function ListingColumn({
  title,
  items,
  kind,
  onChange,
}: {
  title: string
  items: Listing[]
  kind: ListingKind
  onChange: () => void
}) {
  return (
    <div>
      <h2>{title}</h2>
      {items.length === 0 ? (
        <Empty title={kind === 'offer' ? 'Nothing to teach yet' : 'Nothing to learn yet'}>
          {kind === 'offer'
            ? 'Add something you could help another student with.'
            : 'Add something you would like help with.'}
        </Empty>
      ) : (
        <ul className="list">
          {items.map((l) => (
            <MyListing key={l.id} listing={l} onChange={onChange} />
          ))}
        </ul>
      )}
    </div>
  )
}

function MyListing({ listing, onChange }: { listing: Listing; onChange: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const paused = listing.status === 'paused'

  async function toggle() {
    setBusy(true)
    setError(null)
    try {
      await setListingStatus(listing.id, paused ? 'active' : 'paused')
      onChange()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <li className={`card listing ${paused ? 'is-paused' : ''}`}>
      <div className="listing-head">
        <h3>{listing.title}</h3>
        {paused && <span className="badge badge-paused">Paused</span>}
      </div>
      <ListingMeta listing={listing} />
      <Tags tags={listing.tags} />
      {error && <ErrorBox message={error} />}
      <button className="btn btn-small btn-ghost" onClick={toggle} disabled={busy}>
        {paused ? 'Resume' : 'Pause'}
      </button>
    </li>
  )
}

const SESSION_LENGTHS = [15, 30, 45, 60, 90]

function ListingForm({
  kind,
  onCancel,
  onCreated,
}: {
  kind: ListingKind
  onCancel: () => void
  onCreated: () => void
}) {
  const [title, setTitle] = useState('')
  const [category, setCategory] = useState<string>(CATEGORIES[0])
  const [tags, setTags] = useState('')
  const [slots, setSlots] = useState<string[]>([])
  const [minutes, setMinutes] = useState(30)
  const [delivery, setDelivery] = useState<DeliveryMode>('either')
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<string[]>([])

  function validate(): string[] {
    const e: string[] = []
    if (title.trim().length < 3) e.push('Give it a short title (at least 3 characters).')
    if (title.trim().length > 60) e.push('Keep the title under 60 characters.')
    if (slots.length === 0) e.push('Pick at least one time you are usually free.')
    return e
  }

  async function submit(ev: FormEvent) {
    ev.preventDefault()
    const v = validate()
    setErrors(v)
    if (v.length) return
    setBusy(true)
    try {
      await createListing({
        kind,
        title,
        category,
        tags: tags.split(','),
        availabilitySlots: slots,
        sessionMinutes: minutes,
        deliveryMode: delivery,
      })
      onCreated()
    } catch (e) {
      setErrors([(e as Error).message])
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="card form" onSubmit={submit} noValidate>
      <div className="listing-head">
        <h2>{kind === 'offer' ? 'Something you can teach' : 'Something you want to learn'}</h2>
        <KindBadge kind={kind} />
      </div>
      <label>
        Title
        <input
          autoFocus
          value={title}
          maxLength={60}
          placeholder={kind === 'offer' ? 'e.g. Python help' : 'e.g. CV feedback'}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <div className="row">
        <label>
          Category
          <select value={category} onChange={(e) => setCategory(e.target.value)}>
            {CATEGORIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label>
          Session length
          <select value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>
            {SESSION_LENGTHS.map((m) => (
              <option key={m} value={m}>
                {m} minutes
              </option>
            ))}
          </select>
        </label>
      </div>
      <label>
        Tags <span className="optional">comma-separated, helps matching</span>
        <input value={tags} placeholder="python, debugging" onChange={(e) => setTags(e.target.value)} />
      </label>
      <fieldset>
        <legend>When are you usually free?</legend>
        <div className="choices">
          {AVAILABILITY_SLOTS.map((s) => (
            <label key={s.id} className="choice">
              <input
                type="checkbox"
                checked={slots.includes(s.id)}
                onChange={(e) =>
                  setSlots(e.target.checked ? [...slots, s.id] : slots.filter((x) => x !== s.id))
                }
              />
              {s.label}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>How</legend>
        <div className="choices">
          {(Object.keys(DELIVERY_LABELS) as DeliveryMode[]).map((m) => (
            <label key={m} className="choice">
              <input
                type="radio"
                name="delivery"
                checked={delivery === m}
                onChange={() => setDelivery(m)}
              />
              {DELIVERY_LABELS[m]}
            </label>
          ))}
        </div>
      </fieldset>
      {errors.length > 0 && (
        <div className="error" role="alert">
          <ul>
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </div>
      )}
      <div className="actions">
        <button type="button" className="btn btn-ghost" onClick={onCancel}>
          Cancel
        </button>
        <button className="btn btn-primary" disabled={busy}>
          {busy ? 'Posting…' : 'Post'}
        </button>
      </div>
    </form>
  )
}
