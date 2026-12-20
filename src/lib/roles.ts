export const demoRoles = ['officer', 'owner', 'instructor', 'learner'] as const

export type DemoRole = (typeof demoRoles)[number]

export const roleBasePaths: Record<DemoRole, string> = {
  officer: '/officer',
  owner: '/owner',
  instructor: '/instructor',
  learner: '/learner',
}
