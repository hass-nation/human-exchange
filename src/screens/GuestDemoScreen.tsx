import { useState } from 'react'

type View = 'Discover' | 'Matches' | 'Exchanges' | 'Chat'

const people = [
  { name: 'Maya Chen', campus: 'City, University of London', offer: 'CV feedback', wants: 'Python help', tags: ['Careers', 'Writing', 'Remote'], initials: 'MC', color: '#d8eee6' },
  { name: 'Samir Khan', campus: 'Queen Mary University of London', offer: 'Calculus tutoring', wants: 'Figma basics', tags: ['Maths', 'Design', 'In person'], initials: 'SK', color: '#f2dfc5' },
  { name: 'Aisha Rahman', campus: 'UCL', offer: 'Conversational Urdu', wants: 'Java debugging', tags: ['Languages', 'Programming', 'Remote'], initials: 'AR', color: '#e8dbf2' },
]
const initialChat = [
  { from: 'Maya', text: 'Hey! I can help polish your CV. What kind of role are you aiming for?' },
  { from: 'You', text: 'Software engineering internships — I can help you get started with Python.' },
]

export default function GuestDemoScreen() {
  const [view, setView] = useState<View>('Discover')
  const [sent, setSent] = useState<string[]>([])
  const [messages, setMessages] = useState(initialChat)
  const [draft, setDraft] = useState('')

  function sendMessage(e: React.FormEvent) {
    e.preventDefault()
    const text = draft.trim()
    if (!text) return
    setMessages([...messages, { from: 'You', text }])
    setDraft('')
  }

  return (
    <div className="narrow" style={{ maxWidth: 1040 }}>
      <div className="welcome" style={{ paddingBottom: 24 }}>
        <div>
          <p className="eyebrow">A campus community built on give and take</p>
          <h1>Trade what you know.<br /><span>Learn what you don’t.</span></h1>
          <p className="welcome-copy">Swap skills with students nearby. Every match starts with something you can teach and something you want to learn.</p>
        </div>
        <div className="welcome-art" aria-hidden="true"><div className="orbit orbit-one" /><div className="orbit orbit-two" /><div className="art-swap">↗<br /><span>↙</span></div><div className="art-card art-card-top"><span className="art-icon">✳</span><span>teach a little</span></div><div className="art-card art-card-bottom"><span className="art-icon">✦</span><span>learn a lot</span></div></div>
      </div>

      <div className="panel" style={{ marginBottom: 20, padding: '14px 18px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <span><strong>Instant demo</strong> · Explore the full swap flow, no account needed.</span>
        <span className="hint">Sample student data</span>
      </div>

      <nav className="filter-pills segmented" aria-label="Demo sections" style={{ marginBottom: 20 }}>
        {(['Discover', 'Matches', 'Exchanges', 'Chat'] as View[]).map((item) => <button key={item} className={view === item ? 'pill selected' : 'pill'} onClick={() => setView(item)}>{item}{item === 'Matches' && sent.length > 0 ? ` · ${sent.length}` : ''}</button>)}
      </nav>

      {view === 'Discover' && <>
        <div className="section-heading"><div><p className="eyebrow">Good swaps start here</p><h2>People who can teach what you want to learn</h2></div><span className="hint">3 students nearby</span></div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 16 }}>
          {people.map((person) => {
            const proposed = sent.includes(person.name)
            return <article className="panel" key={person.name} style={{ padding: 22 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 18 }}><span style={{ width: 46, height: 46, borderRadius: '50%', background: person.color, display: 'grid', placeItems: 'center', fontWeight: 700 }}>{person.initials}</span><div><h3 style={{ margin: 0 }}>{person.name}</h3><small className="hint">{person.campus}</small></div></div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: '14px 0' }}><div><small className="eyebrow">Can teach</small><p><strong>{person.offer}</strong></p></div><span className="swap-arrow">↔</span><div><small className="eyebrow">Wants to learn</small><p><strong>{person.wants}</strong></p></div></div>
              <div className="tag-row">{person.tags.map((tag) => <span className="tag" key={tag}>{tag}</span>)}</div>
              <button className="button button-dark button-wide" style={{ marginTop: 18 }} onClick={() => setSent(proposed ? sent : [...sent, person.name])}>{proposed ? 'Swap proposed ✓' : 'Propose a swap →'}</button>
            </article>
          })}
        </div>
      </>}

      {view === 'Matches' && <section className="panel" style={{ padding: 24 }}><p className="eyebrow">Your mutual matches</p><h2>Skills line up both ways</h2><p className="hint">You want to learn Python and can offer CV feedback. Maya has the complementary pair.</p><div className="swap-pair"><div><small className="eyebrow">You teach</small><p><strong>CV feedback</strong></p></div><span className="swap-arrow">↔</span><div><small className="eyebrow">Maya teaches</small><p><strong>Python help</strong></p></div></div><button className="button button-dark" onClick={() => setView('Exchanges')}>View suggested swaps →</button></section>}

      {view === 'Exchanges' && <section className="panel" style={{ padding: 24 }}><p className="eyebrow">A clear, fair exchange</p><h2>CV feedback ↔ Python help</h2><p>Maya Chen · City, University of London</p><div className="tag-row"><span className="tag">45 minutes</span><span className="tag">Remote</span><span className="tag">Both skills confirmed</span></div><p className="hint" style={{ margin: '18px 0' }}>Agree on a time together, then each student confirms when the session is done.</p><button className="button button-dark" onClick={() => setView('Chat')}>Open private chat →</button></section>}

      {view === 'Chat' && <section className="panel" style={{ padding: 24 }}><p className="eyebrow">Private exchange chat · Maya Chen</p><h2>Plan your skill swap</h2><div style={{ display: 'grid', gap: 12, margin: '20px 0' }}>{messages.map((message, i) => <div key={i} style={{ justifySelf: message.from === 'You' ? 'end' : 'start', maxWidth: '80%', background: message.from === 'You' ? '#e9f4ee' : '#f5f2ec', borderRadius: 14, padding: '12px 16px' }}><small className="hint">{message.from}</small><div>{message.text}</div></div>)}</div><form onSubmit={sendMessage} style={{ display: 'flex', gap: 10 }}><input className="field" style={{ flex: 1, margin: 0 }} aria-label="Message Maya" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Write a message…" /><button className="button button-dark">Send</button></form></section>}
    </div>
  )
}
