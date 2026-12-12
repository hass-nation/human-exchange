/**
 * Market games: the forecast challenge (call where a skill's demand went
 * next, using real history) and campus-wide community goals.
 */
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import type { ForecastRecord, ForecastRound, ForecastSeries, Goal } from '../../lib/game'
import { FORECAST_AHEAD, FORECAST_SHOWN, loadRecord, makeRound, saveRecord, scoreCall } from '../../lib/game'
import { change, fmtChange, fmtIndex } from '../../lib/marketHistory'
import PriceChart from './PriceChart'
import { isConfigured } from '../../lib/supabase'

export function ForecastGame({
  pool,
  me,
  onRecord,
  practicePool,
}: {
  pool: ForecastSeries[]
  me: string | null
  onRecord?: (r: ForecastRecord) => void
  /** Used when the real market has too little history to play. */
  practicePool?: () => ForecastSeries[]
}) {
  const [record, setRecord] = useState(() => loadRecord(me))
  const [source] = useState<{ pool: ForecastSeries[]; practice: boolean }>(() =>
    makeRound(pool) || !practicePool ? { pool, practice: false } : { pool: practicePool(), practice: true },
  )
  const [round, setRound] = useState<ForecastRound | null>(() => makeRound(source.pool))
  const [call, setCall] = useState<'up' | 'down' | null>(null)

  if (!round) {
    return <p className="hint">Not enough market history to play yet. Come back once a few skills have moved.</p>
  }

  const revealed = call !== null
  const right = call === round.answer
  const outcome = change([round.shown.at(-1)!, ...round.hidden].map((c, i) => (i === 0 ? { ...c, open: c.close } : c)))

  function guess(dir: 'up' | 'down') {
    if (revealed || !round) return
    setCall(dir)
    const next = scoreCall(record, dir === round.answer)
    setRecord(next)
    saveRecord(me, next)
    onRecord?.(next)
  }

  function nextRound() {
    setCall(null)
    setRound(makeRound(source.pool))
  }

  const pct = record.played ? Math.round((record.correct / record.played) * 100) : null

  return (
    <div className="forecast">
      {source.practice && (
        <p className="notice fc-practice">
          Practice mode: this market doesn't have enough history yet, so rounds use the fictional sample market.
        </p>
      )}
      <div className="fc-head">
        <div>
          <h3>
            Forecast challenge: <span className="term-sym">{round.symbol}</span> {round.label}
          </h3>
          <p className="hint">
            Here are {FORECAST_SHOWN} {source.practice ? '' : 'real '}days of {round.label.toLowerCase()} demand. Over the next {FORECAST_AHEAD}{' '}
            days, did it end higher or lower?
          </p>
        </div>
        <dl className="fc-score" aria-label="Your forecast record">
          <div>
            <dt>Right</dt>
            <dd>
              {record.correct}/{record.played}
              {pct !== null && <small> · {pct}%</small>}
            </dd>
          </div>
          <div>
            <dt>Streak</dt>
            <dd>{record.streak}</dd>
          </div>
          <div>
            <dt>Best</dt>
            <dd>{record.best}</dd>
          </div>
        </dl>
      </div>

      <div className="tdark fc-chart">
        <PriceChart
          key={`${round.key}-${round.shown[0].t}-${revealed}`}
          data={revealed ? [...round.shown, ...round.hidden] : round.shown}
          type="candles"
          showAverage={false}
          showVolume={false}
          label={`${round.symbol} · ${round.label}`}
          shadeFrom={revealed ? round.shown.length : undefined}
          shadeLabel="Revealed"
        />
      </div>

      <div className="fc-actions" aria-live="polite">
        {!revealed ? (
          <>
            <span className="fc-now">
              Now <b>{fmtIndex(round.shown.at(-1)!.close)}</b>. In {FORECAST_AHEAD} days it was…
            </span>
            <button className="button fc-up" onClick={() => guess('up')}>
              ▲ Higher
            </button>
            <button className="button fc-down" onClick={() => guess('down')}>
              ▼ Lower
            </button>
          </>
        ) : (
          <>
            <span className={right ? 'fc-result right' : 'fc-result wrong'}>
              {right ? '✓ Right!' : '✗ Not this time.'} It went {round.answer === 'up' ? '▲ up' : '▼ down'} {fmtChange(outcome)}
              {round.answer === 'up' ? ': more students asked to learn it than offered to teach.' : ': more students offered to teach it than asked to learn.'}
            </span>
            <button className="button button-dark" onClick={nextRound} autoFocus>
              Next round →
            </button>
          </>
        )}
      </div>
      <p className="hint fc-note">
        Just for fun: rounds use {source.practice ? 'fictional sample history' : "the market's real history"}, your record stays in this browser and earns badges, not XP.
      </p>
    </div>
  )
}

export function CommunityGoals({ goals, sample }: { goals: Goal[]; sample?: boolean }) {
  const done = useMemo(() => goals.filter((g) => g.have >= g.need).length, [goals])
  if (!goals.length) return null
  return (
    <section className="goals" aria-labelledby="goals-title">
      <div className="goals-head">
        <h2 id="goals-title">Community goals</h2>
        <span className="hint">
          {done} of {goals.length} reached · everyone's combined effort, no names
        </span>
      </div>
      <ul className="goal-list">
        {goals.map((g) => {
          const pct = Math.min(100, Math.round((g.have / Math.max(1, g.need)) * 100))
          const reached = g.have >= g.need
          return (
            <li key={g.id} className={reached ? 'goal reached' : 'goal'}>
              <div className="goal-top">
                <strong>{g.title}</strong>
                <span className="goal-count">
                  {reached ? '✓ ' : ''}
                  {g.have} / {g.need}
                </span>
              </div>
              <div
                className="goal-bar"
                role="progressbar"
                aria-label={g.title}
                aria-valuemin={0}
                aria-valuemax={g.need}
                aria-valuenow={Math.min(g.have, g.need)}
              >
                <i style={{ width: `${pct}%` }} />
              </div>
              <p className="hint">{g.detail}</p>
              {g.to && g.action && !reached && (
                <Link className="text-button" to={sample ? (isConfigured ? '/signin' : '/') : g.to}>
                  {sample ? (isConfigured ? 'Sign in to help →' : 'See how swaps work →') : `${g.action} →`}
                </Link>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
