import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Can } from '@/components/shared/Can'
import { api } from '@/lib/api'
import { prettyDate } from '@/lib/time'
import { useLearnerPortalStore } from '@/stores/learnerPortalStore'

const daysValid = 30

export function LearnerPassportCard({ enrollmentId }: { enrollmentId: string | null }) {
  const [consent, setConsent] = useState(false)
  // The server keeps only a hash of the link, so it can be shown just once: right after it is made.
  const create = useMutation({ mutationFn: () => api.createPassport(enrollmentId ?? '', daysValid) })
  const isLearner = useLearnerPortalStore((state) => state.account?.type === 'learner')
  const links = useQuery({ queryKey: ['passports', enrollmentId], queryFn: () => api.getPassports(enrollmentId ?? ''), enabled: isLearner && Boolean(enrollmentId) })
  const revoke = useMutation({
    mutationFn: api.revokePassport,
    onSuccess: (_, id) => { if (id === create.data?.id) create.reset() },
  })
  const error = create.error ?? revoke.error ?? links.error
  const otherLinks = links.data?.filter((link) => link.id !== create.data?.id) ?? []

  return (
    <section aria-label="Digital Driving Passport" className="learner-passport-card">
      <header>
        <div>
          <p>DIGITAL RECORD</p>
          <h2>Digital Driving Passport</h2>
        </div>
      </header>
      <p className="learner-passport-description">
        Share a summary of your finished course through a link that works for {daysValid} days. Your instructor signs off the course first.
      </p>
      <Can
        action="passport.link.manage"
        fallback={<p className="learner-passport-permission">Passport sharing controls are available to the learner account only.</p>}
      >
        {create.data ? (
          <>
            <p className="learner-passport-expiry">Copy this link now, it is not shown again. Expires {prettyDate(create.data.expires_at)}.</p>
            <code className="learner-passport-url">{`${window.location.origin}/passport/${create.data.token}`}</code>
            <div className="learner-passport-actions">
              <button className="is-secondary" disabled={revoke.isPending} onClick={() => revoke.mutate(create.data.id)} type="button">Revoke link</button>
            </div>
          </>
        ) : (
          <>
            <label className="learner-passport-consent">
              <input checked={consent} onChange={(event) => setConsent(event.currentTarget.checked)} type="checkbox" />
              <span>I consent to sharing this passport through a revocable link.</span>
            </label>
            <div className="learner-passport-actions">
              <button disabled={!consent || !enrollmentId || create.isPending} onClick={() => create.mutate()} type="button">Create link</button>
            </div>
          </>
        )}
        {otherLinks.map((link) => (
          <div className="learner-passport-actions" key={link.id}>
            <span className="learner-passport-expiry">An earlier link works until {prettyDate(link.expires_at)}.</span>
            <button className="is-secondary" disabled={revoke.isPending} onClick={() => revoke.mutate(link.id)} type="button">Revoke link</button>
          </div>
        ))}
        {error && <p className="learner-passport-permission" role="alert">{error.message}</p>}
      </Can>
    </section>
  )
}
