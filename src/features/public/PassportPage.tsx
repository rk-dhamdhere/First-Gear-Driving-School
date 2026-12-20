import { useQuery } from '@tanstack/react-query'
import { useParams } from 'react-router-dom'
import { PageQueryState } from '@/components/shared/PageQueryState'
import { api } from '@/lib/api'
import { prettyDate } from '@/lib/time'
import '@/styles/learner-portal.css'

export default function PassportPage() {
  const { token = '' } = useParams()
  const { data, error, isPending, refetch } = useQuery({ queryKey: ['passport', token], queryFn: () => api.viewPassport(token) })
  if (!data) {
    return <PageQueryState className="learner-portal-page" error={error} errorTitle="This passport link does not work" isPending={isPending} loadingLabel="Loading passport" onRetry={() => { void refetch() }} />
  }
  const facts = [
    ['Hours driven', data.hours_driven],
    ['Distance', data.km_logged === null ? 'Not recorded' : `${data.km_logged} km`],
    ['Simulator hours', data.simulator_hours],
    ['Theory tests passed', `${data.mock_tests.filter((test) => test.passed).length} of ${data.mock_tests.length}`],
  ]
  return (
    <main className="learner-portal-page">
      <header className="learner-portal-heading">
        <p className="learner-portal-eyebrow">Digital Driving Passport</p>
        <h1>{data.learner_name}</h1>
        <p>{data.package_name}</p>
      </header>
      <section aria-label="Training summary" className="learner-portal-metrics">
        {facts.map(([label, value]) => <article key={label}><small>{label}</small><strong>{value}</strong></article>)}
      </section>
      <section className="learner-passport-card">
        <h2>Signed off by {data.sign_off.instructor_name}</h2>
        <p className="learner-passport-description">{prettyDate(data.sign_off.signed_at)}{data.sign_off.public_note && ` · ${data.sign_off.public_note}`}</p>
        <p className="learner-passport-expiry">This link expires {prettyDate(data.expires_at)}.</p>
      </section>
    </main>
  )
}
