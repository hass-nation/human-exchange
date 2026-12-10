/**
 * Demo helpers for the scripted judge walkthrough. All people are fictional;
 * emails use the reserved `.example` domain. The accounts themselves must be
 * created in the Supabase project (see docs/frontend-contract.md).
 *
 * No password is committed. If VITE_DEMO_PASSWORD is set at build time, the
 * account switcher signs in directly. That value ships in the browser bundle,
 * so only use it for these throwaway synthetic accounts.
 */
import type { NewListing } from './types'

export const DEMO_ACCOUNTS = [
  { email: 'aisha@demo.example', label: 'Aisha', note: 'demo' },
  { email: 'maya@demo.example', label: 'Maya', note: 'demo' },
  { email: 'sam@demo.example', label: 'Sam', note: 'third account' },
] as const

export const DEMO_PASSWORD = (import.meta.env.VITE_DEMO_PASSWORD as string | undefined) || null

/** Listings each demo student posts in the six-step demo (README "live demo story"). */
export const DEMO_SCRIPT: Record<string, NewListing[]> = {
  'aisha@demo.example': [
    { kind: 'offer', title: 'Python help', category: 'Programming', tags: ['python', 'debugging'], availabilitySlots: ['weekday-evening', 'weekend'], sessionMinutes: 45, deliveryMode: 'either' },
    { kind: 'request', title: 'CV feedback', category: 'Careers', tags: ['cv', 'internships'], availabilitySlots: ['weekday-evening'], sessionMinutes: 30, deliveryMode: 'remote' },
  ],
  'maya@demo.example': [
    { kind: 'offer', title: 'CV feedback', category: 'Careers', tags: ['cv', 'cover letters', 'internships'], availabilitySlots: ['weekday-evening'], sessionMinutes: 30, deliveryMode: 'remote' },
    { kind: 'request', title: 'Python help', category: 'Programming', tags: ['python', 'beginner'], availabilitySlots: ['weekday-evening'], sessionMinutes: 45, deliveryMode: 'remote' },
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
