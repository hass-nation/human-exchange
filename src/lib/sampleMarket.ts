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

/**
 * Older history (15 to 90 days ago) so the price chart has a trend to show.
 * Deterministic: the same seed gives the same market on every load. Each
 * category has a share of requests that drifts over time, so some skills get
 * scarcer (Programming, Careers) and others more plentiful (Languages).
 */
const HISTORY: Record<string, { titles: [string, string[]][]; wantShare: [number, number]; perWeek: number }> = {
  Programming: { titles: [['Python basics', ['python']], ['JavaScript', ['javascript']], ['SQL', ['sql']], ['Git', ['git']]], wantShare: [0.45, 0.75], perWeek: 4 },
  Careers: { titles: [['CV review', ['cv']], ['Interview practice', ['interviews']], ['Cover letters', ['applications']]], wantShare: [0.5, 0.7], perWeek: 2.5 },
  Maths: { titles: [['Calculus', ['calculus']], ['Statistics', ['statistics']], ['Linear algebra', ['matrices']]], wantShare: [0.55, 0.5], perWeek: 2.5 },
  Languages: { titles: [['Spanish', ['spanish']], ['French', ['french']], ['Mandarin', ['mandarin']]], wantShare: [0.55, 0.25], perWeek: 2.5 },
  Writing: { titles: [['Essay feedback', ['essays']], ['Proofreading', ['editing']]], wantShare: [0.5, 0.65], perWeek: 1.5 },
  Design: { titles: [['Figma', ['figma']], ['Poster design', ['branding']]], wantShare: [0.4, 0.5], perWeek: 1.2 },
  Music: { titles: [['Guitar', ['guitar']], ['Piano', ['piano']]], wantShare: [0.5, 0.45], perWeek: 0.8 },
  Science: { titles: [['Chemistry', ['chemistry']], ['Physics', ['physics']]], wantShare: [0.6, 0.6], perWeek: 0.8 },
  'Study skills': { titles: [['Revision plans', ['revision']], ['Note-taking', ['notes']]], wantShare: [0.4, 0.45], perWeek: 0.8 },
}

function mulberry32(seed: number) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function history(now: number): Listing[] {
  const rand = mulberry32(20261211)
  const out: Listing[] = []
  const slots = [EVE, DAY, WKND, ANY]
  const modes: DeliveryMode[] = ['remote', 'in_person', 'either']
  for (const [category, h] of Object.entries(HISTORY)) {
    for (let day = 90; day >= 15; day--) {
      // Expected listings per day, with a little weekly rhythm.
      const expected = (h.perWeek / 7) * (1 + 0.4 * Math.sin(day / 3))
      let count = 0
      let r = rand()
      while (r < expected / (count + 1) && count < 4) {
        count += 1
        r = rand()
      }
      for (let k = 0; k < count; k++) {
        const progress = 1 - (day - 15) / 75 // 0 at 90 days ago, 1 at 15 days ago
        const share = h.wantShare[0] + (h.wantShare[1] - h.wantShare[0]) * progress
        const [title, tags] = h.titles[Math.floor(rand() * h.titles.length)]
        out.push({
          id: `sample-history-${out.length}`,
          ownerId: `sample-${Math.floor(rand() * PEOPLE.length)}`,
          kind: rand() < share ? 'request' : 'offer',
          title,
          category,
          tags,
          availabilitySlots: slots[Math.floor(rand() * slots.length)],
          deliveryMode: modes[Math.floor(rand() * modes.length)],
          status: 'active',
          sessionMinutes: 45,
          createdAt: new Date(now - day * 86_400_000 - Math.floor(rand() * 86_400_000)).toISOString(),
        })
      }
    }
  }
  return out
}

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
  return { listings: [...listings, ...history(now)], profiles }
}
