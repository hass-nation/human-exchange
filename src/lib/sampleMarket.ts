/**
 * A sample market for visitors who are not signed in (and for deployments
 * with no backend connected). Every person here is fictional and the UI
 * labels it "Sample data". Dates are relative to the moment it is built,
 * so the charts always show recent activity.
 */
import type { DeliveryMode, Listing, ListingKind, Profile } from './types'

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
type Row = [number, ListingKind, string, string, string[], string[], DeliveryMode, number]

const EVE = ['weekday-evening']
const DAY = ['weekday-morning', 'weekday-afternoon']
const WKND = ['weekend']
const ANY = ['weekday-morning', 'weekday-afternoon', 'weekday-evening', 'weekend']

const ROWS: Row[] = [
  [0, 'offer', 'Python help', 'Programming', ['python', 'debugging'], EVE, 'either', 6],
  [0, 'request', 'CV feedback', 'Careers', ['cv', 'internships'], EVE, 'remote', 6],
  [1, 'offer', 'CV feedback', 'Careers', ['cv', 'internships'], EVE, 'remote', 5],
  [1, 'request', 'Python for beginners', 'Programming', ['python', 'beginner'], EVE, 'remote', 5],
  [2, 'request', 'Java debugging', 'Programming', ['java', 'debugging'], ANY, 'remote', 1],
  [2, 'offer', 'Conversational Spanish', 'Languages', ['spanish', 'speaking'], WKND, 'remote', 9],
  [3, 'request', 'Linear algebra', 'Maths', ['matrices', 'exam prep'], DAY, 'in_person', 0],
  [3, 'offer', 'Guitar basics', 'Music', ['guitar', 'chords'], WKND, 'in_person', 12],
  [4, 'request', 'Figma basics', 'Design', ['figma', 'ui'], EVE, 'either', 2],
  [4, 'offer', 'Statistics in R', 'Maths', ['r', 'statistics'], EVE, 'remote', 1],
  [5, 'request', 'Mock interview practice', 'Careers', ['interviews', 'internships'], WKND, 'remote', 0],
  [5, 'offer', 'Calculus tutoring', 'Maths', ['calculus', 'exam prep'], DAY, 'in_person', 8],
  [6, 'request', 'React hooks', 'Programming', ['react', 'javascript'], EVE, 'remote', 1],
  [6, 'offer', 'Essay structure', 'Writing', ['essays', 'editing'], ANY, 'remote', 0],
  [7, 'request', 'SQL queries', 'Programming', ['sql', 'databases'], EVE, 'either', 3],
  [7, 'offer', 'French conversation', 'Languages', ['french', 'speaking'], WKND, 'either', 10],
  [8, 'request', 'Organic chemistry', 'Science', ['chemistry', 'exam prep'], DAY, 'in_person', 2],
  [8, 'offer', 'Python data analysis', 'Programming', ['python', 'pandas'], EVE, 'remote', 11],
  [9, 'request', 'Cover letters', 'Careers', ['cv', 'applications'], EVE, 'remote', 4],
  [9, 'offer', 'Mandarin basics', 'Languages', ['mandarin', 'beginner'], WKND, 'remote', 7],
  [10, 'request', 'Spanish speaking practice', 'Languages', ['spanish', 'speaking'], WKND, 'remote', 1],
  [10, 'offer', 'Logo design', 'Design', ['illustrator', 'branding'], ANY, 'remote', 13],
  [11, 'request', 'Note-taking systems', 'Study skills', ['notes', 'revision'], ANY, 'remote', 5],
  [11, 'offer', 'Arabic for beginners', 'Languages', ['arabic', 'beginner'], WKND, 'either', 6],
  [3, 'request', 'Git and GitHub', 'Programming', ['git', 'collaboration'], EVE, 'remote', 0],
  [5, 'request', 'Python for data', 'Programming', ['python', 'pandas'], WKND, 'remote', 2],
  [9, 'request', 'Probability', 'Maths', ['probability', 'exam prep'], DAY, 'either', 6],
  [6, 'request', 'LinkedIn profile review', 'Careers', ['linkedin', 'internships'], ANY, 'remote', 3],
  [2, 'offer', 'Revision timetables', 'Study skills', ['revision', 'planning'], ANY, 'remote', 2],
  [10, 'request', 'Piano reading', 'Music', ['piano', 'sight reading'], WKND, 'in_person', 4],
  [4, 'request', 'Academic writing', 'Writing', ['essays', 'referencing'], EVE, 'remote', 9],
  [0, 'request', 'Lab report writing', 'Science', ['lab reports', 'writing'], EVE, 'remote', 12],
]

export function sampleMarket(now = Date.now()): {
  listings: Listing[]
  profiles: Map<string, Profile>
} {
  const profiles = new Map<string, Profile>(
    PEOPLE.map(([name, campus], i) => [
      `sample-${i}`,
      { id: `sample-${i}`, displayName: name, bio: '', campusLabel: campus, remotePreference: 'either', interests: [] },
    ]),
  )
  const listings = ROWS.map(([owner, kind, title, category, tags, slots, mode, days], i): Listing => ({
    id: `sample-listing-${i}`,
    ownerId: `sample-${owner}`,
    kind,
    title,
    category,
    tags,
    availabilitySlots: slots,
    deliveryMode: mode,
    status: 'active',
    sessionMinutes: 45,
    // Spread within the day so the tape has distinct times.
    createdAt: new Date(now - days * 86_400_000 - (i % 7) * 2_700_000 - 600_000).toISOString(),
  }))
  return { listings, profiles }
}
