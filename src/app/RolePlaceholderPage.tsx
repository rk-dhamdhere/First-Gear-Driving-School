import { useQuery } from '@tanstack/react-query'
import { useParams } from 'react-router-dom'
import { roleLabels, roleNavigation } from '@/config/roleNavigation'
import { api } from '@/lib/api'
import { roleBasePaths, type DemoRole } from '@/lib/roles'
import { PageQueryState } from '@/components/shared/PageQueryState'
import { EmptyState } from '@/components/shared/EmptyState'

function RolePlaceholderPage({ role }: { role: DemoRole }) {
  const { page } = useParams()
  const navigation = roleNavigation[role]
  const currentPage = navigation.find((item, index) => {
    if (!page) return index === 0
    return item.segment === page
  })
  const { data: metrics, isError, isPending, error, refetch } = useQuery({
    queryKey: ['role-overview', role],
    queryFn: () => api.getRoleOverview(role),
    staleTime: 30_000,
  })

  if (!currentPage) {
    return (
      <EmptyState description="That workspace section is not available." title="Page not found" />
    )
  }

  const pageState = (isPending || isError) && <PageQueryState
    className="role-page"
    error={isError ? error ?? new Error('Workspace data is unavailable.') : undefined}
    errorTitle="Could not load workspace data"
    isPending={isPending}
    loadingLabel="Loading workspace data"
    onRetry={() => { void refetch() }}
  />
  if (pageState) return pageState

  return (
    <div className="role-page">
      <header className="role-page-heading">
        <div>
          <p className="role-eyebrow">{roleLabels[role]} workspace · Pune demo</p>
          <h1>{currentPage.label}</h1>
          <p>Workspace preview · connected to the async mock API.</p>
        </div>
        <span className="role-page-tag">PLACEHOLDER</span>
      </header>

      {metrics && (
        <section aria-label={`${roleLabels[role]} overview metrics`} className="role-metrics-grid">
          {metrics.length ? metrics.map((metric) => (
            <article className="role-metric-card" key={metric.label}>
              <span>{metric.label}</span>
              <strong>{metric.value}</strong>
              <small>{metric.detail}</small>
            </article>
          )) : <EmptyState description="No workspace metrics are available yet." title="No metrics found" />}
        </section>
      )}

      <section aria-label={`${currentPage.label} placeholder`} className="role-placeholder-panel">
        <span aria-hidden="true" className="role-placeholder-icon">{currentPage.label.slice(0, 1)}</span>
        <div>
          <h2>{currentPage.label} tools are coming next.</h2>
          <p>
            This role shell is ready for the {currentPage.label.toLowerCase()} workflow.
            The figures above are sample data and are not connected to live records.
          </p>
        </div>
        <span className="role-api-path">{roleBasePaths[role]}</span>
      </section>
    </div>
  )
}

export default RolePlaceholderPage
