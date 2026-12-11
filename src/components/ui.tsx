import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { initials } from '../lib/demo'
import type { ExchangeStatus, Listing } from '../lib/types'
import { DELIVERY_LABELS, STATUS_LABELS, categoryLabel, slotsText } from '../lib/types'

export function Spinner({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="loading" role="status" aria-live="polite">
      <span className="spinner" aria-hidden="true" />
      {label}
    </div>
  )
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="error-box" role="alert">
      <span>{message}</span>
      {onRetry && (
        <button type="button" className="text-button" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  )
}

export function Notice({ children, onDismiss }: { children: ReactNode; onDismiss?: () => void }) {
  return (
    <div className="notice" role="status">
      <span>{children}</span>
      {onDismiss && (
        <button type="button" onClick={onDismiss} aria-label="Dismiss">
          ×
        </button>
      )}
    </div>
  )
}

export function Empty({
  icon = '✳',
  title,
  children,
  compact,
}: {
  icon?: string
  title: string
  children?: ReactNode
  compact?: boolean
}) {
  return (
    <div className={compact ? 'empty-state compact' : 'empty-state'}>
      <span className="empty-icon" aria-hidden="true">
        {icon}
      </span>
      <h3>{title}</h3>
      {children}
    </div>
  )
}

export function SectionHeading({
  eyebrow,
  title,
  aside,
}: {
  eyebrow: string
  title: string
  aside?: ReactNode
}) {
  return (
    <div className="section-heading">
      <div>
        <p className="eyebrow">{eyebrow}</p>
        <h2>{title}</h2>
      </div>
      {aside}
    </div>
  )
}

export function StatusBadge({ status }: { status: ExchangeStatus }) {
  return <span className={`status status-${status}`}>{STATUS_LABELS[status]}</span>
}

export function KindBadge({ kind, short }: { kind: Listing['kind']; short?: boolean }) {
  const label = kind === 'offer' ? (short ? 'Offer' : 'Can teach') : short ? 'Request' : 'Wants to learn'
  return <span className={`type-badge ${kind}`}>{label}</span>
}

export function Avatar({ name, size }: { name: string; size?: 'small' | 'large' }) {
  return (
    <span className={size ? `avatar avatar-${size}` : 'avatar'} aria-hidden="true">
      {initials(name)}
    </span>
  )
}

export function Tags({ tags }: { tags: readonly string[] }) {
  if (!tags.length) return null
  return (
    <span className="tag-row">
      {tags.map((t) => (
        <span className="tag" key={t}>
          #{t}
        </span>
      ))}
    </span>
  )
}

export function listingSummary(l: Listing) {
  return `${categoryLabel(l.category)} · ${l.sessionMinutes} min · ${DELIVERY_LABELS[l.deliveryMode]}`
}

export function availabilityText(l: Pick<Listing, 'availabilitySlots'>) {
  return slotsText(l.availabilitySlots)
}

/** Placeholder cards while a list loads (keeps layout stable). */
export function Skeleton({ count = 3, variant = 'card' }: { count?: number; variant?: 'card' | 'row' }) {
  return (
    <div className={variant === 'card' ? 'listing-grid' : 'my-listings'} aria-busy="true" aria-label="Loading">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className={`skeleton skeleton-${variant}`} />
      ))}
    </div>
  )
}

/** Sets the browser tab title for a screen. */
export function useTitle(title: string) {
  useEffect(() => {
    document.title = title ? `${title} · Human Exchange` : 'Human Exchange'
  }, [title])
}

/** Small async loader with loading/error/reload, so every screen handles all three. */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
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
