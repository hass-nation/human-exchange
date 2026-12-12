/** Market panels: ticker tape, order book, latest listings and the viewer's positions. */
import { Link } from 'react-router-dom'
import { Avatar, KindBadge, Tags } from '../../components/ui'
import type { Ticker } from '../../lib/market'
import { ago, opportunities, orderBook, positions, ratioText, tape } from '../../lib/market'
import { isConfigured } from '../../lib/supabase'
import type { Listing, Profile } from '../../lib/types'
import { categoryKey, DELIVERY_LABELS, slotsText } from '../../lib/types'
import { plural, SignalBadge, SIGNAL_ICON } from './Widgets'

type Category = string

/** Scrolling strip of every active skill. Pauses on hover; static with reduced motion. */
export function TickerTape({ tickers, onPick }: { tickers: Ticker[]; onPick: (c: Category) => void }) {
  const live = tickers.filter((t) => t.signal !== 'quiet')
  if (!live.length) return null
  const items = (hidden: boolean) =>
    live.map((t) => (
      <button
        key={`${hidden}-${t.category}`}
        className="tape-item"
        onClick={() => onPick(t.category)}
        tabIndex={hidden ? -1 : 0}
        aria-hidden={hidden || undefined}
      >
        <strong>{t.symbol}</strong>
        <span className={`signal-${t.signal}`}>{SIGNAL_ICON[t.signal]}</span>
        <span>
          {plural(t.wants, 'want')} · {plural(t.offers, 'offer')}
        </span>
        <span className="tape-ratio">{ratioText(t)}</span>
      </button>
    ))
  return (
    <div className="ticker-tape" aria-label="Skills ticker">
      <div className="ticker-track">
        {items(false)}
        {items(true)}
      </div>
    </div>
  )
}

export function OrderBook({
  ref,
  ticker,
  listings,
  profiles,
  me,
  sample,
  now,
}: {
  ref: React.Ref<HTMLElement>
  ticker: Ticker
  listings: Listing[]
  profiles: Map<string, Profile>
  me: string | null
  sample?: boolean
  now: number
}) {
  const book = orderBook(listings, ticker.category)
  const side = (title: string, rows: Listing[], kind: 'want' | 'offer') => (
    <div className={`book-side book-${kind}`}>
      <h4>
        <i className={`swatch swatch-${kind}`} aria-hidden="true" /> {title}{' '}
        <span className="hint">({rows.length})</span>
      </h4>
      {rows.length === 0 ? (
        <p className="hint">{kind === 'want' ? 'Nobody is asking yet.' : 'Nobody is teaching this yet.'}</p>
      ) : (
        <ul>
          {rows.slice(0, 6).map((l) => {
            const name = l.ownerId === me ? 'You' : (profiles.get(l.ownerId)?.displayName ?? 'A student')
            return (
              <li key={l.id}>
                <Avatar name={name} size="small" />
                <div>
                  <strong>{l.title}</strong>
                  <span className="hint">
                    {name} · {slotsText(l.availabilitySlots)} · {DELIVERY_LABELS[l.deliveryMode]} ·{' '}
                    {ago(l.createdAt, now)}
                  </span>
                </div>
              </li>
            )
          })}
          {rows.length > 6 && <li className="hint">and {rows.length - 6} more</li>}
        </ul>
      )}
    </div>
  )

  return (
    <section className="panel order-book" ref={ref} aria-labelledby="book-title">
      <p className="eyebrow">Order book</p>
      <h3 id="book-title">
        <span className="symbol">{ticker.symbol}</span> {ticker.label}
      </h3>
      <div className="book-stats">
        <SignalBadge signal={ticker.signal} />
        <span className="hint">
          {ticker.traders} {ticker.traders === 1 ? 'student' : 'students'} · demand {ratioText(ticker)}
        </span>
      </div>
      {ticker.topTags.length > 0 && <Tags tags={ticker.topTags.map((t) => t.tag)} />}
      <div className="book-sides">
        {side('Wants', book.wants, 'want')}
        {side('Offers', book.offers, 'offer')}
      </div>
      <div className="book-actions">
        {sample ? (
          <Link className="button button-dark" to={isConfigured ? '/signin' : '/'}>
            {isConfigured ? 'Sign in to trade skills →' : 'See how a swap works →'}
          </Link>
        ) : (
          <>
            <Link className="button button-dark" to={`/skills?new=offer&category=${encodeURIComponent(ticker.label)}`}>
              Teach {ticker.label.toLowerCase()}
            </Link>
            <Link className="button button-outline" to={`/skills?new=request&category=${encodeURIComponent(ticker.label)}`}>
              Learn it
            </Link>
            <Link className="text-button" to="/matches">
              See my matches
            </Link>
          </>
        )}
      </div>
    </section>
  )
}

export function Tape({
  listings,
  profiles,
  me,
  now,
  onPick,
}: {
  listings: Listing[]
  profiles: Map<string, Profile>
  me: string | null
  now: number
  onPick: (c: Category) => void
}) {
  const items = tape(listings, profiles, 10, me)
  const cat = new Map(listings.map((l) => [l.id, categoryKey(l.category)]))
  return (
    <section className="panel tape" aria-labelledby="tape-title">
      <h3 id="tape-title">Latest listings</h3>
      {items.length === 0 ? (
        <p className="hint">Nothing posted yet.</p>
      ) : (
        <ul>
          {items.map((i) => (
            <li key={i.id}>
              <button onClick={() => onPick(cat.get(i.id)!)}>
                <span className={`side side-${i.side}`}>{i.side === 'want' ? 'WANT' : 'OFFER'}</span>
                <span className="symbol">{i.symbol}</span>
                <span className="tape-title">
                  {i.title} <span className="hint">· {i.who}</span>
                </span>
                <span className="hint tape-time">{ago(i.at, now)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** The viewer's own listings as positions, plus where they are needed most. */
export function Portfolio({
  me,
  listings,
  tickers,
  onPick,
}: {
  me: string
  listings: Listing[]
  tickers: Ticker[]
  onPick: (c: Category) => void
}) {
  const mine = positions(me, listings, tickers)
  const ideas = opportunities(me, listings, tickers)
  return (
    <div className="portfolio">
      <section className="panel" aria-labelledby="pos-title">
        <h3 id="pos-title">Your positions</h3>
        {mine.length === 0 ? (
          <p className="hint">
            You have no active listings. <Link to="/skills?new=offer">Post something you can teach</Link> to
            get on the board.
          </p>
        ) : (
          <ul className="positions">
            {mine.map((p) => (
              <li key={p.listing.id}>
                <button onClick={() => onPick(categoryKey(p.listing.category))}>
                  <KindBadge kind={p.listing.kind} short />
                  <span className="pos-title">
                    <strong>{p.listing.title}</strong>
                    <span className="symbol">{p.ticker.symbol}</span>
                  </span>
                  <span className="pos-count">
                    <strong>{p.counterparties}</strong>{' '}
                    {p.listing.kind === 'offer'
                      ? p.counterparties === 1
                        ? 'student wants this'
                        : 'students want this'
                      : p.counterparties === 1
                        ? 'student can teach this'
                        : 'students can teach this'}
                    {p.closeFits > 0 && <span className="hint"> · {p.closeFits} share your tags</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="panel" aria-labelledby="opp-title">
        <h3 id="opp-title">Where you're needed</h3>
        {ideas.length === 0 ? (
          <p className="hint">No skill is short of teachers right now.</p>
        ) : (
          <ul className="positions">
            {ideas.map((t) => (
              <li key={t.category}>
                <button onClick={() => onPick(t.category)}>
                  <span className="symbol">{t.symbol}</span>
                  <span className="pos-title">
                    <strong>{t.label}</strong>
                  </span>
                  <span className="pos-count">
                    {plural(t.wants, 'want')}, {plural(t.offers, 'offer')}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
