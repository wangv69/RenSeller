import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'

type Standing = { strikes: number; banned: boolean }

export default function AccountStanding({ targetId }: { targetId: string }) {
  const [standing, setStanding] = useState<Standing | null>(null)
  const [error, setError] = useState(false)
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      setStanding(null)
      setError(false)
      try {
        if (!supabase) throw new Error('Supabase is not configured.')
        const result = await supabase
          .rpc('get_account_standing', { target_user_id: targetId })
          .abortSignal(controller.signal)
        if (result.error || !result.data?.[0]) throw new Error('Standing unavailable')
        if (!controller.signal.aborted) setStanding(result.data[0] as Standing)
      } catch {
        if (!controller.signal.aborted) setError(true)
      }
    }
    void load()
    return () => controller.abort()
  }, [targetId, revision])
  if (error)
    return (
      <div>
        <p role="alert">Unable to load account standing.</p>
        <button
          className="text-button"
          type="button"
          onClick={() => setRevision((value) => value + 1)}
        >
          Retry account standing
        </button>
      </div>
    )
  if (!standing) return <p>Loading account standing...</p>
  return (
    <div>
      <p>Account strikes: {standing.strikes} / 3</p>
      {standing.banned && <p>Account banned</p>}
    </div>
  )
}
