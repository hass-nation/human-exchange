/**
 * Demo helpers for the scripted judge walkthrough. All people are fictional;
 * emails use the reserved `.test` domain.
 *
 * No password is committed. If VITE_DEMO_PASSWORD is set at build time, the
 * account switcher signs in directly. That value ships in the browser bundle,
 * so only use it for these throwaway synthetic accounts.
 */
import type { NewListing } from './types'

/** Seeded by supabase/seed.sql (docs/DEMO_ACCOUNTS.md). */
export const DEMO_ACCOUNTS = [
  { email: 'aisha@demo.example', label: 'Aisha', note: 'proposer' },
  { email: 'maya@demo.example', label: 'Maya', note: 'recipient' },
  { email: 'sam@demo.example', label: 'Sam', note: 'third account' },
] as const

export const DEMO_PASSWORD = (import.meta.env.VITE_DEMO_PASSWORD as string | undefined) || null

/**
 * Listings for the six-step demo (README "live demo story"), for a database
 * without the seed. All four share `weekday-evening`, which the matcher needs.
 */
const evening = ['weekday-evening']
export const DEMO_SCRIPT: Record<string, NewListing[]> = {
  'aisha@demo.example': [
    { kind: 'offer', title: 'Python', category: 'Programming', tags: ['python', 'debugging'], availabilitySlots: evening, sessionMinutes: 60, deliveryMode: 'either' },
    { kind: 'request', title: 'CV feedback', category: 'Careers', tags: ['cv', 'careers'], availabilitySlots: ['weekday-evening', 'weekend'], sessionMinutes: 45, deliveryMode: 'remote' },
  ],
  'maya@demo.example': [
    { kind: 'offer', title: 'CV feedback', category: 'Careers', tags: ['cv', 'portfolio'], availabilitySlots: ['weekday-evening', 'weekend'], sessionMinutes: 45, deliveryMode: 'remote' },
    { kind: 'request', title: 'Python help', category: 'Programming', tags: ['python', 'data'], availabilitySlots: evening, sessionMinutes: 60, deliveryMode: 'either' },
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
