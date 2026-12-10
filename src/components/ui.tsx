import { useCallback, useEffect, useState, type ReactNode } from 'react'
import type { DeliveryMode, ExchangeStatus, Listing } from '../lib/types'
import { DELIVERY_LABELS, STATUS_LABELS, slotLabel } from '../lib/types'

export function Spinner({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="state" role="status" aria-live="polite">
      <span className="spinner" aria-hidden="true" />
      {label}
    </div>
  )
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="error" role="alert">
      <span>{message}</span>
      {onRetry && (
        <button type="button" className="btn btn-small" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  )
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <strong>{title}</strong>
      {children && <div>{children}</div>}
    </div>
  )
}

export function StatusBadge({ status }: { status: ExchangeStatus }) {
  return <span className={`badge badge-${status}`}>{STATUS_LABELS[status]}</span>
}

export function KindBadge({ kind }: { kind: Listing['kind'] }) {
  return (
    <span className={`badge badge-${kind}`}>{kind === 'offer' ? 'Can teach' : 'Wants to learn'}</span>
  )
}

export function deliveryText(mode: DeliveryMode) {
  return DELIVERY_LABELS[mode]
}

export function ListingMeta({ listing }: { listing: Listing }) {
  return (
    <div className="meta">
      <span>{listing.category}</span>
      <span>{listing.sessionMinutes} min</span>
      <span>{deliveryText(listing.deliveryMode)}</span>
      <span>{listing.availabilitySlots.map(slotLabel).join(', ')}</span>
    </div>
  )
}

export function Tags({ tags }: { tags: readonly string[] }) {
  if (!tags.length) return null
  return (
    <ul className="tags" aria-label="Tags">
      {tags.map((t) => (
        <li key={t}>{t}</li>
      ))}
    </ul>
  )
}

/** Small async loader with loading/error/reload, so every screen handles all three. */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(fn, deps)

  const reload = useCallback(async () => {
    setError(null)
    try {
      setData(await run())
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setLoading(false)
    }
  }, [run])

  useEffect(() => {
    setLoading(true)
    void reload()
  }, [reload])

  return { data, error, loading, reload }
}
