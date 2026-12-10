/**
 * Synthetic demo data. Every person here is fictional; no real names, emails
 * or locations. Demo account emails use the reserved `.example` TLD.
 */
import type { Listing, Profile } from '../types'

export const DEMO_PASSWORD = 'demo-exchange'

export const DEMO_ACCOUNTS = [
  { email: 'aisha@demo.example', user_id: 'u-aisha', label: 'Aisha (demo)' },
  { email: 'maya@demo.example', user_id: 'u-maya', label: 'Maya (demo)' },
  { email: 'sam@demo.example', user_id: 'u-sam', label: 'Sam (third account)' },
] as const

const T = '2026-12-01T10:00:00.000Z'

export const SEED_PROFILES: Profile[] = [
  {
    id: 'u-aisha',
    display_name: 'Aisha',
    bio: 'Second-year CS. Happy to pair on Python and debugging.',
    campus_label: 'Main campus',
    remote_preference: 'either',
    interests: ['python', 'data', 'careers'],
  },
  {
    id: 'u-maya',
    display_name: 'Maya',
    bio: 'Final-year business student, ran CV clinics for my society.',
    campus_label: 'Main campus',
    remote_preference: 'remote',
    interests: ['careers', 'interviews', 'python'],
  },
  {
    id: 'u-sam',
    display_name: 'Sam',
    bio: 'Physics student. Can explain maths, wants to learn guitar.',
    campus_label: null,
    remote_preference: 'in_person',
    interests: ['maths', 'music'],
  },
  {
    id: 'u-leo',
    display_name: 'Leo',
    bio: 'Languages student, native Spanish speaker.',
    campus_label: 'North campus',
    remote_preference: 'either',
    interests: ['languages', 'design'],
  },
  {
    id: 'u-priya',
    display_name: 'Priya',
    bio: 'Design student who wants to get better at data analysis.',
    campus_label: 'Main campus',
    remote_preference: 'remote',
    interests: ['design', 'python'],
  },
  {
    id: 'u-tom',
    display_name: 'Tom',
    bio: 'Music student, plays guitar and piano.',
    campus_label: 'North campus',
    remote_preference: 'in_person',
    interests: ['music', 'writing'],
  },
]

let n = 0
const L = (l: Omit<Listing, 'id' | 'created_at' | 'status'>): Listing => ({
  ...l,
  id: `l-seed-${++n}`,
  status: 'active',
  created_at: T,
})

/**
 * Aisha and Maya start with NO listings so the live demo can show them being
 * posted. Background users give discovery and matching something to rank.
 */
export const SEED_LISTINGS: Listing[] = [
  L({ owner_id: 'u-sam', kind: 'offer', title: 'Calculus and linear algebra', category: 'maths', tags: ['calculus', 'linear algebra'], availability: ['weekday_afternoons', 'weekends'], session_minutes: 60, delivery_mode: 'in_person' }),
  L({ owner_id: 'u-sam', kind: 'request', title: 'Beginner guitar', category: 'music', tags: ['guitar', 'chords'], availability: ['weekends'], session_minutes: 45, delivery_mode: 'in_person' }),
  L({ owner_id: 'u-tom', kind: 'offer', title: 'Guitar basics', category: 'music', tags: ['guitar', 'chords'], availability: ['weekends', 'weekday_evenings'], session_minutes: 45, delivery_mode: 'in_person' }),
  L({ owner_id: 'u-tom', kind: 'request', title: 'Essay structure', category: 'writing', tags: ['essays', 'structure'], availability: ['weekday_evenings'], session_minutes: 30, delivery_mode: 'either' }),
  L({ owner_id: 'u-leo', kind: 'offer', title: 'Spanish conversation', category: 'languages', tags: ['spanish', 'speaking'], availability: ['weekday_evenings', 'weekends'], session_minutes: 30, delivery_mode: 'either' }),
  L({ owner_id: 'u-leo', kind: 'request', title: 'Figma for portfolios', category: 'design', tags: ['figma', 'portfolio'], availability: ['weekends'], session_minutes: 45, delivery_mode: 'remote' }),
  L({ owner_id: 'u-priya', kind: 'offer', title: 'Figma and portfolio review', category: 'design', tags: ['figma', 'portfolio'], availability: ['weekends', 'weekday_evenings'], session_minutes: 45, delivery_mode: 'remote' }),
  L({ owner_id: 'u-priya', kind: 'request', title: 'Pandas for data analysis', category: 'programming', tags: ['python', 'pandas'], availability: ['weekday_evenings'], session_minutes: 60, delivery_mode: 'remote' }),
  L({ owner_id: 'u-priya', kind: 'request', title: 'Interview practice', category: 'careers', tags: ['interviews'], availability: ['weekday_evenings'], session_minutes: 30, delivery_mode: 'remote' }),
]

/** What the two demo accounts post during the scripted demo (used as form presets). */
export const DEMO_SCRIPT: Record<string, Omit<Listing, 'id' | 'owner_id' | 'created_at' | 'status'>[]> = {
  'u-aisha': [
    { kind: 'offer', title: 'Python help', category: 'programming', tags: ['python', 'debugging'], availability: ['weekday_evenings', 'weekends'], session_minutes: 45, delivery_mode: 'either' },
    { kind: 'request', title: 'CV feedback', category: 'careers', tags: ['cv', 'internships'], availability: ['weekday_evenings'], session_minutes: 30, delivery_mode: 'remote' },
  ],
  'u-maya': [
    { kind: 'offer', title: 'CV feedback', category: 'careers', tags: ['cv', 'cover letters', 'internships'], availability: ['weekday_evenings'], session_minutes: 30, delivery_mode: 'remote' },
    { kind: 'request', title: 'Python help', category: 'programming', tags: ['python', 'beginner'], availability: ['weekday_evenings'], session_minutes: 45, delivery_mode: 'remote' },
  ],
}
