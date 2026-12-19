import { useState } from 'react'
import { demoRoles } from '@/lib/roles'
import { permissions } from '@/lib/permissions'
import type { AccessRole } from '@/lib/permissions'

const accessRoles: AccessRole[] = [...demoRoles, 'parent']
const roleLabels: Record<AccessRole, string> = {
  owner: 'Owner',
  officer: 'Officer',
  instructor: 'Instructor',
  learner: 'Learner',
  parent: 'Parent',
}

export function PermissionsPanel() {
  const [open, setOpen] = useState(false)

  if (!import.meta.env.DEV) return null

  return (
    <>
      <button
        aria-expanded={open}
        aria-haspopup="dialog"
        className="dev-access-toggle"
        onClick={() => setOpen((value) => !value)}
        type="button"
      >
        Access map
      </button>
      {open && (
        <section aria-label="Role access map" aria-modal="true" className="dev-access-panel" role="dialog">
          <header>
            <strong>Role access map</strong>
            <button aria-label="Close role access map" onClick={() => setOpen(false)} type="button">×</button>
          </header>
          <div className="dev-access-list">
            {accessRoles.map((role) => {
              const policy = permissions[role]
              return (
                <article key={role}>
                  <h3>{roleLabels[role]}</h3>
                  <p>{policy.description}</p>
                  <strong>Routes</strong>
                  <ul>{policy.routes.map((route) => <li key={route}>{route}</li>)}</ul>
                  <strong>Allowed actions</strong>
                  <ul>{policy.actions.map((action) => <li key={action}>{action}</li>)}</ul>
                  <strong>Data fields</strong>
                  <ul>{policy.dataFields.map((field) => <li key={field}>{field}</li>)}</ul>
                </article>
              )
            })}
          </div>
        </section>
      )}
    </>
  )
}
