import { useMemo, useState, type FormEvent } from 'react'
import { findReciprocalMatches } from './lib/match'
import { DEMO_ACCOUNTS, DEMO_SCRIPT, SEED_LISTINGS, SEED_PROFILES } from './services/seed'
import {
  AVAILABILITY_SLOTS,
  CATEGORIES,
  CATEGORY_LABELS,
  DELIVERY_LABELS,
  SLOT_LABELS,
  type AvailabilitySlot,
  type Category,
  type DeliveryMode,
  type Listing,
  type ListingKind,
} from './types'

type View = 'discover' | 'matches' | 'listings'

const initialListings = SEED_LISTINGS
const initials = (name: string) => name.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase()

export default function App() {
  const [accountId, setAccountId] = useState<string>(DEMO_ACCOUNTS[0].user_id)
  const [view, setView] = useState<View>('discover')
  const [listings, setListings] = useState<Listing[]>(initialListings)
  const [category, setCategory] = useState<Category | 'all'>('all')
  const [kind, setKind] = useState<ListingKind | 'all'>('all')
  const [showForm, setShowForm] = useState(false)
  const [notice, setNotice] = useState('')
  const me = SEED_PROFILES.find((profile) => profile.id === accountId)!
  const myListings = listings.filter((listing) => listing.owner_id === accountId)
  const matches = useMemo(
    () => findReciprocalMatches(accountId, listings, SEED_PROFILES),
    [accountId, listings],
  )
  const discovered = listings.filter((listing) => {
    if (listing.owner_id === accountId || listing.status !== 'active') return false
    if (category !== 'all' && listing.category !== category) return false
    if (kind !== 'all' && listing.kind !== kind) return false
    return true
  })
  const other = (id: string) => SEED_PROFILES.find((profile) => profile.id === id)

  function loadDemo() {
    const presets = DEMO_SCRIPT[accountId] ?? []
    if (!presets.length) {
      setNotice('This demo profile has no starter listings yet.')
      return
    }
    const additions = presets.map((item, index): Listing => ({
      ...item,
      id: `demo-${accountId}-${Date.now()}-${index}`,
      owner_id: accountId,
      status: 'active',
      created_at: new Date().toISOString(),
    }))
    setListings((current) => [...current, ...additions])
    setNotice('Two sample listings added. Your reciprocal matches are ready.')
    setView('matches')
  }

  function createListing(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const title = String(form.get('title') ?? '').trim()
    const tags = String(form.get('tags') ?? '').split(',').map((tag) => tag.trim()).filter(Boolean)
    const slots = form.getAll('availability').map(String) as AvailabilitySlot[]
    if (!title || slots.length === 0) {
      setNotice('Add a title and at least one time slot.')
      return
    }
    const next: Listing = {
      id: `local-${Date.now()}`,
      owner_id: accountId,
      kind: String(form.get('kind')) as ListingKind,
      title,
      category: String(form.get('category')) as Category,
      tags,
      availability: slots,
      session_minutes: Number(form.get('duration')),
      delivery_mode: String(form.get('delivery')) as DeliveryMode,
      status: 'active',
      created_at: new Date().toISOString(),
    }
    setListings((current) => [next, ...current])
    setShowForm(false)
    setNotice('Your listing is live in this demo.')
    event.currentTarget.reset()
  }

  function toggleStatus(listing: Listing) {
    setListings((current) => current.map((item) =>
      item.id === listing.id ? { ...item, status: item.status === 'active' ? 'paused' : 'active' } : item,
    ))
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="#" onClick={() => setView('discover')} aria-label="Human Exchange home">
          <span className="brand-mark">h</span>
          <span>human<span className="brand-light">exchange</span></span>
        </a>
        <nav className="main-nav" aria-label="Main navigation">
          <button className={view === 'discover' ? 'nav-link active' : 'nav-link'} onClick={() => setView('discover')}>Discover</button>
          <button className={view === 'matches' ? 'nav-link active' : 'nav-link'} onClick={() => setView('matches')}>Matches <span className="nav-count">{matches.length}</span></button>
          <button className={view === 'listings' ? 'nav-link active' : 'nav-link'} onClick={() => setView('listings')}>My listings</button>
        </nav>
        <label className="account-select">
          <span className="avatar avatar-small">{initials(me.display_name)}</span>
          <select aria-label="Choose demo account" value={accountId} onChange={(event) => { setAccountId(event.target.value); setNotice('') }}>
            {DEMO_ACCOUNTS.map((account) => <option key={account.user_id} value={account.user_id}>{account.label}</option>)}
          </select>
          <span className="chevron">⌄</span>
        </label>
      </header>

      <main className="page">
        <section className="welcome">
          <div>
            <p className="eyebrow">A campus community built on give and take</p>
            <h1>Trade what you know.<br /><span>Learn what you don’t.</span></h1>
            <p className="welcome-copy">Share a skill, find someone to learn from, and make the exchange fair for both of you.</p>
            <button className="button button-dark" onClick={() => { setShowForm(true); setView('listings') }}>＋ Post a skill</button>
          </div>
          <div className="welcome-art" aria-hidden="true">
            <div className="orbit orbit-one" /><div className="orbit orbit-two" />
            <div className="art-card art-card-top"><span className="art-icon">✳</span><span>teach a little</span></div>
            <div className="art-swap">↗<br /><span>↙</span></div>
            <div className="art-card art-card-bottom"><span className="art-icon">✦</span><span>learn a lot</span></div>
          </div>
        </section>

        <section className="stats-row" aria-label="Community overview">
          <div><strong>{SEED_PROFILES.length}</strong><span>students in the demo</span></div>
          <div><strong>{listings.filter((item) => item.status === 'active').length}</strong><span>skills on the board</span></div>
          <div><strong>{matches.length}</strong><span>reciprocal matches for you</span></div>
          <div className="trust-note"><span className="trust-icon">◎</span><span>Only broad campus areas. Never share an address.</span></div>
        </section>

        {notice && <div className="notice" role="status"><span>{notice}</span><button onClick={() => setNotice('')} aria-label="Dismiss">×</button></div>}

        {view === 'discover' && <>
          <div className="section-heading">
            <div><p className="eyebrow">Find your next exchange</p><h2>Skills on the board</h2></div>
            <span className="result-count">{discovered.length} listings</span>
          </div>
          <div className="filters">
            <label className="filter-select"><span>Category</span><select value={category} onChange={(event) => setCategory(event.target.value as Category | 'all')}><option value="all">All skills</option>{CATEGORIES.map((item) => <option key={item} value={item}>{CATEGORY_LABELS[item]}</option>)}</select></label>
            <div className="filter-pills" aria-label="Listing type">
              {(['all', 'offer', 'request'] as const).map((item) => <button key={item} className={kind === item ? 'pill selected' : 'pill'} onClick={() => setKind(item)}>{item === 'all' ? 'All' : item === 'offer' ? 'Offers' : 'Requests'}</button>)}
            </div>
            <button className="text-button" onClick={() => { setCategory('all'); setKind('all') }}>Reset filters</button>
          </div>
          {discovered.length ? <div className="listing-grid">{discovered.map((listing) => {
            const owner = other(listing.owner_id)
            if (!owner) return null
            return <article className="listing-card" key={listing.id}>
              <div className="card-topline"><span className={listing.kind === 'offer' ? 'type-badge offer' : 'type-badge request'}>{listing.kind === 'offer' ? 'Can teach' : 'Wants to learn'}</span><span className="category-label">{CATEGORY_LABELS[listing.category]}</span></div>
              <h3>{listing.title}</h3>
              <div className="tag-row">{listing.tags.map((tag) => <span className="tag" key={tag}>#{tag}</span>)}</div>
              <div className="card-meta"><span>◷ {listing.session_minutes} min</span><span>◎ {DELIVERY_LABELS[listing.delivery_mode]}</span></div>
              <div className="card-bottom"><div className="person"><span className="avatar">{initials(owner.display_name)}</span><span><strong>{owner.display_name}</strong><small>{owner.campus_label ?? 'Campus details private'}</small></span></div><span className="availability">{listing.availability.map((slot) => SLOT_LABELS[slot].replace('Weekday ', '')).join(' · ')}</span></div>
            </article>
          })}</div> : <div className="empty-state"><span className="empty-icon">⌕</span><h3>No listings match those filters</h3><p>Try another category or clear the filters.</p><button className="button button-outline" onClick={() => { setCategory('all'); setKind('all') }}>Show everything</button></div>}
        </>}

        {view === 'matches' && <>
          <div className="section-heading"><div><p className="eyebrow">Fair swaps, made simple</p><h2>Your reciprocal matches</h2></div><span className="result-count">{matches.length} found</span></div>
          {matches.length ? <div className="matches-list">{matches.map((match) => <article className="match-card" key={match.key}>
            <div className="match-person"><span className="avatar avatar-large">{initials(match.partner.display_name)}</span><div><h3>{match.partner.display_name}</h3><p>{match.partner.campus_label ?? 'Campus details private'} · {match.partner.remote_preference === 'either' ? 'Flexible' : DELIVERY_LABELS[match.partner.remote_preference]}</p></div><span className="match-score">Strong fit <b>{match.score}</b></span></div>
            <div className="swap-legs"><div className="swap-leg"><span className="leg-label">YOU GIVE</span><strong>{match.give.offer.title}</strong><span>for their {match.give.request.title}</span></div><span className="swap-arrow">⇄</span><div className="swap-leg"><span className="leg-label">YOU GET</span><strong>{match.receive.offer.title}</strong><span>for your {match.receive.request.title}</span></div></div>
            <div className="match-reasons">{match.reasons.map((reason) => <span key={reason}>✓ {reason}</span>)}</div>
            <button className="button button-dark" onClick={() => setNotice(`Exchange request for ${match.partner.display_name} is ready to connect when messaging is enabled.`)}>Propose this exchange <span>→</span></button>
          </article>)}</div> : <div className="empty-state"><span className="empty-icon">↗</span><h3>A fair match starts with two skills</h3><p>Add one thing you can teach and one thing you want to learn. We’ll find students whose swap fits both ways.</p><button className="button button-dark" onClick={loadDemo}>Try the two-minute demo <span>→</span></button><button className="text-button" onClick={() => { setView('listings'); setShowForm(true) }}>Or post your own skills</button></div>}
          <p className="matching-note">Matches require a fit in both directions, a shared time, and compatible session formats.</p>
        </>}

        {view === 'listings' && <>
          <div className="section-heading"><div><p className="eyebrow">Your contribution to the community</p><h2>My listings</h2></div><button className="button button-dark" onClick={() => setShowForm(!showForm)}>{showForm ? 'Close form' : '＋ Add a skill'}</button></div>
          {showForm && <form className="listing-form" onSubmit={createListing}>
            <div className="form-intro"><span className="form-icon">✳</span><div><h3>What would you like to exchange?</h3><p>Keep it specific so the right person can find you.</p></div></div>
            <div className="form-grid">
              <label>I'm here to<select name="kind"><option value="offer">Teach a skill</option><option value="request">Learn a skill</option></select></label>
              <label>Skill title<input name="title" placeholder="e.g. Python for beginners" maxLength={80} required /></label>
              <label>Category<select name="category">{CATEGORIES.map((item) => <option key={item} value={item}>{CATEGORY_LABELS[item]}</option>)}</select></label>
              <label>Tags<input name="tags" placeholder="python, debugging, beginner" /></label>
              <label>Session length<select name="duration"><option value="30">30 minutes</option><option value="45">45 minutes</option><option value="60">60 minutes</option></select></label>
              <label>Format<select name="delivery"><option value="either">Remote or in person</option><option value="remote">Remote</option><option value="in_person">In person</option></select></label>
            </div>
            <fieldset className="slot-field"><legend>When are you usually free?</legend>{AVAILABILITY_SLOTS.map((slot) => <label key={slot} className="check-label"><input type="checkbox" name="availability" value={slot} />{SLOT_LABELS[slot]}</label>)}</fieldset>
            <div className="form-actions"><span>Use a broad time window; agree details privately after matching.</span><button className="button button-dark" type="submit">Publish listing →</button></div>
          </form>}
          {myListings.length ? <div className="my-listings">{myListings.map((listing) => <article className="my-listing" key={listing.id}><span className={listing.kind === 'offer' ? 'type-badge offer' : 'type-badge request'}>{listing.kind === 'offer' ? 'Offer' : 'Request'}</span><div className="my-listing-main"><h3>{listing.title}</h3><p>{CATEGORY_LABELS[listing.category]} · {listing.session_minutes} min · {DELIVERY_LABELS[listing.delivery_mode]}</p><span className="tag-row">{listing.tags.map((tag) => <span className="tag" key={tag}>#{tag}</span>)}</span></div><span className={listing.status === 'active' ? 'status active-status' : 'status paused-status'}>{listing.status === 'active' ? 'Live' : 'Paused'}</span><button className="text-button" onClick={() => toggleStatus(listing)}>{listing.status === 'active' ? 'Pause' : 'Reactivate'}</button></article>)}</div> : <div className="empty-state compact"><span className="empty-icon">✳</span><h3>Your skills make this work</h3><p>Post an offer and a request to unlock reciprocal matches.</p><button className="button button-dark" onClick={() => setShowForm(true)}>＋ Create your first listing</button><button className="text-button" onClick={loadDemo}>Load sample listings</button></div>}
        </>}
      </main>
      <footer className="footer"><a className="brand" href="#" onClick={() => setView('discover')}><span className="brand-mark">h</span><span>human<span className="brand-light">exchange</span></span></a><span>Skills traded, not bought.</span><span>Built for students, with privacy in mind.</span></footer>
    </div>
  )
}
