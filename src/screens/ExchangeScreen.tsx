import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Avatar, Empty, ErrorBox, Spinner, StatusBadge, Tags, listingSummary, slotsShort, useLoad } from '../components/ui'
import {
  acceptExchange,
  cancelExchange,
  confirmComplete,
  declineExchange,
  getExchange,
  getListings,
  getProfiles,
  listMessages,
  sendMessage,
  subscribeToExchanges,
  subscribeToMessages,
} from '../lib/data'
import { useMe } from '../lib/session'
import type { Exchange, Listing, Message } from '../lib/types'
import { MESSAGE_MAX } from '../lib/types'

export default function ExchangeScreen() {
  const { id = '' } = useParams()
  const { userId } = useMe()

  const { data, error, loading, reload } = useLoad(async () => {
    const exchange = await getExchange(id)
    if (!exchange) return null
    const [profiles, listings] = await Promise.all([
      getProfiles([exchange.proposerId, exchange.recipientId]),
      getListings([
        exchange.proposerOfferListingId,
        exchange.proposerRequestListingId,
        exchange.recipientOfferListingId,
        exchange.recipientRequestListingId,
      ]),
    ])
    return { exchange, profiles, listings }
  }, [id])

  // Status changes by the other participant show up without a refresh.
  useEffect(() => subscribeToExchanges(() => void reload()), [reload])

  if (loading) return <Spinner />
  if (error) return <ErrorBox message={error} onRetry={reload} />
  if (!data) {
    // RLS hides exchanges you're not part of, so "missing" and "not yours" look the same.
    return (
      <Empty icon="⌕" title="Exchange not found">
        <p>It may not exist, or you're not one of its two participants.</p>
        <Link className="button button-outline" to="/exchanges">
          Back to exchanges
        </Link>
      </Empty>
    )
  }

  const { exchange: ex, profiles, listings } = data
  const iProposed = ex.proposerId === userId
  const partner = profiles.get(iProposed ? ex.recipientId : ex.proposerId)
  const name = partner?.displayName ?? 'Your partner'
  const myTeach = listings.get(iProposed ? ex.proposerOfferListingId : ex.recipientOfferListingId)
  const theirTeach = listings.get(iProposed ? ex.recipientOfferListingId : ex.proposerOfferListingId)
  const chatOpen = ex.status === 'accepted' || ex.status === 'completed'

  return (
    <section className="exchange">
      <Link to="/exchanges" className="text-button back">
        ← All exchanges
      </Link>
      <div className="exchange-head">
        <Avatar name={name} size="large" />
        <div>
          <p className="eyebrow">Reciprocal exchange</p>
          <h2>Swap with {name}</h2>
        </div>
        <StatusBadge status={ex.status} />
      </div>

      <Timeline ex={ex} />

      <div className="swap-legs exchange-legs">
        <LegCard label="YOU GIVE" listing={myTeach} />
        <span className="swap-arrow" aria-hidden="true">⇄</span>
        <LegCard label="YOU GET" listing={theirTeach} />
      </div>

      <Actions ex={ex} userId={userId} name={name} onChanged={reload} />

      {chatOpen ? (
        <Chat exchangeId={ex.id} userId={userId} name={name} readOnly={ex.status === 'completed'} />
      ) : (
        <p className="matching-note">
          {ex.status === 'proposed'
            ? 'Private chat opens once the proposal is accepted.'
            : 'This exchange is closed.'}
        </p>
      )}
    </section>
  )
}

function Timeline({ ex }: { ex: Exchange }) {
  const steps = [
    { label: 'Proposed', done: true },
    { label: 'Accepted', done: ex.status === 'accepted' || ex.status === 'completed' },
    { label: 'Completed', done: ex.status === 'completed' },
  ]
  if (ex.status === 'declined' || ex.status === 'cancelled') {
    steps.splice(1, 2, { label: ex.status === 'declined' ? 'Declined' : 'Cancelled', done: true })
  }
  return (
    <ol className="timeline">
      {steps.map((s) => (
        <li key={s.label} className={s.done ? 'done' : ''}>
          {s.label}
        </li>
      ))}
    </ol>
  )
}

function LegCard({ label, listing }: { label: string; listing: Listing | undefined }) {
  return (
    <div className="swap-leg">
      <span className="leg-label">{label}</span>
      {listing ? (
        <>
          <strong>{listing.title}</strong>
          <span>{listingSummary(listing)}</span>
          <span>{slotsShort(listing.availabilitySlots)}</span>
          <Tags tags={listing.tags} />
        </>
      ) : (
        <span>Listing unavailable</span>
      )}
    </div>
  )
}

function Actions({
  ex,
  userId,
  name,
  onChanged,
}: {
  ex: Exchange
  userId: string
  name: string
  onChanged: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const iProposed = ex.proposerId === userId
  const myConfirm = iProposed ? ex.proposerConfirmedAt : ex.recipientConfirmedAt
  const theirConfirm = iProposed ? ex.recipientConfirmedAt : ex.proposerConfirmedAt

  async function run(fn: () => Promise<unknown>) {
    setBusy(true)
    setError(null)
    try {
      await fn()
      onChanged()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  let body: ReactNode = null
  if (ex.status === 'proposed' && !iProposed) {
    body = (
      <>
        <p>
          <strong>{name}</strong> proposed this swap. Accepting opens a private chat to arrange it.
        </p>
        <div className="match-actions">
          <button className="button button-outline" disabled={busy} onClick={() => run(() => declineExchange(ex.id))}>
            Decline
          </button>
          <button className="button button-dark" disabled={busy} onClick={() => run(() => acceptExchange(ex.id))}>
            Accept swap
          </button>
        </div>
      </>
    )
  } else if (ex.status === 'proposed') {
    body = (
      <>
        <p>Waiting for {name} to accept.</p>
        <div className="match-actions">
          <button className="button button-outline" disabled={busy} onClick={() => run(() => cancelExchange(ex.id))}>
            Withdraw proposal
          </button>
        </div>
      </>
    )
  } else if (ex.status === 'accepted') {
    body = (
      <>
        <p>
          {myConfirm
            ? `You've confirmed. Waiting for ${name} to confirm too.`
            : theirConfirm
              ? `${name} has confirmed the sessions happened. Confirm to complete the exchange.`
              : 'Once both sessions have happened, you each confirm to complete the exchange.'}
        </p>
        <div className="match-actions">
          <button className="button button-outline" disabled={busy} onClick={() => run(() => cancelExchange(ex.id))}>
            Cancel exchange
          </button>
          <button
            className="button button-dark"
            disabled={busy || Boolean(myConfirm)}
            onClick={() => run(() => confirmComplete(ex))}
          >
            {myConfirm ? 'Confirmed ✓' : 'Confirm completed'}
          </button>
        </div>
      </>
    )
  } else if (ex.status === 'completed') {
    body = <p className="done-note">✓ Both of you confirmed this exchange was completed.</p>
  }

  if (!body) return null
  return (
    <div className="panel action-card">
      {body}
      {error && <ErrorBox message={error} />}
    </div>
  )
}

function Chat({
  exchangeId,
  userId,
  name,
  readOnly,
}: {
  exchangeId: string
  userId: string
  name: string
  readOnly: boolean
}) {
  const [messages, setMessages] = useState<Message[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState<string | null>(null)
  const endRef = useRef<HTMLDivElement>(null)

  const add = (m: Message) =>
    setMessages((prev) => (prev?.some((x) => x.id === m.id) ? prev : [...(prev ?? []), m]))

  useEffect(() => {
    let alive = true
    listMessages(exchangeId)
      .then((ms) => alive && setMessages((prev) => mergeById(ms, prev ?? [])))
      .catch((e: Error) => alive && setLoadError(e.message))
    const unsub = subscribeToMessages(exchangeId, add)
    return () => {
      alive = false
      unsub()
    }
  }, [exchangeId])

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' })
  }, [messages?.length])

  async function submit(e: FormEvent) {
    e.preventDefault()
    setSending(true)
    setSendError(null)
    try {
      add(await sendMessage(exchangeId, draft))
      setDraft('')
    } catch (err) {
      setSendError((err as Error).message)
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="panel chat">
      <div className="chat-head">
        <h3>Private chat</h3>
        <span className="hint">Only you and {name} can see these messages.</span>
      </div>
      <div className="chat-log" aria-live="polite">
        {loadError && <ErrorBox message={loadError} />}
        {!messages && !loadError && <Spinner label="Loading messages…" />}
        {messages?.length === 0 && (
          <p className="muted">Say hi and suggest a time for your first session.</p>
        )}
        {messages?.map((m) => (
          <div key={m.id} className={`bubble ${m.senderId === userId ? 'mine' : 'theirs'}`}>
            <span className="sr-only">{m.senderId === userId ? 'You' : name}: </span>
            {m.body}
            <time dateTime={m.createdAt}>
              {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </time>
          </div>
        ))}
        <div ref={endRef} />
      </div>
      {!readOnly && (
        <form className="chat-form" onSubmit={submit}>
          <label className="sr-only" htmlFor="chat-input">
            Message {name}
          </label>
          <input
            id="chat-input"
            value={draft}
            maxLength={MESSAGE_MAX}
            placeholder={`Message ${name}`}
            autoComplete="off"
            onChange={(e) => setDraft(e.target.value)}
          />
          <button className="button button-dark" disabled={sending || !draft.trim()}>
            Send
          </button>
        </form>
      )}
      {sendError && <ErrorBox message={sendError} />}
    </div>
  )
}

function mergeById(a: Message[], b: Message[]): Message[] {
  const map = new Map([...a, ...b].map((m) => [m.id, m]))
  return [...map.values()].sort((x, y) => x.createdAt.localeCompare(y.createdAt))
}
