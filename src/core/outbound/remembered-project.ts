// The sidebar project switcher records the projects an operator opened, newest
// first, in localStorage (public/ui/barefoot-overlays.js uses the same key).
export const recentProjectsKeyPrefix = 'helpdesk:recent-projects:'

// Pick the project the operator opened most recently among those they can
// still write from. Stored text is untrusted, so anything unexpected means no
// preference.
export function rememberedProject(
  stored: string | null,
  projectIds: readonly string[],
): string {
  let recent: unknown
  try {
    recent = JSON.parse(stored ?? '[]')
  } catch {
    return ''
  }
  if (!Array.isArray(recent)) return ''
  return (
    recent.find(
      (id): id is string => typeof id === 'string' && projectIds.includes(id),
    ) ?? ''
  )
}
