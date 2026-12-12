/**
 * Signed-out home: a guided, click-through tour of one swap with fictional
 * students. Nothing is saved or sent; it shows the flow before sign-in.
 */
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'

const STEPS = ['Discover', 'Match', 'Agree', 'Chat', 'Done'] as const
type Step = 0 | 1 | 2 | 3 | 4

/** You, in the tour. */
const YOU = { teach: 'Python help', learn: 'CV feedback' }

const people = [
  {
    name: 'Maya Chen',
    campus: 'City, University of London',
    offer: 'CV feedback',
    wants: 'Python help',
    tags: ['Careers', 'Remote', 'Weekday evenings'],
    initials: 'MC',
    color: '#d8eee6',
    fit: null as string | null,
  },
  {
    name: 'Samir Khan',
    campus: 'Queen Mary University of London',
    offer: 'Calculus tutoring',
    wants: 'Figma basics',
    tags: ['Maths', 'In person', 'Weekends'],
    initials: 'SK',
    color: '#f2dfc5',
    fit: "Samir wants Figma basics, which you don't teach.",
  },
  {
    name: 'Aisha Rahman',
    campus: 'UCL',
    offer: 'Conversational Urdu',
    wants: 'Java debugging',
    tags: ['Languages', 'Remote', 'Weekday evenings'],
    initials: 'AR',
    color: '#e8dbf2',
    fit: "Aisha teaches Urdu, but you're looking for CV feedback.",
  },
]

const initialChat = [
  { from: 'Maya', text: 'Hey! I can help polish your CV. What kind of role are you aiming for?' },
  { from: 'You', text: 'Software engineering internships — I can help you get started with Python.' },
]

export default function GuestDemoScreen({ signInAvailable = true }: { signInAvailable?: boolean }) {
  const [step, setStep] = useState<Step>(0)
  const [tried, setTried] = useState<string | null>(null)
  const [accepted, setAccepted] = useState(false)
  const [messages, setMessages] = useState(initialChat)
  const [draft, setDraft] = useState('')
  const [confirmed, setConfirmed] = useState({ you: false, maya: false })
  const stageRef = useRef<HTMLElement>(null)

  // Move focus to the new step so keyboard and screen-reader users follow along.
  useEffect(() => {
    stageRef.current?.focus({ preventScroll: true })
  }, [step])

  // Maya "reviews" the proposal, then accepts.
  useEffect(() => {
    if (step !== 2 || accepted) return
    const t = setTimeout(() => setAccepted(true), 1400)
    return () => clearTimeout(t)
  }, [step, accepted])

  function go(next: Step) {
    setStep(next)
    stageRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }

  function sendMessage(e: React.FormEvent) {
    e.preventDefault()
    const text = draft.trim()
    if (!text) return
    const replied = messages.some((m) => m.from === 'Maya' && m.text.startsWith('Perfect'))
    setMessages((m) => [...m, { from: 'You', text }])
    setDraft('')
    if (!replied) {
      setTimeout(
        () => setMessages((m) => [...m, { from: 'Maya', text: 'Perfect. Thursday at 7pm on a video call? I’ll bring my CV.' }]),
        900,
      )
    }
  }

  function confirmYou() {
    setConfirmed({ you: true, maya: false })
    setTimeout(() => setConfirmed({ you: true, maya: true }), 1100)
  }

  function restart() {
    setStep(0)
    setTried(null)
    setAccepted(false)
    setMessages(initialChat)
    setConfirmed({ you: false, maya: false })
  }

  return (
    <div className="tour">
      <div className="welcome tour-hero">
        <div>
          <p className="eyebrow">A campus community built on give and take</p>
          <h1>
            Trade what you know.
            <br />
            <span>Learn what you don’t.</span>
          </h1>
          <p className="welcome-copy">
            Swap skills with students nearby. Every match starts with something you can teach and something you want
            to learn. No money, no credits.
          </p>
          <div className="tour-hero-actions">
            <a className="button button-dark" href="#tour-stage" onClick={(e) => { e.preventDefault(); go(step) }}>
              Take the 1-minute tour ↓
            </a>
            <Link className="button button-outline" to="/market">
              See what's in demand
            </Link>
          </div>
        </div>
        <div className="welcome-art" aria-hidden="true">
          <div className="orbit orbit-one" />
          <div className="orbit orbit-two" />
          <div className="art-swap">
            ↗<br />
            <span>↙</span>
          </div>
          <div className="art-card art-card-top">
            <span className="art-icon">✳</span>
            <span>teach a little</span>
          </div>
          <div className="art-card art-card-bottom">
            <span className="art-icon">✦</span>
            <span>learn a lot</span>
          </div>
        </div>
      </div>

      <div className="tour-bar">
        <ol className="tour-steps" aria-label="Tour progress">
          {STEPS.map((label, i) => (
            <li key={label} className={i < step ? 'done' : i === step ? 'on' : undefined} aria-current={i === step ? 'step' : undefined}>
              <span className="tour-dot" aria-hidden="true">
                {i < step ? '✓' : i + 1}
              </span>
              <span className="tour-step-label">{label}</span>
            </li>
          ))}
        </ol>
        <span className="tour-sample">Fictional students · nothing is saved</span>
      </div>

      <section id="tour-stage" className="tour-stage" ref={stageRef} tabIndex={-1} aria-live="polite" aria-label={`Step ${step + 1} of ${STEPS.length}: ${STEPS[step]}`}>
        {step === 0 && (
          <>
            <div className="tour-you">
              <span className="tour-you-label">You</span>
              <span>
                teach <strong>{YOU.teach}</strong>
              </span>
              <span className="swap-arrow" aria-hidden="true">
                ⇄
              </span>
              <span>
                want <strong>{YOU.learn}</strong>
              </span>
            </div>
            <div className="tour-head">
              <h2>Who could you swap with?</h2>
              <p className="hint">A swap only works when each of you can teach what the other wants. Try proposing to anyone.</p>
            </div>
            <div className="tour-people">
              {people.map((p) => (
                <article className={tried === p.name && p.fit ? 'tour-person nope' : 'tour-person'} key={p.name}>
                  <div className="tour-person-top">
                    <span className="tour-avatar" style={{ background: p.color }} aria-hidden="true">
                      {p.initials}
                    </span>
                    <div>
                      <h3>{p.name}</h3>
                      <small className="hint">{p.campus}</small>
                    </div>
                  </div>
                  <div className="swap-pair">
                    <div>
                      <small className="eyebrow">Can teach</small>
                      <p>
                        <strong>{p.offer}</strong>
                      </p>
                    </div>
                    <span className="swap-arrow" aria-hidden="true">
                      ↔
                    </span>
                    <div>
                      <small className="eyebrow">Wants to learn</small>
                      <p>
                        <strong>{p.wants}</strong>
                      </p>
                    </div>
                  </div>
                  <div className="tag-row">
                    {p.tags.map((tag) => (
                      <span className="tag" key={tag}>
                        {tag}
                      </span>
                    ))}
                  </div>
                  {tried === p.name && p.fit ? (
                    <p className="tour-nope" role="status">
                      Not a two-way swap: {p.fit}
                    </p>
                  ) : (
                    <button
                      className="button button-dark button-wide"
                      onClick={() => (p.fit ? setTried(p.name) : go(1))}
                    >
                      Propose a swap →
                    </button>
                  )}
                </article>
              ))}
            </div>
          </>
        )}

        {step === 1 && (
          <div className="tour-card">
            <p className="eyebrow">Two-way match</p>
            <h2>You and Maya line up both ways</h2>
            <div className="swap-pair tour-pair">
              <div>
                <small className="eyebrow">You teach Maya</small>
                <p>
                  <strong>{YOU.teach}</strong>
                </p>
              </div>
              <span className="swap-arrow" aria-hidden="true">
                ⇄
              </span>
              <div>
                <small className="eyebrow">Maya teaches you</small>
                <p>
                  <strong>{YOU.learn}</strong>
                </p>
              </div>
            </div>
            <ul className="tour-reasons" aria-label="Why this is a match">
              <li>Maya wants Python help, which you offer.</li>
              <li>You want CV feedback, which Maya offers.</li>
              <li>You're both free on weekday evenings.</li>
              <li>You both prefer to meet remotely.</li>
            </ul>
            <div className="tour-actions">
              <button className="button button-outline" onClick={() => go(0)}>
                ← Back
              </button>
              <button className="button button-dark" onClick={() => go(2)}>
                Send the proposal →
              </button>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="tour-card">
            <p className="eyebrow">A clear, fair exchange</p>
            <h2>CV feedback ⇄ Python help</h2>
            <p className="hint">Maya Chen · City, University of London</p>
            <div className="tag-row">
              <span className="tag">45 minutes each</span>
              <span className="tag">Remote</span>
              <span className="tag">Weekday evenings</span>
            </div>
            <div className={accepted ? 'tour-status ok' : 'tour-status'} role="status">
              {accepted ? '✓ Maya accepted your swap.' : 'Waiting for Maya to accept…'}
            </div>
            <p className="hint">Once accepted, a private chat opens so you can agree on a time.</p>
            <div className="tour-actions">
              <button className="button button-outline" onClick={() => go(1)}>
                ← Back
              </button>
              <button className="button button-dark" disabled={!accepted} onClick={() => go(3)}>
                Open private chat →
              </button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="tour-card">
            <p className="eyebrow">Private chat · Maya Chen</p>
            <h2>Plan your skill swap</h2>
            <div className="tour-chat" role="log" aria-label="Chat with Maya">
              {messages.map((m, i) => (
                <div key={i} className={m.from === 'You' ? 'tour-msg mine' : 'tour-msg'}>
                  <small>{m.from}</small>
                  <div>{m.text}</div>
                </div>
              ))}
            </div>
            <form onSubmit={sendMessage} className="tour-compose">
              <input
                aria-label="Message Maya"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Suggest a time, e.g. Thursday 7pm?"
              />
              <button className="button button-dark" type="submit">
                Send
              </button>
            </form>
            <div className="tour-actions">
              <button className="button button-outline" onClick={() => go(2)}>
                ← Back
              </button>
              <button className="button button-dark" onClick={() => go(4)}>
                We met, mark it done →
              </button>
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="tour-card tour-done">
            <p className="eyebrow">Both of you confirm</p>
            <h2>{confirmed.maya ? 'Swap complete 🎉' : 'Did the sessions happen?'}</h2>
            <ul className="tour-confirm">
              <li className={confirmed.you ? 'ok' : undefined}>
                {confirmed.you ? '✓' : '○'} You {confirmed.you ? 'confirmed' : 'haven’t confirmed yet'}
              </li>
              <li className={confirmed.maya ? 'ok' : undefined}>
                {confirmed.maya ? '✓' : '○'} Maya {confirmed.maya ? 'confirmed' : confirmed.you ? 'is confirming…' : 'hasn’t confirmed yet'}
              </li>
            </ul>
            {!confirmed.you && (
              <button className="button button-dark" onClick={confirmYou}>
                Confirm the sessions happened
              </button>
            )}
            {confirmed.maya && (
              <>
                <div className="tour-reward">
                  <span className="tour-xp">+150 XP</span>
                  <span>
                    <strong>Badge unlocked: 🎓 First swap</strong>
                    <small>100 XP for the swap, plus 50 for teaching a new skill area.</small>
                  </span>
                </div>
                <p className="hint">
                  That's the whole loop: find a two-way match, agree, meet, confirm. Your level shows next to your name,
                  but XP can't be spent or traded.
                </p>
                <div className="tour-actions">
                  <button className="button button-outline" onClick={restart}>
                    ↺ Replay
                  </button>
                  <Link className="button button-outline" to="/market">
                    See what's in demand →
                  </Link>
                  {signInAvailable && (
                    <Link className="button button-dark" to="/signin">
                      Sign in to swap for real →
                    </Link>
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </section>
    </div>
  )
}
