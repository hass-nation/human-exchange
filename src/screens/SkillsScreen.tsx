import { useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  Empty,
  ErrorBox,
  KindBadge,
  Notice,
  SectionHeading,
  Skeleton,
  Tags,
  availabilityText,
  listingSummary,
  useLoad,
  useTitle,
} from '../components/ui'
import { createListing, listMyListings, normalizeTags, setListingStatus } from '../lib/data'
import { demoScriptFor } from '../lib/demo'
import { useLive } from '../lib/live'
import { useSession } from '../lib/session'
import type { Category, DeliveryMode, Listing, ListingKind } from '../lib/types'
import { AVAILABILITY, CATEGORIES, DELIVERY_LABELS, LIMITS, SESSION_LENGTHS, categoryLabel } from '../lib/types'

export default function SkillsScreen() {
  useTitle('My listings')
  const { session } = useSession()
  const { refresh } = useLive()
  const [params, setParams] = useSearchParams()
  const { data, error, loading, reload } = useLoad(listMyListings, [])
  const requested = params.get('new')
  const requestedCategory = params.get('category')?.trim().slice(0, LIMITS.category) || undefined
  const [formKind, setFormKind] = useState<ListingKind | null>(
    requested === 'offer' || requested === 'request' ? requested : null,
  )
  const [notice, setNotice] = useState<string | null>(null)
  const [demoBusy, setDemoBusy] = useState(false)
  const [demoError, setDemoError] = useState<string | null>(null)

  const script = demoScriptFor(session?.user.email)
  const hasOffer = data?.some((l) => l.kind === 'offer' && l.status === 'active')
  const hasRequest = data?.some((l) => l.kind === 'request' && l.status === 'active')

  function closeForm() {
    setFormKind(null)
    if (params.has('new')) setParams({}, { replace: true })
  }

  async function loadDemo() {
    if (!script) return
    setDemoBusy(true)
    setDemoError(null)
    try {
      for (const l of script) await createListing(l)
      setNotice('Sample listings posted.')
      await reload()
      refresh()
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
          <button
            className="button button-dark"
            onClick={() => (formKind ? closeForm() : setFormKind('offer'))}
          >
            {formKind ? 'Close form' : '＋ Add a skill'}
          </button>
        }
      />

      {notice && (
        <Notice onDismiss={() => setNotice(null)}>
          {notice}{' '}
          {hasOffer && hasRequest ? (
            <Link to="/matches">See your matches →</Link>
          ) : (
            'Add both an offer and a request to get matches.'
          )}
        </Notice>
      )}

      {formKind && (
        <ListingForm
          key={formKind}
          initialKind={formKind}
          initialCategory={requestedCategory}
          onCreated={(l) => {
            closeForm()
            setNotice(`“${l.title}” is live on the board.`)
            void reload()
            refresh()
          }}
        />
      )}

      {loading && <Skeleton count={2} variant="row" />}
      {error && <ErrorBox message={error} onRetry={reload} />}

      {data && data.length > 0 && (
        <>
          {!(hasOffer && hasRequest) && (
            <p className="matching-note left">
              Matches need at least one live <strong>offer</strong> and one live{' '}
              <strong>request</strong>.{' '}
              <button
                className="text-button inline"
                onClick={() => setFormKind(hasOffer ? 'request' : 'offer')}
              >
                Add {hasOffer ? 'a request' : 'an offer'} →
              </button>
            </p>
          )}
          <div className="my-listings">
            {data.map((l) => (
              <MyListing
                key={l.id}
                listing={l}
                onChange={() => {
                  void reload()
                  refresh()
                }}
              />
            ))}
          </div>
        </>
      )}

      {data && data.length === 0 && !formKind && (
        <Empty compact title="Your skills make this work">
          <p>Post an offer and a request to unlock reciprocal matches.</p>
          <button className="button button-dark" onClick={() => setFormKind('offer')}>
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
    <article className={live ? 'my-listing' : 'my-listing is-paused'}>
      <KindBadge kind={listing.kind} short />
      <div className="my-listing-main">
        <h3>{listing.title}</h3>
        <p>
          {listingSummary(listing)} · {availabilityText(listing)}
        </p>
        <Tags tags={listing.tags} />
        {error && <ErrorBox message={error} />}
      </div>
      <span className={live ? 'status active-status' : 'status paused-status'}>
        {live ? 'Live' : 'Paused'}
      </span>
      <button className="text-button" onClick={toggle} disabled={busy}>
        {busy ? '…' : live ? 'Pause' : 'Reactivate'}
      </button>
    </article>
  )
}

export function validateListing(v: { title: string; tags: string[]; slots?: string[] }): string[] {
  const e: string[] = []
  if (v.slots && v.slots.length === 0) e.push('Pick at least one time you are usually free.')
  const title = v.title.trim()
  if (title.length < LIMITS.titleMin) e.push(`Give it a short title (at least ${LIMITS.titleMin} characters).`)
  if (title.length > LIMITS.title) e.push(`Keep the title under ${LIMITS.title} characters.`)
  const tags = normalizeTags(v.tags)
  if (tags.length > LIMITS.tags) e.push(`Use at most ${LIMITS.tags} tags.`)
  if (tags.some((t) => t.length > LIMITS.tag)) e.push(`Each tag must be ${LIMITS.tag} characters or fewer.`)
  return e
}

function ListingForm({
  initialKind,
  initialCategory,
  onCreated,
}: {
  initialKind: ListingKind
  initialCategory?: Category
  onCreated: (l: Listing) => void
}) {
  const [kind, setKind] = useState<ListingKind>(initialKind)
  const [title, setTitle] = useState('')
  const [category, setCategory] = useState<Category>(categoryLabel(initialCategory ?? 'Programming'))
  const categoryOptions: string[] = CATEGORIES.includes(category as (typeof CATEGORIES)[number])
    ? [...CATEGORIES]
    : [category, ...CATEGORIES]
  const [tags, setTags] = useState('')
  const [slots, setSlots] = useState<string[]>(['weekday-evening'])
  const [minutes, setMinutes] = useState(45)
  const [delivery, setDelivery] = useState<DeliveryMode>('either')
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<string[]>([])

  const tagList = tags.split(',')
  const tagCount = normalizeTags(tagList).length

  async function submit(ev: FormEvent) {
    ev.preventDefault()
    const v = validateListing({ title, tags: tagList, slots })
    setErrors(v)
    if (v.length) return
    setBusy(true)
    try {
      onCreated(
        await createListing({
          kind,
          title,
          category,
          tags: tagList,
          availabilitySlots: slots,
          sessionMinutes: minutes,
          deliveryMode: delivery,
        }),
      )
    } catch (e) {
      // Keep the form filled so nothing typed is lost.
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
      <div className="filter-pills kind-switch" role="radiogroup" aria-label="Listing type">
        {(['offer', 'request'] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={kind === k}
            className={kind === k ? 'pill selected' : 'pill'}
            onClick={() => setKind(k)}
          >
            {k === 'offer' ? 'I can teach' : 'I want to learn'}
          </button>
        ))}
      </div>
      <div className="form-grid">
        <label>
          Skill title
          <input
            autoFocus
            value={title}
            maxLength={LIMITS.title}
            placeholder={kind === 'offer' ? 'e.g. Python for beginners' : 'e.g. CV feedback'}
            aria-invalid={errors.length > 0 && title.trim().length < LIMITS.titleMin}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        <label>
          Category
          <select value={category} onChange={(e) => setCategory(e.target.value as Category)}>
            {categoryOptions.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        <label>
          Tags ({tagCount}/{LIMITS.tags}, comma-separated)
          <input
            value={tags}
            placeholder="python, debugging, beginner"
            aria-invalid={tagCount > LIMITS.tags}
            onChange={(e) => setTags(e.target.value)}
          />
        </label>
        <div className="form-pair">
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
      </div>
      <fieldset className="slot-field">
        <legend>When are you usually free? Pick all that apply.</legend>
        {AVAILABILITY.map((a) => {
          const on = slots.includes(a.id)
          return (
            <label key={a.id} className={on ? 'slot-pill selected' : 'slot-pill'}>
              <input
                type="checkbox"
                name="availability"
                checked={on}
                onChange={() => setSlots(on ? slots.filter((x) => x !== a.id) : [...slots, a.id])}
              />
              {a.label}
            </label>
          )
        })}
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
