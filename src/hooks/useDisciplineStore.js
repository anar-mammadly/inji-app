import { normalizeDiscipline } from '../../supabase/functions/_shared/discipline.js'

// The coach's settings live in the synced blob, so the server reads the same
// tone, times and lock mode the user picked on any device.
export function useDisciplineStore(state, setState) {
  const discipline = normalizeDiscipline(state.discipline)

  function setDiscipline(patch) {
    setState((s) => ({ ...s, discipline: normalizeDiscipline({ ...(s.discipline || {}), ...patch }) }))
  }

  return { discipline, setDiscipline }
}
