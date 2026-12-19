export function isConflictRoute(pathname: string) {
  return /^\/(officer\/calendar|officer\/payments|officer\/learners|learner\/book|learner\/payments|instructor\/scorecard)(?:\/|$)/.test(pathname)
}
