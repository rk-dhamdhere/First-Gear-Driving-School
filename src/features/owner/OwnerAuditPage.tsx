import { useMemo, useState } from 'react'
import { Download, History, Search, ShieldCheck, X } from 'lucide-react'
import { useRoleStore } from '@/stores/roleStore'
import { useAuditStore, type AuditRecord } from '@/stores/auditStore'
import '@/styles/owner-audit.css'

function formatTimestamp(value: string) {
  const date = new Date(value)
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(date)
}

function valueText(value: unknown) {
  if (value === undefined || value === null || value === '') return '—'
  if (typeof value === 'string') return value
  return JSON.stringify(value)
}

function csvCell(value: unknown) {
  return `"${valueText(value).replaceAll('"', '""')}"`
}

function exportCsv(entries: AuditRecord[]) {
  const rows = [
    ['Actor', 'Action', 'Entity type', 'Entity', 'Entity ID', 'Timestamp', 'Before', 'After', 'Reason'],
    ...entries.map((entry) => [
      entry.actor,
      entry.action,
      entry.entityType,
      entry.entityLabel,
      entry.entityId,
      entry.timestamp,
      valueText(entry.before),
      valueText(entry.after),
      entry.reason ?? '',
    ]),
  ]
  const blob = new Blob([rows.map((row) => row.map(csvCell).join(',')).join('\r\n')], {
    type: 'text/csv;charset=utf-8',
  })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `firstgear-audit-trail-${new Date().toISOString().slice(0, 10)}.csv`
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000)
}

export default function OwnerAuditPage() {
  const activeRole = useRoleStore((state) => state.activeRole)
  const entries = useAuditStore((state) => state.entries)
  const [search, setSearch] = useState('')
  const [actorFilter, setActorFilter] = useState('all')
  const [actionFilter, setActionFilter] = useState('all')
  const [selectedEntity, setSelectedEntity] = useState<AuditRecord | null>(null)

  const actors = useMemo(() => [...new Set(entries.map((entry) => entry.actor))].sort(), [entries])
  const actions = useMemo(() => [...new Set(entries.map((entry) => entry.action))].sort(), [entries])
  const filteredEntries = useMemo(() => {
    const term = search.trim().toLowerCase()
    return [...entries]
      .sort((left, right) => right.timestamp.localeCompare(left.timestamp))
      .filter((entry) => {
        const matchesText = !term || `${entry.entityLabel} ${entry.entityType} ${entry.entityId}`.toLowerCase().includes(term)
        const matchesActor = actorFilter === 'all' || entry.actor === actorFilter
        const matchesAction = actionFilter === 'all' || entry.action === actionFilter
        return matchesText && matchesActor && matchesAction
      })
  }, [actionFilter, actorFilter, entries, search])

  if (activeRole !== 'owner') {
    return <main className="owner-audit-page"><p className="owner-audit-state owner-audit-state--error">Owner access is required to view the audit trail.</p></main>
  }

  function showEntityHistory(entry: AuditRecord) {
    setSelectedEntity(entry)
  }

  function entityHistory(entry: AuditRecord) {
    return [...entries]
      .filter((candidate) => candidate.entityType === entry.entityType && candidate.entityId === entry.entityId)
      .sort((left, right) => right.timestamp.localeCompare(left.timestamp))
  }

  return (
    <main className="owner-audit-page">
      <header className="owner-audit-heading">
        <div>
          <p>OWNER WORKSPACE / GOVERNANCE</p>
          <h1>Audit Trail</h1>
          <span>Append-only record of important workspace changes.</span>
        </div>
        <button className="owner-audit-export" disabled={!filteredEntries.length} onClick={() => exportCsv(filteredEntries)} type="button">
          <Download size={15} /> Export log
        </button>
      </header>

      <aside className="owner-audit-privacy-note">
        <ShieldCheck size={16} />
        <span>Read-only log. Document contents, signatures, and OTPs are redacted and never included.</span>
      </aside>

      <section aria-label="Audit trail filters" className="owner-audit-filters">
        <label className="owner-audit-search"><Search size={15} /><input aria-label="Filter by entity" onChange={(event) => setSearch(event.target.value)} placeholder="Search entity or ID" value={search} /></label>
        <label>Actor<select aria-label="Filter by actor" onChange={(event) => setActorFilter(event.target.value)} value={actorFilter}><option value="all">All actors</option>{actors.map((actor) => <option key={actor} value={actor}>{actor}</option>)}</select></label>
        <label>Action<select aria-label="Filter by action" onChange={(event) => setActionFilter(event.target.value)} value={actionFilter}><option value="all">All actions</option>{actions.map((action) => <option key={action} value={action}>{action}</option>)}</select></label>
        <span className="owner-audit-result-count">{filteredEntries.length} entries</span>
      </section>

      <section className="owner-audit-table-card">
        <div className="owner-audit-table-scroll">
          <table className="owner-audit-table">
            <thead><tr><th>Actor</th><th>Action</th><th>Entity</th><th>Timestamp</th><th>Before</th><th>After</th><th>Reason</th></tr></thead>
            <tbody>
              {filteredEntries.map((entry) => (
                <tr key={entry.id}>
                  <td><span className="owner-audit-actor">{entry.actor}</span></td>
                  <td><span className="owner-audit-action">{entry.action}</span></td>
                  <td><button className="owner-audit-entity" onClick={() => showEntityHistory(entry)} type="button">{entry.entityLabel}<small>{entry.entityType} · {entry.entityId}</small></button></td>
                  <td className="owner-audit-time">{formatTimestamp(entry.timestamp)}</td>
                  <td><code>{valueText(entry.before)}</code></td>
                  <td><code>{valueText(entry.after)}</code></td>
                  <td className="owner-audit-reason">{entry.reason ?? '—'}</td>
                </tr>
              ))}
              {!filteredEntries.length && <tr><td className="owner-audit-empty" colSpan={7}><History size={22} /><strong>No audit entries match these filters.</strong><span>Changes made through the demo workflows will be recorded here.</span></td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      {selectedEntity && (
        <div className="owner-audit-drawer-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedEntity(null) }}>
          <aside aria-labelledby="owner-audit-history-title" aria-modal="true" className="owner-audit-drawer" role="dialog">
            <header>
              <div><p>ENTITY HISTORY</p><h2 id="owner-audit-history-title">{selectedEntity.entityLabel}</h2><span>{selectedEntity.entityType} · {selectedEntity.entityId}</span></div>
              <button aria-label="Close entity history" onClick={() => setSelectedEntity(null)} type="button"><X size={18} /></button>
            </header>
            <div className="owner-audit-history-list">
              {entityHistory(selectedEntity).map((entry) => (
                <article className="owner-audit-history-entry" key={entry.id}>
                  <span className="owner-audit-history-marker" />
                  <div>
                    <div className="owner-audit-history-meta"><strong>{entry.action}</strong><time>{formatTimestamp(entry.timestamp)}</time></div>
                    <p>{entry.actor}{entry.reason ? ` · ${entry.reason}` : ''}</p>
                    <div className="owner-audit-history-values"><span><small>Before</small><code>{valueText(entry.before)}</code></span><span><small>After</small><code>{valueText(entry.after)}</code></span></div>
                  </div>
                </article>
              ))}
            </div>
            <footer>Read-only history · no edits or deletions</footer>
          </aside>
        </div>
      )}
    </main>
  )
}
