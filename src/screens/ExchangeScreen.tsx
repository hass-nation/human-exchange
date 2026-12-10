import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  Avatar,
  Empty,
  ErrorBox,
  Spinner,
  StatusBadge,
  Tags,
  availabilityText,
  listingSummary,
  useLoad,
  useTitle,
} from '../components/ui'
import type { SkillListing } from '../domain/matching'
import {
  acceptExchange,
  cancelExchange,
  confirmComplete,
  declineExchange,
  getExchange,
  getListings,
  getProfiles,
  listBoard,
  listMessages,
  sendMessage,
  subscribeToMessages,
  type LiveStatus,
} from '../lib/data'
import { useLive } from '../lib/live'
import { useMe } from '../lib/session'
import { returnLeg } from '../lib/suggestions'
import type { Exchange, Listing, Message } from '../lib/types'
import { LIMITS } from '../lib/types'

export default function ExchangeScreen() {
  const { id = '' } = useParams()
  const { userId } = useMe()
  const { version, refresh } = useLive()

  const { data, error, loading, reload } = useLoad(async () => {
    const exchange = await getExchange(id)
    if (!exchange) return null
    const [profiles, stored, board] = await Promise.all([
      getProfiles([exchange.proposerId, exchange.recipientId]),
      getListings([exchange.offerListingId, exchange.requestListingId]),
      listBoard(),
    ])
    const back = returnLeg(exchange, board.listings)
    return {
      exchange,
      profiles,
      offer: stored.get(exchange.offerListingId),
      back: back && { offer: back.offer as Listing, request: back.request as Listing },
    }
  }, [id, version])

  const partnerName = data
    ? (data.profiles.get(data.exchange.proposerId === userId ? data.exchange.recipientId : data.exchange.proposerId)
        ?.displayName ?? 'your partner')
    : ''
  useTitle(data ? `Swap with ${partnerName}` : 'Exchange')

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

  const { exchange: ex, offer, back } = data
  const iProposed = ex.proposerId === userId
  const name = partnerName
  // Stored leg: proposer teaches `offer`. Return leg: recipient teaches `back.offer`.
  const give = iProposed ? offer : back?.offer
  const get = iProposed ? back?.offer : offer
  const chatOpen = ex.status === 'accepted' || ex.status === 'completed'
  const changed = () => {
    void reload()
    refresh()
  }

  return (
    <section className="exchange">
      <Link to="/exchanges" className="text-button back">
        ← All exchanges
      </Link>
      <div className="exchange-head">
        <Avatar name={name} size="large" />
        <div>
          <p className="eyebrow">{iProposed ? 'You proposed this swap' : `${name} proposed this swap`}</p>
          <h2>Swap with {name}</h2>
        </div>
        <StatusBadge status={ex.status} />
      </div>

      <Timeline ex={ex} />

      <div className="swap-legs exchange-legs">
        <LegCard label="YOU GIVE" listing={give} missing={`Agree in chat what you teach ${name}.`} />
        <span className="swap-arrow" aria-hidden="true">⇄</span>
        <LegCard label="YOU GET" listing={get} missing={`Agree in chat what ${name} teaches you.`} />
      </div>

      <Actions ex={ex} userId={userId} name={name} onChanged={changed} />

      {chatOpen ? (
        <Chat exchangeId={ex.id} userId={userId} name={name} readOnly={ex.status !== 'accepted'} />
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
    {
      label:
        ex.status === 'accepted' && (ex.proposerCompleted || ex.recipientCompleted)
          ? 'Completed (1 of 2 confirmed)'
          : 'Completed',
      done: ex.status === 'completed',
    },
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

function LegCard({
  label,
  listing,
  missing,
}: {
  label: string
  listing: SkillListing | Listing | undefined | null
  missing: string
}) {
  const full = listing && 'sessionMinutes' in listing ? (listing as Listing) : null
  return (
    <div className="swap-leg">
      <span className="leg-label">{label}</span>
      {listing ? (
        <>
          <strong>{listing.title}</strong>
          {full && <span>{listingSummary(full)}</span>}
          {full && <span>{availabilityText(full)}</span>}
          <Tags tags={listing.tags} />
        </>
      ) : (
        <span>{missing}</span>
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
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const iProposed = ex.proposerId === userId
  const mine = iProposed ? ex.proposerCompleted : ex.recipientCompleted
  const theirs = iProposed ? ex.recipientCompleted : ex.proposerCompleted

  async function run(label: string, fn: () => Promise<unknown>) {
    setBusy(label)
    setError(null)
    try {
      await fn()
      onChanged()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(null)
    }
  }

  const btn = (label: string, kind: 'dark' | 'outline', fn: () => Promise<unknown>, text: string, disabled = false) => (
    <button
      className={`button button-${kind}`}
      disabled={Boolean(busy) || disabled}
      onClick={() => run(label, fn)}
    >
      {busy === label ? 'Working…' : text}
    </button>
  )

  let body: ReactNode = null
  if (ex.status === 'proposed' && !iProposed) {
    body = (
      <>
        <p>
          <strong>{name}</strong> proposed this swap. Accepting opens a private chat to arrange it.
        </p>
        <div className="match-actions">
          {btn('decline', 'outline', () => declineExchange(ex.id), 'Decline')}
          {btn('accept', 'dark', () => acceptExchange(ex.id), 'Accept swap')}
        </div>
      </>
    )
  } else if (ex.status === 'proposed') {
    body = (
      <>
        <p>Waiting for {name} to accept. You’ll see it here the moment they do.</p>
        <div className="match-actions">
          {btn('cancel', 'outline', () => cancelExchange(ex.id), 'Withdraw proposal')}
        </div>
      </>
    )
  } else if (ex.status === 'accepted') {
    body = (
      <>
        <p>
          {mine
            ? `You’ve confirmed. Waiting for ${name} to confirm too.`
            : theirs
              ? `${name} confirmed the sessions happened. Confirm to complete the exchange.`
              : 'Once both sessions have happened, you each confirm to complete the exchange.'}
        </p>
        <div className="match-actions">
          {btn('cancel', 'outline', () => cancelExchange(ex.id), 'Cancel exchange')}
          {btn('confirm', 'dark', () => confirmComplete(ex.id), mine ? 'Confirmed ✓' : 'Confirm completed', mine)}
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

const QUICK_REPLIES = [
  'Hi! When suits you for a first session?',
  'Does a weekday evening work?',
  'Remote is fine for me. Shall I send a link?',
]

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
  const [status, setStatus] = useState<LiveStatus>('connecting')
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState<string | null>(null)
  const logRef = useRef<HTMLDivElement>(null)

  const add = (m: Message) =>
    setMessages((prev) => (prev?.some((x) => x.id === m.id) ? prev : [...(prev ?? []), m]))

  useEffect(() => {
    let alive = true
    // Subscribe first, then load history, so nothing sent in between is missed.
    const unsub = subscribeToMessages(exchangeId, add, (s) => alive && setStatus(s))
    listMessages(exchangeId)
      .then((ms) => alive && setMessages((prev) => mergeById(ms, prev ?? [])))
      .catch((e: Error) => alive && setLoadError(e.message))
    return () => {
      alive = false
      unsub()
    }
  }, [exchangeId])

  useEffect(() => {
    const el = logRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages?.length])

  async function send(text: string) {
    setSending(true)
    setSendError(null)
    try {
      add(await sendMessage(exchangeId, text))
      setDraft('')
    } catch (err) {
      // Keep the draft so nothing typed is lost.
      setSendError((err as Error).message)
    } finally {
      setSending(false)
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    void send(draft)
  }

  return (
    <div className="panel chat">
      <div className="chat-head">
        <h3>Private chat</h3>
        <span className={`live-pill live-${status}`}>
          {status === 'live' ? 'Live' : status === 'connecting' ? 'Connecting…' : 'Reconnecting…'}
        </span>
        <span className="hint">Only you and {name} can see these messages.</span>
      </div>
      <div className="chat-log" ref={logRef} aria-live="polite">
        {loadError && <ErrorBox message={loadError} />}
        {!messages && !loadError && <Spinner label="Loading messages…" />}
        {messages?.length === 0 && <p className="muted">No messages yet. Say hello and suggest a time.</p>}
        {messages?.map((m) => (
          <div key={m.id} className={`bubble ${m.senderId === userId ? 'mine' : 'theirs'}`}>
            <span className="sr-only">{m.senderId === userId ? 'You' : name}: </span>
            {m.body}
            <time dateTime={m.createdAt}>
              {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </time>
          </div>
        ))}
      </div>
      {readOnly ? (
        <p className="hint">This swap is complete, so the chat is read-only.</p>
      ) : (
        <>
          {messages?.length === 0 && (
            <div className="quick-replies" aria-label="Quick replies">
              {QUICK_REPLIES.map((q) => (
                <button key={q} type="button" className="pill" disabled={sending} onClick={() => setDraft(q)}>
                  {q}
                </button>
              ))}
            </div>
          )}
          <form className="chat-form" onSubmit={submit}>
            <label className="sr-only" htmlFor="chat-input">
              Message {name}
            </label>
            <input
              id="chat-input"
              value={draft}
              maxLength={LIMITS.message}
              placeholder={`Message ${name}`}
              autoComplete="off"
              onChange={(e) => setDraft(e.target.value)}
            />
            <button className="button button-dark" disabled={sending || !draft.trim()}>
              {sending ? 'Sending…' : 'Send'}
            </button>
          </form>
          {draft.length > LIMITS.message - 200 && (
            <p className="hint">{LIMITS.message - draft.length} characters left</p>
          )}
        </>
      )}
      {sendError && <ErrorBox message={sendError} />}
    </div>
  )
}

function mergeById(a: Message[], b: Message[]): Message[] {
  const map = new Map([...a, ...b].map((m) => [m.id, m]))
  return [...map.values()].sort((x, y) => x.createdAt.localeCompare(y.createdAt))
}
