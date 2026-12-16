import { useCallback, useEffect, useState } from 'react'
import { loadProfiles } from '../lib/coachApi'

// What the coach learned about each habit / learning path in its intake.
// → { profiles: { [subject]: summary }, setProfile(subject, summary|null) }
export function useCoachProfiles(signedIn) {
  const [profiles, setProfiles] = useState({})
  useEffect(() => {
    if (!signedIn) return
    let alive = true
    loadProfiles()
      .then((map) => alive && setProfiles(map))
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [signedIn])
  const setProfile = useCallback((subject, summary) => {
    setProfiles((p) => {
      const next = { ...p }
      if (summary) next[subject] = summary
      else delete next[subject]
      return next
    })
  }, [])
  return { profiles, setProfile }
}
