/** The screener: every skill in a sortable, filterable table. */
import { useState } from 'react'
import type { Signal, SortKey, Ticker } from '../../lib/market'
import { HISTORY_DAYS, ratioText, SIGNAL_LABELS, sortTickers, SORT_LABELS } from '../../lib/market'
import { fmtIndex } from '../../lib/marketHistory'
import type { Quote } from './Terminal'
import { Delta, DepthBar, QuoteChange, SignalBadge, Sparkline } from './Widgets'

type View = 'all' | 'watch' | Signal

export function Screener({
  tickers,
  watch,
  onToggleWatch,
  active,
  onPick,
  quoteBy,
  rangeLabel,
  now,
}: {
  tickers: Ticker[]
  watch: Set<string>
  onToggleWatch: (c: string) => void
  active: string
  onPick: (c: string) => void
  quoteBy: Map<string, Quote>
  rangeLabel: string
  now: number
}) {
  const [sort, setSort] = useState<SortKey>('demand')
  const [view, setView] = useState<View>('all')
  const shown = sortTickers(tickers, sort).filter((t) =>
    view === 'all' ? true : view === 'watch' ? watch.has(t.category) : t.signal === view,
  )
  const maxDepth = Math.max(1, ...tickers.map((t) => t.wants + t.offers))

  return (
      <div className="market-board" role="tabpanel" aria-labelledby="tab-screener">
        <div className="board-bar">
          <h2 id="board-title" className="sr-only">Screener</h2>
          <div className="board-controls">
            <div className="filter-pills" role="group" aria-label="Show">
              {(
                [
                  ['all', 'All'],
                  ['teachers_needed', 'Teachers needed'],
                  ['learners_needed', 'Learners needed'],
                  ['watch', `Watchlist${watch.size ? ` · ${watch.size}` : ''}`],
                ] as [View, string][]
              ).map(([v, label]) => (
                <button
                  key={v}
                  className={view === v ? 'pill selected' : 'pill'}
                  aria-pressed={view === v}
                  onClick={() => setView(v)}
                >
                  {label}
                </button>
              ))}
            </div>
            <label className="sort-select">
              <span className="hint">Sort</span>
              <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
                {(Object.keys(SORT_LABELS) as SortKey[]).map((k) => (
                  <option key={k} value={k}>
                    {SORT_LABELS[k]}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        <div className="depth-legend" aria-hidden="true">
          <span>
            <i className="swatch swatch-want" /> Wants
          </span>
          <span>
            <i className="swatch swatch-offer" /> Offers
          </span>
          <span className="hint">Bar length = listings open in that skill</span>
        </div>

        {shown.length === 0 ? (
          <p className="hint board-empty">
            {view === 'watch'
              ? 'Star a skill to add it to your watchlist.'
              : 'No skills match this filter right now.'}
          </p>
        ) : (
          <div className="board-scroll">
            <table className="board">
              <thead>
                <tr>
                  <th scope="col">
                    <span className="sr-only">Watch</span>
                  </th>
                  <th scope="col">Skill</th>
                  <th scope="col" className="num">
                    Wants
                  </th>
                  <th scope="col" className="num">
                    Offers
                  </th>
                  <th scope="col" className="col-depth">
                    Depth
                  </th>
                  <th scope="col" className="num">
                    <abbr title="Wants per offer">Demand</abbr>
                  </th>
                  <th scope="col" className="num">
                    <abbr title="Demand index: (wants + 1) ÷ (offers + 1)">Index</abbr>
                  </th>
                  <th scope="col" className="num">
                    Chg {rangeLabel}
                  </th>
                  <th scope="col" className="col-trend">
                    <abbr title={`New listings per day, last ${HISTORY_DAYS} days`}>Activity</abbr>
                  </th>
                  <th scope="col">Signal</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((t) => (
                  <tr key={t.category} className={t.category === active ? 'is-active' : undefined}>
                    <td>
                      <button
                        className={watch.has(t.category) ? 'star on' : 'star'}
                        aria-pressed={watch.has(t.category)}
                        aria-label={`${watch.has(t.category) ? 'Remove' : 'Add'} ${t.label} ${watch.has(t.category) ? 'from' : 'to'} watchlist`}
                        onClick={() => onToggleWatch(t.category)}
                      >
                        {watch.has(t.category) ? '★' : '☆'}
                      </button>
                    </td>
                    <th scope="row">
                      <button className="ticker-name" onClick={() => onPick(t.category)}>
                        <span className="symbol">{t.symbol}</span>
                        <span className="ticker-label">{t.label}</span>
                      </button>
                    </th>
                    <td className="num">{t.wants}</td>
                    <td className="num">{t.offers}</td>
                    <td className="col-depth">
                      <DepthBar wants={t.wants} offers={t.offers} max={maxDepth} />
                    </td>
                    <td className="num">{ratioText(t)}</td>
                    <td className="num">{quoteBy.get(t.category) ? fmtIndex(quoteBy.get(t.category)!.change.last) : '—'}</td>
                    <td className="num">
                      <QuoteChange q={quoteBy.get(t.category)} />
                    </td>
                    <td className="col-trend">
                      <Sparkline values={t.activity} label={t.label} now={now} />
                      <span className="trend-note">
                        {t.thisWeek} this week
                        <Delta now={t.thisWeek} before={t.lastWeek} />
                      </span>
                    </td>
                    <td title={SIGNAL_LABELS[t.signal]}>
                      <SignalBadge signal={t.signal} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
  )
}
