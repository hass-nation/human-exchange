/**
 * Demo helpers for the scripted judge walkthrough. All people are fictional;
 * emails use the reserved `.test` domain.
 *
 * No password is committed. If VITE_DEMO_PASSWORD is set at build time, the
 * account switcher signs in directly. That value ships in the browser bundle,
 * so only use it for these throwaway synthetic accounts.
 */
import type { NewListing } from './types'

/** Seeded by the backend (docs/DEMO_ACCOUNTS.md on the backend branch). */
export const DEMO_ACCOUNTS = [
  { email: 'aisha@demo.humanexchange.test', label: 'Aisha', note: 'proposer' },
  { email: 'maya@demo.humanexchange.test', label: 'Maya', note: 'recipient' },
  { email: 'sam@demo.humanexchange.test', label: 'Sam', note: 'third account' },
] as const

export const DEMO_PASSWORD = (import.meta.env.VITE_DEMO_PASSWORD as string | undefined) || null

/** Listings each demo student posts in the six-step demo (README "live demo story"). */
export const DEMO_SCRIPT: Record<string, NewListing[]> = {
  'aisha@demo.humanexchange.test': [
    { kind: 'offer', title: 'Python help', category: 'coding', tags: ['python', 'debugging'], availability: 'weekday_evening', sessionMinutes: 45, deliveryMode: 'either' },
    { kind: 'request', title: 'CV feedback', category: 'career', tags: ['cv', 'internships'], availability: 'weekday_evening', sessionMinutes: 30, deliveryMode: 'remote' },
  ],
  'maya@demo.humanexchange.test': [
    { kind: 'offer', title: 'CV feedback', category: 'career', tags: ['cv', 'internships'], availability: 'weekday_evening', sessionMinutes: 30, deliveryMode: 'remote' },
    { kind: 'request', title: 'Python help', category: 'coding', tags: ['python', 'beginner'], availability: 'weekday_evening', sessionMinutes: 45, deliveryMode: 'remote' },
  ],
}

export const demoScriptFor = (email: string | undefined | null) =>
  (email && DEMO_SCRIPT[email.toLowerCase()]) || null

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()
