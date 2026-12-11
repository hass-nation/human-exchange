/**
 * A sample market for visitors who are not signed in (and for deployments
 * with no backend connected). Every person here is fictional and the UI
 * labels it "Sample data". Dates are relative to the moment it is built,
 * so the charts always show recent activity.
 */
import type { Availability, Category, DeliveryMode, Listing, ListingKind, Profile } from './types'
import { slotsFor } from './types'

const PEOPLE: [string, string][] = [
  ['Aisha R.', 'UCL'],
  ['Maya C.', 'City'],
  ['Sam K.', 'Remote'],
  ['Leo M.', 'KCL'],
  ['Priya S.', 'LSE'],
  ['Tom W.', 'QMUL'],
  ['Nadia B.', 'UCL'],
  ['Kofi A.', 'City'],
  ['Elena V.', 'Imperial'],
  ['Jun H.', 'KCL'],
  ['Zara Q.', 'Remote'],
  ['Omar F.', 'SOAS'],
]

/** [owner, kind, title, category, tags, availability, mode, days ago] */
type Row = [number, ListingKind, string, Category, string[], Availability, DeliveryMode, number]

const ROWS: Row[] = [
  [0, 'offer', 'Python help', 'coding', ['python', 'debugging'], 'weekday_evening', 'either', 6],
  [0, 'request', 'CV feedback', 'career', ['cv', 'internships'], 'weekday_evening', 'remote', 6],
  [1, 'offer', 'CV feedback', 'career', ['cv', 'internships'], 'weekday_evening', 'remote', 5],
  [1, 'request', 'Python for beginners', 'coding', ['python', 'beginner'], 'weekday_evening', 'remote', 5],
  [2, 'request', 'Java debugging', 'coding', ['java', 'debugging'], 'flexible', 'remote', 1],
  [2, 'offer', 'Conversational Spanish', 'languages', ['spanish', 'speaking'], 'weekend', 'remote', 9],
  [3, 'request', 'Linear algebra', 'maths', ['matrices', 'exam prep'], 'weekday_day', 'in_person', 0],
  [3, 'offer', 'Guitar basics', 'music', ['guitar', 'chords'], 'weekend', 'in_person', 12],
  [4, 'request', 'Figma basics', 'design', ['figma', 'ui'], 'weekday_evening', 'either', 2],
  [4, 'offer', 'Statistics in R', 'maths', ['r', 'statistics'], 'weekday_evening', 'remote', 1],
  [5, 'request', 'Mock interview practice', 'career', ['interviews', 'internships'], 'weekend', 'remote', 0],
  [5, 'offer', 'Calculus tutoring', 'maths', ['calculus', 'exam prep'], 'weekday_day', 'in_person', 8],
  [6, 'request', 'React hooks', 'coding', ['react', 'javascript'], 'weekday_evening', 'remote', 1],
  [6, 'offer', 'Essay structure', 'writing', ['essays', 'editing'], 'flexible', 'remote', 0],
  [7, 'request', 'SQL queries', 'coding', ['sql', 'databases'], 'weekday_evening', 'either', 3],
  [7, 'offer', 'French conversation', 'languages', ['french', 'speaking'], 'weekend', 'either', 10],
  [8, 'request', 'Organic chemistry', 'science', ['chemistry', 'exam prep'], 'weekday_day', 'in_person', 2],
  [8, 'offer', 'Python data analysis', 'coding', ['python', 'pandas'], 'weekday_evening', 'remote', 11],
  [9, 'request', 'Cover letters', 'career', ['cv', 'applications'], 'weekday_evening', 'remote', 4],
  [9, 'offer', 'Mandarin basics', 'languages', ['mandarin', 'beginner'], 'weekend', 'remote', 7],
  [10, 'request', 'Spanish speaking practice', 'languages', ['spanish', 'speaking'], 'weekend', 'remote', 1],
  [10, 'offer', 'Logo design', 'design', ['illustrator', 'branding'], 'flexible', 'remote', 13],
  [11, 'request', 'Note-taking systems', 'study_skills', ['notes', 'revision'], 'flexible', 'remote', 5],
  [11, 'offer', 'Arabic for beginners', 'languages', ['arabic', 'beginner'], 'weekend', 'either', 6],
  [3, 'request', 'Git and GitHub', 'coding', ['git', 'collaboration'], 'weekday_evening', 'remote', 0],
  [5, 'request', 'Python for data', 'coding', ['python', 'pandas'], 'weekend', 'remote', 2],
  [9, 'request', 'Probability', 'maths', ['probability', 'exam prep'], 'weekday_day', 'either', 6],
  [6, 'request', 'LinkedIn profile review', 'career', ['linkedin', 'internships'], 'flexible', 'remote', 3],
  [2, 'offer', 'Revision timetables', 'study_skills', ['revision', 'planning'], 'flexible', 'remote', 2],
  [10, 'request', 'Piano reading', 'music', ['piano', 'sight reading'], 'weekend', 'in_person', 4],
  [4, 'request', 'Academic writing', 'writing', ['essays', 'referencing'], 'weekday_evening', 'remote', 9],
  [0, 'request', 'Lab report writing', 'science', ['lab reports', 'writing'], 'weekday_evening', 'remote', 12],
]

export function sampleMarket(now = Date.now()): {
  listings: Listing[]
  profiles: Map<string, Profile>
} {
  const profiles = new Map<string, Profile>(
    PEOPLE.map(([name, campus], i) => [
      `sample-${i}`,
      { id: `sample-${i}`, displayName: name, bio: '', campusLabel: campus, remotePreference: 'either' },
    ]),
  )
  const listings = ROWS.map(([owner, kind, title, category, tags, availability, mode, days], i): Listing => ({
    id: `sample-listing-${i}`,
    ownerId: `sample-${owner}`,
    kind,
    title,
    category,
    tags,
    availability,
    availabilitySlots: slotsFor(availability),
    deliveryMode: mode,
    status: 'active',
    sessionMinutes: 45,
    // Spread within the day so the tape has distinct times.
    createdAt: new Date(now - days * 86_400_000 - (i % 7) * 2_700_000 - 600_000).toISOString(),
  }))
  return { listings, profiles }
}
