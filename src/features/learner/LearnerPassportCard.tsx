import { useState } from 'react'
import { useLearnerPassportStore } from '@/stores/learnerPassportStore'
import { Can } from '@/components/shared/Can'
import { PhaseTwoChip } from '@/components/shared/PhaseTwoChip'

function formatExpiry(value: string) {
  return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
    .format(new Date(value))
}

export function LearnerPassportCard({
  learnerId,
  parentView,
}: {
  learnerId: string
  parentView: boolean
}) {
  const [now] = useState(() => Date.now())
  const record = useLearnerPassportStore((state) => state.records[learnerId])
  const setConsent = useLearnerPassportStore((state) => state.setConsent)
  const createLink = useLearnerPassportStore((state) => state.createLink)
  const revokeLink = useLearnerPassportStore((state) => state.revokeLink)
  const expired = Boolean(record?.expiresAt && now >= new Date(record.expiresAt).getTime())
  const active = Boolean(record?.linkToken && !record.revokedAt && !expired)
  const status = !record?.linkToken ? 'Not created' : record.revokedAt ? 'Revoked' : expired ? 'Expired' : 'Active'
  const shareUrl = record?.linkToken ? `https://passport.firstgear.demo/${record.linkToken}` : ''

  return (
    <section aria-label="Digital Driving Passport" className="learner-passport-card">
      <header>
        <div>
          <p>DIGITAL RECORD</p>
          <h2>Digital Driving Passport</h2>
        </div>
        <PhaseTwoChip />
      </header>
      <p className="learner-passport-description">
        Share a time-limited learner progress summary using a revocable link.
      </p>
      <Can
        action="passport.own.view"
        fallback={(
          <Can action="passport.authorizedStatus.view">
            <>
              <div className="learner-passport-status">
                <span>Link status</span><strong className={`is-${status.toLowerCase().replace(' ', '-')}`}>{status}</strong>
              </div>
              {record?.expiresAt && <p className="learner-passport-expiry">{expired ? 'Expired' : 'Expires'} {formatExpiry(record.expiresAt)}</p>}
            </>
          </Can>
        )}
      >
        <div className="learner-passport-status">
          <span>Link status</span><strong className={`is-${status.toLowerCase().replace(' ', '-')}`}>{status}</strong>
        </div>
        {record?.expiresAt && <p className="learner-passport-expiry">{expired ? 'Expired' : 'Expires'} {formatExpiry(record.expiresAt)}</p>}
      </Can>
      <Can
        action="passport.link.manage"
        fallback={<p className="learner-passport-permission">{parentView
          ? 'Switch to the learner profile to review consent and share-link controls.'
          : 'Passport sharing controls are available to the learner account only.'}</p>}
      >
        <label className="learner-passport-consent">
          <input
            checked={Boolean(record?.consentedAt)}
            onChange={(event) => setConsent(learnerId, event.currentTarget.checked)}
            type="checkbox"
          />
          <span>I consent to sharing this passport through a revocable link.</span>
        </label>
        {active && <code className="learner-passport-url">{shareUrl}</code>}
        <div className="learner-passport-actions">
          <button disabled={!record?.consentedAt} onClick={() => createLink(learnerId)} type="button">
            {record?.linkToken && !active ? 'Renew link' : 'Create link'}
          </button>
          {active && <button className="is-secondary" onClick={() => revokeLink(learnerId)} type="button">Revoke link</button>}
        </div>
      </Can>
    </section>
  )
}
