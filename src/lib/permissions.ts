import type { DemoRole } from '@/lib/roles'

export type AccessRole = DemoRole | 'parent'


export const permissionActions = [
  'enquiry.manage',
  'learner.directory.view',
  'learner.ownProfile.view',
  'learner.authorizedProfile.view',
  'lesson.schedule.view',
  'lesson.ownSchedule.view',
  'lesson.book',
  'lesson.reschedule',
  'lesson.start',
  'lesson.complete',
  'lesson.status.change',
  'scorecard.submit',
  'note.internal.view',
  'note.internal.write',
  'payment.ledger.view',
  'payment.record',
  'payment.reverseViaAdjustment',
  'payment.delete',
  'payment.invoice.gst.view',
  'document.verify',
  'document.upload.own',
  'passport.own.view',
  'passport.link.manage',
  'passport.authorizedStatus.view',
  'rto.pipeline.view',
  'rto.date.edit',
  'rto.result.edit',
  'fleet.operational.view',
  'fleet.cost.view',
  'fleet.assignedVehicle.view',
  'school.revenue.view',
  'owner.profit.view',
  'owner.payroll.view',
  'owner.payroll.approve',
  'staff.roles.manage',
  'audit.view',
  'audit.export',
  'breakdown.sos.send',
  'practice.use',
] as const

export type PermissionAction = (typeof permissionActions)[number]

export const permissionDataFields = [
  'learner.directory',
  'learner.ownProfile',
  'learner.authorizedProfile',
  'learner.publicNotes',
  'learner.internalNotes',
  'lesson.allSchedules',
  'lesson.ownSchedule',
  'instructor.allSchedules',
  'instructor.ownSchedule',
  'instructor.pay',
  'payment.ownRecords',
  'payment.allRecords',
  'payment.gstBilling',
  'documents.own',
  'passport.ownRecord',
  'passport.authorizedStatus',
  'rto.records',
  'rto.dates',
  'fleet.operational',
  'fleet.assignedVehicle',
  'fleet.financial',
  'school.revenue',
  'owner.profit',
  'owner.payrollTotals',
] as const

export type PermissionDataField = (typeof permissionDataFields)[number]

export interface RoleAccessPolicy {
  routes: readonly string[]
  actions: readonly PermissionAction[]
  dataFields: readonly PermissionDataField[]
  description: string
}

export const permissions: Record<AccessRole, RoleAccessPolicy> = {
  owner: {
    routes: ['/owner', '/owner/*'],
    actions: [
      'learner.directory.view', 'lesson.schedule.view', 'lesson.status.change',
      'payment.ledger.view', 'payment.record', 'payment.reverseViaAdjustment',
      'payment.invoice.gst.view', 'document.verify', 'rto.pipeline.view', 'rto.date.edit',
      'rto.result.edit',
      'fleet.operational.view', 'fleet.cost.view', 'school.revenue.view', 'owner.profit.view',
      'owner.payroll.view', 'owner.payroll.approve', 'staff.roles.manage', 'audit.view', 'audit.export',
    ],
    dataFields: [
      'learner.directory', 'learner.ownProfile', 'learner.publicNotes',
      'lesson.allSchedules', 'instructor.allSchedules', 'instructor.pay', 'payment.allRecords',
      'payment.gstBilling', 'rto.records', 'rto.dates', 'fleet.operational', 'fleet.financial',
      'school.revenue', 'owner.profit', 'owner.payrollTotals',
    ],
    description: 'Owner workspace, school finances, payroll, fleet costs, and audit exports.',
  },
  officer: {
    routes: ['/officer', '/officer/*'],
    actions: [
      'enquiry.manage', 'learner.directory.view', 'lesson.schedule.view', 'lesson.book',
      'lesson.reschedule', 'lesson.status.change', 'payment.ledger.view', 'payment.record',
      'payment.reverseViaAdjustment', 'payment.invoice.gst.view', 'document.verify',
      'rto.pipeline.view', 'rto.date.edit', 'rto.result.edit', 'fleet.operational.view',
    ],
    dataFields: [
      'learner.directory', 'learner.publicNotes', 'lesson.allSchedules',
      'instructor.allSchedules', 'payment.allRecords', 'payment.gstBilling', 'rto.records',
      'rto.dates', 'fleet.operational',
    ],
    description: 'Learner operations, schedules, payment adjustments, documents, and RTO workflow.',
  },
  instructor: {
    routes: ['/instructor', '/instructor/*'],
    actions: [
      'learner.ownProfile.view', 'lesson.ownSchedule.view', 'lesson.start', 'lesson.complete',
      'scorecard.submit', 'note.internal.view', 'note.internal.write', 'breakdown.sos.send',
      'fleet.assignedVehicle.view',
    ],
    dataFields: [
      'learner.ownProfile', 'learner.publicNotes', 'learner.internalNotes', 'lesson.ownSchedule',
      'instructor.ownSchedule', 'fleet.assignedVehicle',
    ],
    description: 'Assigned learners and lessons, scorecards, private notes, and breakdown SOS.',
  },
  learner: {
    routes: ['/learner', '/learner/*'],
    actions: [
      'learner.ownProfile.view', 'lesson.ownSchedule.view', 'lesson.book', 'lesson.reschedule',
      'payment.ledger.view', 'document.upload.own', 'practice.use', 'passport.own.view',
      'passport.link.manage',
    ],
    dataFields: [
      'learner.ownProfile', 'learner.publicNotes', 'lesson.ownSchedule', 'payment.ownRecords', 'documents.own',
      'passport.ownRecord',
    ],
    description: 'The signed-in learner’s profile, public progress, schedule, documents, and own payments.',
  },
  parent: {
    routes: ['/learner', '/learner/*'],
    actions: [
      'learner.ownProfile.view', 'learner.authorizedProfile.view', 'lesson.ownSchedule.view',
      'lesson.book', 'lesson.reschedule', 'payment.ledger.view', 'document.upload.own', 'practice.use',
      'passport.authorizedStatus.view',
    ],
    dataFields: [
      'learner.authorizedProfile', 'learner.publicNotes', 'lesson.ownSchedule', 'payment.ownRecords', 'documents.own',
      'passport.authorizedStatus',
    ],
    description: 'Only explicitly linked learner information, including public progress and that learner’s own account.',
  },
}

export function getAccessRole(role: DemoRole | null, accountType?: 'learner' | 'parent'): AccessRole {
  // Signed out: the route guards redirect before a page is shown, so use the narrowest policy.
  role ??= 'learner'
  return role === 'learner' && accountType === 'parent' ? 'parent' : role
}

export function canAccessRoute(role: AccessRole, pathname: string) {
  return permissions[role].routes.some((route) => {
    if (route.endsWith('/*')) {
      const base = route.slice(0, -2)
      return pathname === base || pathname.startsWith(`${base}/`)
    }
    return pathname === route
  })
}

export function canAccessAction(role: AccessRole, action: PermissionAction) {
  return permissions[role].actions.includes(action)
}

export function canAccessDataField(role: AccessRole, field: PermissionDataField) {
  return permissions[role].dataFields.includes(field)
}

export function isLearnerAuthorized(
  account: { learnerId: string; authorizedLearnerIds: string[] } | null,
  learnerId: string,
) {
  return Boolean(account?.authorizedLearnerIds.includes(learnerId))
}
