import { useState } from 'react'
import type { ReactNode } from 'react'
import {
  Badge,
  BottomSheet,
  Button,
  Checkbox,
  ConflictBanner,
  DataTable,
  Dialog,
  Drawer,
  EmptyState,
  ErrorState,
  Input,
  LoadingSkeleton,
  PageHeader,
  PermissionDenied,
  SearchInput,
  SegmentedControl,
  Select,
  Skeleton,
  StatRow,
  StatusBadge,
  Tabs,
  Textarea,
  Toast,
  type DataTableColumn,
  type StatusVariant,
} from '@/components/shared'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'

const colors = [
  { name: 'Ink', value: '#18181A' },
  { name: 'Secondary ink', value: '#55555A' },
  { name: 'Muted ink', value: '#8A8A8F' },
  { name: 'Line', value: '#E3E1DA' },
  { name: 'Canvas', value: '#F3F2EE' },
  { name: 'Surface', value: '#FFFFFF' },
  { name: 'Accent yellow', value: '#FFDD00' },
  { name: 'Success', value: '#1E7A4C' },
  { name: 'Warning', value: '#B26A00' },
  { name: 'Danger', value: '#C62828' },
  { name: 'Info', value: '#1F5FBF' },
]

type SampleLearner = {
  name: string
  phone: string
  course: string
  status: StatusVariant
  quota: string
  llStatus: string
  dues: string
}

const sampleLearners: SampleLearner[] = [
  {
    name: 'Aarav Patil',
    phone: '+91 90000 00001',
    course: '—',
    status: 'enquiry',
    quota: '—',
    llStatus: '—',
    dues: '—',
  },
  {
    name: 'Ananya Kulkarni',
    phone: '+91 90000 00002',
    course: '—',
    status: 'trial',
    quota: '—',
    llStatus: '—',
    dues: '—',
  },
  {
    name: 'Rohan Jadhav',
    phone: '+91 90000 00003',
    course: '—',
    status: 'enrolled',
    quota: '—',
    llStatus: '—',
    dues: '—',
  },
]

const learnerColumns: DataTableColumn<SampleLearner>[] = [
  { accessorKey: 'name', header: 'Name' },
  { accessorKey: 'phone', header: 'Phone' },
  { accessorKey: 'course', header: 'Course' },
  {
    accessorKey: 'status',
    header: 'Status',
    cell: ({ row }) => <StatusBadge variant={row.original.status} />,
  },
  { accessorKey: 'quota', header: 'Quota left' },
  { accessorKey: 'llStatus', header: 'LL status' },
  { accessorKey: 'dues', header: 'Dues' },
]

const tabs = [
  { id: 'overview', label: 'Overview' },
  { id: 'lessons', label: 'Lessons' },
  { id: 'documents', label: 'Documents' },
]

function SectionHeading({ title, description }: { title: string; description: string }) {
  return (
    <header className="w1-ds-section__heading">
      <h2>{title}</h2>
      <p>{description}</p>
    </header>
  )
}

function DemoPanel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="w1-ds-panel">
      <h3>{title}</h3>
      {children}
    </section>
  )
}

function DesignSystemPage() {
  const [courseType, setCourseType] = useState('Car')
  const [activeTab, setActiveTab] = useState('overview')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [retryCount, setRetryCount] = useState(0)
  const [exampleQuery, setExampleQuery] = useState('')

  return (
    <main className="w1-design-system">
      <div className="w1-ds-container w1-ds-stack">
        <PageHeader
          eyebrow="Design system"
          title="Shared components"
          description="Reusable controls, data displays, and screen states."
          actions={
            <Button onClick={() => setDialogOpen(true)} variant="primary">
              Preview dialog
            </Button>
          }
        />

        <section className="w1-ds-section">
          <SectionHeading
            title="Foundations"
            description="The shared palette and type scale used by the interface."
          />
          <div className="w1-ds-grid">
            <DemoPanel title="Color tokens">
              <div className="w1-ds-grid">
                {colors.map((color) => (
                  <div className="w1-color-swatch" key={color.name}>
                    <span
                      aria-hidden="true"
                      className="w1-color-swatch__chip"
                      style={{ backgroundColor: color.value }}
                    />
                    <span>
                      <span className="w1-color-swatch__name">{color.name}</span>
                      <span className="w1-color-swatch__value">{color.value}</span>
                    </span>
                  </div>
                ))}
              </div>
            </DemoPanel>
            <DemoPanel title="Type scale">
              <div className="w1-ds-panel__content--stack">
                <p style={{ fontSize: 'var(--w1-font-size-32)', fontWeight: 700, margin: 0 }}>
                  Overpass 32
                </p>
                <p style={{ fontSize: 'var(--w1-font-size-24)', fontWeight: 700, margin: 0 }}>
                  Overpass 24
                </p>
                <p style={{ fontSize: 'var(--w1-font-size-16)', margin: 0 }}>
                  Overpass 16
                </p>
                <p style={{ fontSize: 'var(--w1-font-size-14)', margin: 0 }}>
                  Overpass 14
                </p>
                <p style={{ fontSize: 'var(--w1-font-size-12)', margin: 0 }}>
                  Overpass 12
                </p>
              </div>
            </DemoPanel>
          </div>
        </section>

        <section className="w1-ds-section">
          <SectionHeading
            title="Actions and controls"
            description="Black is the default action; yellow marks a selected state or public enrol action."
          />
          <div className="w1-ds-grid">
            <DemoPanel title="Buttons">
              <div className="w1-ds-panel__content">
                <Button variant="primary">Primary</Button>
                <Button variant="outline">Secondary</Button>
                <Button variant="text">Ghost</Button>
                <Button variant="enrol">Enrol</Button>
                <Button disabled variant="primary">Disabled</Button>
              </div>
            </DemoPanel>
            <DemoPanel title="Segmented control">
              <SegmentedControl
                options={['Car', 'Two-wheeler']}
                value={courseType}
                onChange={setCourseType}
              />
            </DemoPanel>
            <DemoPanel title="Form controls">
              <div className="w1-ds-panel__content--stack">
                <label className="w1-field">
                  <span>Name</span>
                  <Input className="w1-control--public" placeholder="Enter a name" />
                </label>
                <label className="w1-field">
                  <span>Course</span>
                  <Select className="w1-control--public" defaultValue="">
                    <option disabled value="">Choose a course</option>
                    <option value="car">Car</option>
                    <option value="two-wheeler">Two-wheeler</option>
                  </Select>
                </label>
                <label className="w1-field">
                  <span>Note</span>
                  <Textarea placeholder="Add a note" />
                </label>
                <label className="w1-checkbox-row">
                  <Checkbox />
                  <span>Woman instructor preferred</span>
                </label>
              </div>
            </DemoPanel>
            <DemoPanel title="Search">
              <SearchInput
                label="Search learners"
                placeholder="Search by name or phone"
                value={exampleQuery}
                onChange={setExampleQuery}
              />
            </DemoPanel>
          </div>
        </section>

        <section className="w1-ds-section">
          <SectionHeading
            title="Navigation and status"
            description="Tabs use an underline; status indicators use a dot and text."
          />
          <div className="w1-ds-grid">
            <DemoPanel title="Tabs">
              <Tabs label="Learner sections" tabs={tabs} value={activeTab} onChange={setActiveTab} />
              <p className="w1-demo-note">Selected: {tabs.find((tab) => tab.id === activeTab)?.label}</p>
            </DemoPanel>
            <DemoPanel title="Badges">
              <div className="w1-ds-panel__content">
                <Badge>Neutral</Badge>
                <Badge tone="success">Verified</Badge>
                <Badge tone="warning">Pending</Badge>
                <Badge tone="danger">Overdue</Badge>
                <Badge tone="info">In progress</Badge>
              </div>
              <div className="w1-ds-panel__content">
                <StatusBadge variant="enquiry" />
                <StatusBadge variant="trial" />
                <StatusBadge variant="enrolled" />
                <StatusBadge variant="cold" />
              </div>
            </DemoPanel>
            <DemoPanel title="Stat row">
              <StatRow
                items={[
                  { label: 'Enquiries', value: '—', delta: 'No total configured' },
                  { label: 'Lessons', value: '—', delta: 'No total configured' },
                  { label: 'Dues', value: '—', delta: 'No total configured' },
                ]}
              />
            </DemoPanel>
            <DemoPanel title="Toast">
              <Toast title="Saved" message="The action completed." tone="success" />
            </DemoPanel>
          </div>
        </section>

        <section className="w1-ds-section">
          <SectionHeading
            title="Data table"
            description="Sortable records with a sticky header, compact rows, and right-aligned numeric values."
          />
          <DataTable
            columns={learnerColumns}
            data={sampleLearners}
            emptyMessage="No learners match this search."
            searchPlaceholder="Search learners"
          />
        </section>

        <section className="w1-ds-section">
          <SectionHeading
            title="Screen states"
            description="Loading, empty, error, and conflict states share the same flat panel treatment."
          />
          <div className="w1-ds-grid">
            <DemoPanel title="Loading">
              <LoadingSkeleton />
              <Skeleton lines={2} />
            </DemoPanel>
            <DemoPanel title="Empty">
              <EmptyState
                title="No documents yet"
                description="Uploaded documents will appear here."
                action={<Button variant="outline">Upload document</Button>}
              />
            </DemoPanel>
            <DemoPanel title="Error">
              <ErrorState
                description={retryCount === 0 ? 'Records could not be loaded.' : 'Retry requested.'}
                onRetry={() => setRetryCount((count) => count + 1)}
              />
            </DemoPanel>
            <DemoPanel title="Permission denied">
              <PermissionDenied />
            </DemoPanel>
            <DemoPanel title="Conflict">
              <ConflictBanner
                title="Schedule conflict"
                description="Review the selected time before confirming."
                actionLabel="Review"
                onAction={() => setActiveTab('lessons')}
              />
            </DemoPanel>
          </div>
        </section>

        <section className="w1-ds-section">
          <SectionHeading
            title="Panels and confirmation"
            description="Drawers and sheets use the same surface and border tokens."
          />
          <div className="w1-ds-grid">
            <DemoPanel title="Dialog">
              <Dialog
                title="Confirm action"
                description="Review the details before continuing."
                actions={<Button variant="outline">Cancel</Button>}
              >
                Dialog content
              </Dialog>
            </DemoPanel>
            <DemoPanel title="Drawer">
              <Drawer
                title="Learner details"
                description="A right-side panel for related information."
                actions={<Button variant="text">Close</Button>}
              >
                Drawer content
              </Drawer>
            </DemoPanel>
            <DemoPanel title="Bottom sheet">
              <BottomSheet
                title="Quick actions"
                description="A compact panel for small screens."
                actions={<Button variant="outline">Done</Button>}
              >
                Sheet content
              </BottomSheet>
            </DemoPanel>
            <DemoPanel title="Confirmation dialog">
              <Button onClick={() => setDialogOpen(true)} variant="primary">
                Open confirmation
              </Button>
              <ConfirmDialog
                open={dialogOpen}
                onOpenChange={setDialogOpen}
                onConfirm={() => setDialogOpen(false)}
                title="Confirm action"
                description="This is a preview of the confirmation dialog."
              />
            </DemoPanel>
          </div>
        </section>
      </div>
    </main>
  )
}

export default DesignSystemPage
