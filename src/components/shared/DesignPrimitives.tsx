import type {
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from 'react'

export function Input({ className = '', ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`w1-control w1-input ${className}`} />
}

export function Select({
  children,
  className = '',
  ...props
}: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select {...props} className={`w1-control w1-select ${className}`}>
      {children}
    </select>
  )
}

export function Textarea({ className = '', ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={`w1-control w1-textarea ${className}`} />
}

export function Checkbox({
  className = '',
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  return <input {...props} className={`w1-checkbox ${className}`} type="checkbox" />
}

export type BadgeTone = 'neutral' | 'success' | 'warning' | 'danger' | 'info'

interface BadgeProps {
  children: ReactNode
  tone?: BadgeTone
  className?: string
}

export function Badge({ children, tone = 'neutral', className = '' }: BadgeProps) {
  return (
    <span className={`w1-badge ${className}`} data-tone={tone}>
      <span aria-hidden="true" className="w1-badge__dot" />
      {children}
    </span>
  )
}

interface TabsProps {
  tabs: { id: string; label: string }[]
  value: string
  onChange: (value: string) => void
  label: string
}

export function Tabs({ tabs, value, onChange, label }: TabsProps) {
  return (
    <div aria-label={label} className="w1-tabs" role="tablist">
      {tabs.map((tab) => (
        <button
          aria-selected={value === tab.id}
          className="w1-tabs__tab"
          key={tab.id}
          onClick={() => onChange(tab.id)}
          role="tab"
          type="button"
        >
          {tab.label}
        </button>
      ))}
    </div>
  )
}

export interface StatRowItem {
  label: string
  value: ReactNode
  delta?: ReactNode
}

export function StatRow({ items, className = '' }: { items: StatRowItem[]; className?: string }) {
  return (
    <dl className={`w1-stat-row ${className}`}>
      {items.map((item) => (
        <div className="w1-stat-row__item" key={item.label}>
          <dt>{item.label}</dt>
          <dd className="w1-stat-row__value">{item.value}</dd>
          {item.delta && <dd className="w1-stat-row__delta">{item.delta}</dd>}
        </div>
      ))}
    </dl>
  )
}

interface SurfacePanelProps {
  title: string
  description?: string
  children?: ReactNode
  actions?: ReactNode
  className?: string
}

function SurfacePanel({
  title,
  description,
  children,
  actions,
  className = '',
  element: Element,
}: SurfacePanelProps & { element: 'section' | 'aside' | 'dialog'; className: string }) {
  const PanelElement = Element === 'dialog' ? 'section' : Element

  return (
    <PanelElement
      aria-label={title}
      aria-modal={Element === 'dialog' ? false : undefined}
      className={`w1-surface-panel ${className}`}
      role={Element === 'dialog' ? 'dialog' : undefined}
    >
      <header className="w1-surface-panel__header">
        <div>
          <h3>{title}</h3>
          {description && <p>{description}</p>}
        </div>
        {actions && <div className="w1-surface-panel__actions">{actions}</div>}
      </header>
      {children && <div className="w1-surface-panel__body">{children}</div>}
    </PanelElement>
  )
}

export function Dialog(props: SurfacePanelProps) {
  return <SurfacePanel {...props} className={`w1-dialog ${props.className ?? ''}`} element="dialog" />
}

export function Drawer(props: SurfacePanelProps) {
  return <SurfacePanel {...props} className={`w1-drawer ${props.className ?? ''}`} element="aside" />
}

export function BottomSheet(props: SurfacePanelProps) {
  return <SurfacePanel {...props} className={`w1-bottom-sheet ${props.className ?? ''}`} element="section" />
}

export function Toast({
  title,
  message,
  tone = 'info',
  className = '',
}: {
  title: string
  message: string
  tone?: Exclude<BadgeTone, 'neutral'>
  className?: string
}) {
  return (
    <div aria-live="polite" className={`w1-toast ${className}`} data-tone={tone} role="status">
      <span aria-hidden="true" className="w1-toast__dot" />
      <div>
        <p className="w1-toast__title">{title}</p>
        <p className="w1-toast__message">{message}</p>
      </div>
    </div>
  )
}
