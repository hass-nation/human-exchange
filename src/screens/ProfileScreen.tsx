import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { ErrorBox } from '../components/ui'
import { saveMyProfile } from '../lib/data'
import { useSession } from '../lib/session'
import type { DeliveryMode } from '../lib/types'
import { DELIVERY_LABELS } from '../lib/types'

export default function ProfileScreen({ onboarding = false }: { onboarding?: boolean }) {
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

  const nameError =
    displayName.trim().length === 0
      ? 'Add a display name.'
      : displayName.trim().length > 40
        ? 'Keep your display name under 40 characters.'
        : null

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (nameError) {
      setError(nameError)
      return
    }
    setBusy(true)
    setError(null)
    setSaved(false)
    try {
      const p = await saveMyProfile({
        displayName,
        bio,
        campusLabel: campusLabel || null,
        remotePreference,
        interests: interests
          .split(',')
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean),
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
      <h1>{onboarding ? 'Set up your profile' : 'Your profile'}</h1>
      {onboarding && (
        <p className="lead">
          Other signed-in students see this when you match. Keep it broad: no phone numbers,
          emails or exact locations.
        </p>
      )}
      <form className="card form" onSubmit={submit} noValidate>
        <label>
          Display name
          <input
            value={displayName}
            maxLength={40}
            onChange={(e) => setDisplayName(e.target.value)}
            aria-invalid={Boolean(error && nameError)}
            required
          />
        </label>
        <label>
          Short bio
          <textarea
            value={bio}
            maxLength={280}
            rows={3}
            placeholder="What you study, what you enjoy helping with."
            onChange={(e) => setBio(e.target.value)}
          />
          <span className="hint">{280 - bio.length} characters left</span>
        </label>
        <label>
          Interests <span className="optional">comma-separated</span>
          <input
            value={interests}
            placeholder="python, careers, spanish"
            onChange={(e) => setInterests(e.target.value)}
          />
        </label>
        <label>
          Campus <span className="optional">optional, broad only</span>
          <input
            value={campusLabel}
            maxLength={40}
            placeholder="e.g. Main campus"
            onChange={(e) => setCampusLabel(e.target.value)}
          />
        </label>
        <fieldset>
          <legend>How do you prefer to meet?</legend>
          <div className="choices">
            {(Object.keys(DELIVERY_LABELS) as DeliveryMode[]).map((m) => (
              <label key={m} className="choice">
                <input
                  type="radio"
                  name="remote_preference"
                  checked={remotePreference === m}
                  onChange={() => setRemotePreference(m)}
                />
                {DELIVERY_LABELS[m]}
              </label>
            ))}
          </div>
        </fieldset>

        {error && <ErrorBox message={error} />}
        {saved && !onboarding && (
          <p className="success" role="status">
            Profile saved.
          </p>
        )}
        <button className="btn btn-primary" disabled={busy}>
          {busy ? 'Saving…' : onboarding ? 'Continue' : 'Save profile'}
        </button>
      </form>
    </section>
  )
}
