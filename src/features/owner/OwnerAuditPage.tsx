import { useState } from 'react'
import { useInfiniteQuery } from '@tanstack/react-query'
import { Download, History, Search, ShieldCheck } from 'lucide-react'
import { api } from '@/lib/api'
import { saveFile } from '@/lib/http'
import { prettyDate, schoolDate } from '@/lib/time'
import { PageQueryState } from '@/components/shared/PageQueryState'
import type { AuditEvent } from '@/types/domain'
import '@/styles/owner-audit.css'

const pageSize = 200
const timestamp = (at: string) => prettyDate(at, { dateStyle: 'medium', timeStyle: 'medium' })
const actorOf = (entry: AuditEvent) => entry.actor_name ?? 'System'
// A leading =, +, - or @ would run as a formula when the file is opened in Excel.
const csvCell = (value: string) => `"${value.replace(/^(?=[=+\-@\t\r])/, "'").replaceAll('"', '""')}"`

function exportCsv(entries: AuditEvent[]) {
  const rows = [
    ['Actor', 'Action', 'Entity type', 'Entity ID', 'Timestamp', 'Details'],
    ...entries.map((entry) => [actorOf(entry), entry.action, entry.entity_type, entry.entity_id, entry.created_at, JSON.stringify(entry.details)]),
  ]
  saveFile(new Blob([rows.map((row) => row.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }), `firstgear-audit-trail-${schoolDate()}.csv`)
}

export default function OwnerAuditPage() {
  const query = useInfiniteQuery({
    queryKey: ['audit-events'],
    queryFn: ({ pageParam }) => api.getAuditEvents(pageParam, pageSize),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => last.items.length === pageSize ? pages.length * pageSize : undefined,
  })
  const [search, setSearch] = useState('')
  const [actorFilter, setActorFilter] = useState('all')
  const [actionFilter, setActionFilter] = useState('all')

  if (!query.data) return <PageQueryState
    className="owner-audit-page"
    error={query.error}
    errorTitle="Could not load the audit trail"
    isPending={query.isPending}
    loadingLabel="Loading the audit trail"
    onRetry={() => { void query.refetch() }}
  />

  const entries = query.data.pages.flatMap((page) => page.items)
  const total = query.data.pages[0].total
  const actors = [...new Set(entries.map(actorOf))].sort()
  const actions = [...new Set(entries.map((entry) => entry.action))].sort()
  const term = search.trim().toLowerCase()
  const filtered = entries.filter((entry) => (!term || `${entry.entity_type} ${entry.entity_id} ${entry.action}`.toLowerCase().includes(term))
    && (actorFilter === 'all' || actorOf(entry) === actorFilter)
    && (actionFilter === 'all' || entry.action === actionFilter))

  return (
    <main className="owner-audit-page">
      <header className="owner-audit-heading">
        <div>
          <p>OWNER WORKSPACE / GOVERNANCE</p>
          <h1>Audit Trail</h1>
          <span>Append-only record of important workspace changes.</span>
        </div>
        <button className="owner-audit-export" disabled={!filtered.length} onClick={() => exportCsv(filtered)} type="button">
          <Download size={15} /> Export these rows
        </button>
      </header>

      <aside className="owner-audit-privacy-note">
        <ShieldCheck size={16} />
        <span>Read-only. The database refuses to change or delete these rows.</span>
      </aside>

      <section aria-label="Audit trail filters" className="owner-audit-filters">
        <label className="owner-audit-search"><Search size={15} /><input aria-label="Filter by entity" onChange={(event) => setSearch(event.target.value)} placeholder="Search entity or ID" value={search} /></label>
        <label>Actor<select aria-label="Filter by actor" onChange={(event) => setActorFilter(event.target.value)} value={actorFilter}><option value="all">All actors</option>{actors.map((actor) => <option key={actor} value={actor}>{actor}</option>)}</select></label>
        <label>Action<select aria-label="Filter by action" onChange={(event) => setActionFilter(event.target.value)} value={actionFilter}><option value="all">All actions</option>{actions.map((action) => <option key={action} value={action}>{action}</option>)}</select></label>
        <span className="owner-audit-result-count">{filtered.length} shown · {entries.length} of {total} loaded</span>
      </section>

      <section className="owner-audit-table-card">
        <div className="owner-audit-table-scroll">
          <table className="owner-audit-table">
            <thead><tr><th>Actor</th><th>Action</th><th>Entity</th><th>Timestamp</th><th>Details</th></tr></thead>
            <tbody>
              {filtered.map((entry) => (
                <tr key={entry.id}>
                  <td><span className="owner-audit-actor">{actorOf(entry)}</span></td>
                  <td><span className="owner-audit-action">{entry.action}</span></td>
                  <td><button className="owner-audit-entity" onClick={() => setSearch(entry.entity_id)} title="Show everything about this one" type="button">{entry.entity_type}<small>{entry.entity_id}</small></button></td>
                  <td className="owner-audit-time">{timestamp(entry.created_at)}</td>
                  <td><code>{Object.keys(entry.details).length ? JSON.stringify(entry.details) : '—'}</code></td>
                </tr>
              ))}
              {!filtered.length && <tr><td className="owner-audit-empty" colSpan={5}><History size={22} /><strong>No audit entries match.</strong></td></tr>}
            </tbody>
          </table>
        </div>
      </section>
      {query.hasNextPage && <button className="owner-audit-export" disabled={query.isFetching} onClick={() => { void query.fetchNextPage() }} type="button">Load older entries</button>}
    </main>
  )
}
