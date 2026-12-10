import { useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  Empty,
  ErrorBox,
  KindBadge,
  Notice,
  SectionHeading,
  Spinner,
  Tags,
  listingSummary,
  useLoad,
} from '../components/ui'
import { createListing, listMyListings, setListingStatus } from '../lib/data'
import { demoScriptFor } from '../lib/demo'
import { useSession } from '../lib/session'
import type { DeliveryMode, Listing, ListingKind } from '../lib/types'
import { AVAILABILITY_SLOTS, CATEGORIES, DELIVERY_LABELS } from '../lib/types'

export default function SkillsScreen() {
  const { session } = useSession()
  const [params, setParams] = useSearchParams()
  const { data, error, loading, reload } = useLoad(listMyListings, [])
  const [showForm, setShowForm] = useState(params.get('new') === '1')
  const [notice, setNotice] = useState<string | null>(null)
  const [demoBusy, setDemoBusy] = useState(false)
  const [demoError, setDemoError] = useState<string | null>(null)

  const script = demoScriptFor(session?.user.email)
  const hasOffer = data?.some((l) => l.kind === 'offer' && l.status === 'active')
  const hasRequest = data?.some((l) => l.kind === 'request' && l.status === 'active')

  function closeForm() {
    setShowForm(false)
    if (params.has('new')) setParams({}, { replace: true })
  }

  async function loadDemo() {
    if (!script) return
    setDemoBusy(true)
    setDemoError(null)
    try {
      for (const l of script) await createListing(l)
      setNotice('Sample listings posted. Your reciprocal matches are ready.')
      await reload()
    } catch (e) {
      setDemoError((e as Error).message)
    } finally {
      setDemoBusy(false)
    }
  }

  return (
    <>
      <SectionHeading
        eyebrow="Your contribution to the community"
        title="My listings"
        aside={
          <button className="button button-dark" onClick={() => (showForm ? closeForm() : setShowForm(true))}>
            {showForm ? 'Close form' : '＋ Add a skill'}
          </button>
        }
      />

      {notice && (
        <Notice onDismiss={() => setNotice(null)}>
          {notice} {hasOffer && hasRequest && <Link to="/matches">See matches →</Link>}
        </Notice>
      )}

      {showForm && (
        <ListingForm
          onCreated={(l) => {
            closeForm()
            setNotice(`“${l.title}” is live on the board.`)
            void reload()
          }}
        />
      )}

      {loading && <Spinner />}
      {error && <ErrorBox message={error} onRetry={reload} />}

      {data && data.length > 0 && (
        <>
          {!(hasOffer && hasRequest) && (
            <p className="matching-note left">
              Matches need at least one live <strong>offer</strong> and one live{' '}
              <strong>request</strong>.
            </p>
          )}
          <div className="my-listings">
            {data.map((l) => (
              <MyListing key={l.id} listing={l} onChange={reload} />
            ))}
          </div>
        </>
      )}

      {data && data.length === 0 && (
        <Empty compact title="Your skills make this work">
          <p>Post an offer and a request to unlock reciprocal matches.</p>
          <button className="button button-dark" onClick={() => setShowForm(true)}>
            ＋ Create your first listing
          </button>
          {script && (
            <button className="text-button" onClick={loadDemo} disabled={demoBusy}>
              {demoBusy ? 'Posting sample listings…' : 'Load the demo script’s listings'}
            </button>
          )}
          {demoError && <ErrorBox message={demoError} />}
        </Empty>
      )}
    </>
  )
}

function MyListing({ listing, onChange }: { listing: Listing; onChange: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const live = listing.status === 'active'

  async function toggle() {
    setBusy(true)
    setError(null)
    try {
      await setListingStatus(listing.id, live ? 'paused' : 'active')
      onChange()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <article className="my-listing">
      <KindBadge kind={listing.kind} short />
      <div className="my-listing-main">
        <h3>{listing.title}</h3>
        <p>{listingSummary(listing)}</p>
        <Tags tags={listing.tags} />
        {error && <ErrorBox message={error} />}
      </div>
      <span className={live ? 'status active-status' : 'status paused-status'}>
        {live ? 'Live' : 'Paused'}
      </span>
      <button className="text-button" onClick={toggle} disabled={busy}>
        {live ? 'Pause' : 'Reactivate'}
      </button>
    </article>
  )
}

const SESSION_LENGTHS = [15, 30, 45, 60, 90]

function ListingForm({ onCreated }: { onCreated: (l: Listing) => void }) {
  const [kind, setKind] = useState<ListingKind>('offer')
  const [title, setTitle] = useState('')
  const [category, setCategory] = useState<string>(CATEGORIES[0])
  const [tags, setTags] = useState('')
  const [slots, setSlots] = useState<string[]>([])
  const [minutes, setMinutes] = useState(30)
  const [delivery, setDelivery] = useState<DeliveryMode>('either')
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<string[]>([])

  async function submit(ev: FormEvent) {
    ev.preventDefault()
    const v: string[] = []
    if (title.trim().length < 3) v.push('Give it a short title (at least 3 characters).')
    if (slots.length === 0) v.push('Pick at least one time you are usually free.')
    setErrors(v)
    if (v.length) return
    setBusy(true)
    try {
      onCreated(
        await createListing({
          kind,
          title,
          category,
          tags: tags.split(','),
          availabilitySlots: slots,
          sessionMinutes: minutes,
          deliveryMode: delivery,
        }),
      )
    } catch (e) {
      setErrors([(e as Error).message])
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="listing-form" onSubmit={submit} noValidate>
      <div className="form-intro">
        <span className="form-icon" aria-hidden="true">✳</span>
        <div>
          <h3>What would you like to exchange?</h3>
          <p>Keep it specific so the right person can find you.</p>
        </div>
      </div>
      <div className="form-grid">
        <label>
          I'm here to
          <select value={kind} onChange={(e) => setKind(e.target.value as ListingKind)}>
            <option value="offer">Teach a skill</option>
            <option value="request">Learn a skill</option>
          </select>
        </label>
        <label>
          Skill title
          <input
            autoFocus
            value={title}
            maxLength={60}
            placeholder={kind === 'offer' ? 'e.g. Python for beginners' : 'e.g. CV feedback'}
            aria-invalid={errors.length > 0 && title.trim().length < 3}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        <label>
          Category
          <select value={category} onChange={(e) => setCategory(e.target.value)}>
            {CATEGORIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label>
          Tags (comma-separated)
          <input value={tags} placeholder="python, debugging, beginner" onChange={(e) => setTags(e.target.value)} />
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
        <label>
          Format
          <select value={delivery} onChange={(e) => setDelivery(e.target.value as DeliveryMode)}>
            {(Object.keys(DELIVERY_LABELS) as DeliveryMode[]).map((m) => (
              <option key={m} value={m}>
                {DELIVERY_LABELS[m]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <fieldset className="slot-field">
        <legend>When are you usually free?</legend>
        {AVAILABILITY_SLOTS.map((s) => (
          <label key={s.id} className="check-label">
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
      </fieldset>
      {errors.length > 0 && (
        <div className="error-box" role="alert">
          <ul>
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </div>
      )}
      <div className="form-actions">
        <span>Use a broad time window; agree details privately after matching.</span>
        <button className="button button-dark" disabled={busy}>
          {busy ? 'Publishing…' : 'Publish listing'} <span>→</span>
        </button>
      </div>
    </form>
  )
}
