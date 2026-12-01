import FeedbackNotice from '../../components/FeedbackNotice'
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
      <FeedbackNotice
        kind="error"
        compact
        action={{
          label: 'Retry account standing',
          onClick: () => setRevision((value) => value + 1),
        }}
      >
        Unable to load account standing.
      </FeedbackNotice>
    )
  if (!standing)
    return (
      <FeedbackNotice kind="info" compact>
        Loading account standing...
      </FeedbackNotice>
    )
  return (
    <FeedbackNotice kind={standing.banned ? 'error' : 'info'} compact>
      <p>Account strikes: {standing.strikes} / 3</p>
      {standing.banned && <p>Account banned</p>}
    </FeedbackNotice>
  )
}
