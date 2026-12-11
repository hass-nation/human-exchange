import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { ErrorBox, Notice, useTitle } from '../components/ui'
import { normalizeInterests, saveMyProfile } from '../lib/data'
import { useSession } from '../lib/session'
import type { DeliveryMode } from '../lib/types'
import { DELIVERY_LABELS, LIMITS } from '../lib/types'

export default function ProfileScreen({ onboarding = false }: { onboarding?: boolean }) {
  useTitle(onboarding ? 'Set up your profile' : 'Your profile')
  const { profile, setProfile } = useSession()
  const navigate = useNavigate()
  const [displayName, setDisplayName] = useState(profile?.displayName ?? '')
  const [bio, setBio] = useState(profile?.bio ?? '')
  const [campusLabel, setCampusLabel] = useState(profile?.campusLabel ?? '')
  const [remotePreference, setRemotePreference] = useState<DeliveryMode>(
    profile?.remotePreference ?? 'either',
  )
  const [interests, setInterests] = useState((profile?.interests ?? []).join(', '))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    const name = displayName.trim()
    if (!name) return setError('Add a display name.')
    if (name.length > LIMITS.displayName) return setError(`Keep your display name under ${LIMITS.displayName} characters.`)
    const interestList = normalizeInterests(interests.split(','))
    if (interestList.length > LIMITS.interests) return setError(`Pick up to ${LIMITS.interests} interests.`)
    if (interestList.some((i) => i.length > LIMITS.interest))
      return setError(`Keep each interest under ${LIMITS.interest} characters.`)
    setBusy(true)
    setError(null)
    setSaved(false)
    try {
      const p = await saveMyProfile({
        displayName,
        bio,
        campusLabel: campusLabel || null,
        remotePreference,
        interests: interestList,
      })
      setProfile(p)
      setSaved(true)
      if (onboarding) navigate('/skills')
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="narrow">
      <div className="section-heading">
        <div>
          <p className="eyebrow">{onboarding ? 'Step 1 of 2' : 'Visible to signed-in students'}</p>
          <h2>{onboarding ? 'Set up your profile' : 'Your profile'}</h2>
        </div>
      </div>
      <form className="listing-form" onSubmit={submit} noValidate>
        <div className="form-intro">
          <span className="form-icon" aria-hidden="true">◎</span>
          <div>
            <h3>Keep it broad</h3>
            <p>No phone numbers, emails or exact locations. Arrange details privately after you match.</p>
          </div>
        </div>
        <div className="form-grid">
          <label>
            Display name
            <input
              value={displayName}
              maxLength={LIMITS.displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              aria-invalid={Boolean(error && !displayName.trim())}
            />
          </label>
          <label>
            Campus (optional, broad)
            <input
              value={campusLabel}
              maxLength={LIMITS.campus}
              placeholder="e.g. Main campus"
              onChange={(e) => setCampusLabel(e.target.value)}
            />
          </label>
          <label className="span-2">
            Short bio
            <textarea
              value={bio}
              maxLength={LIMITS.bio}
              rows={3}
              placeholder="What you study, what you enjoy helping with."
              onChange={(e) => setBio(e.target.value)}
            />
            <span className="hint">{LIMITS.bio - bio.length} characters left</span>
          </label>
          <label className="span-2">
            Interests (optional)
            <input
              value={interests}
              placeholder="e.g. python, design, study habits"
              onChange={(e) => setInterests(e.target.value)}
            />
            <span className="hint">
              Separate with commas. Up to {LIMITS.interests}; {normalizeInterests(interests.split(',')).length} so far.
            </span>
          </label>
          <label className="span-2">
            How do you prefer to meet?
            <select
              value={remotePreference}
              onChange={(e) => setRemotePreference(e.target.value as DeliveryMode)}
            >
              {(Object.keys(DELIVERY_LABELS) as DeliveryMode[]).map((m) => (
                <option key={m} value={m}>
                  {DELIVERY_LABELS[m]}
                </option>
              ))}
            </select>
          </label>
        </div>
        {error && <ErrorBox message={error} />}
        {saved && !onboarding && <Notice onDismiss={() => setSaved(false)}>Profile saved.</Notice>}
        <div className="form-actions">
          <span>Only your display name, bio, interests and broad campus are shared.</span>
          <button className="button button-dark" disabled={busy}>
            {busy ? 'Saving…' : onboarding ? 'Continue' : 'Save profile'} <span>→</span>
          </button>
        </div>
      </form>
    </section>
  )
}
