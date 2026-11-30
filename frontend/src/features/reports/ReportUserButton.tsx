import { useEffect, useRef, useState, type FormEvent } from 'react'
import { supabase } from '../../lib/supabase'
import './Reports.css'
import FeedbackNotice from '../../components/FeedbackNotice'

type Props = { userId: string | null; targetId: string }

export default function ReportUserButton({ userId, targetId }: Props) {
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [saving, setSaving] = useState(false)
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])

  async function submitReport(event: FormEvent) {
    event.preventDefault()
    if (request.current) return
    setError('')
    if (!reason.trim() || reason.trim().length > 1000) {
      setError('Enter a reason of 1 to 1000 characters.')
      return
    }
    const controller = new AbortController()
    request.current = controller
    setSaving(true)
    try {
      if (!supabase) throw new Error('Supabase is not configured.')
      const result = await supabase
        .rpc('report_user', {
          target_user_id: targetId,
          reason: reason.trim(),
        })
        .abortSignal(controller.signal)
      if (result.error) throw new Error(result.error.message)
      if (controller.signal.aborted) return
      setNotice('Report submitted for admin review. Only upheld reports count as strikes.')
      setOpen(false)
      setReason('')
    } catch (failure) {
      if (!controller.signal.aborted)
        setError(failure instanceof Error ? failure.message : 'Unable to submit report.')
    } finally {
      if (!controller.signal.aborted) {
        request.current = null
        setSaving(false)
      }
    }
  }

  if (!userId || !targetId || userId === targetId) return null
  return (
    <div className="user-report">
      {notice && <FeedbackNotice kind="success">{notice}</FeedbackNotice>}
      {open ? (
        <form onSubmit={submitReport}>
          <p>
            An administrator will review your report. Three upheld reports result in an account ban.
          </p>
          <label>
            Reason for report
            <textarea
              value={reason}
              disabled={saving}
              maxLength={1000}
              onChange={(event) => setReason(event.target.value)}
            />
          </label>
          {error && <FeedbackNotice kind="error">{error}</FeedbackNotice>}
          <div className="action-row">
            <button className="filter-button" disabled={saving} type="submit">
              {saving ? 'Submitting report...' : 'Submit report'}
            </button>
            <button
              className="cancel-button"
              disabled={saving}
              type="button"
              onClick={() => {
                setOpen(false)
                setReason('')
                setError('')
              }}
            >
              Cancel report
            </button>
          </div>
        </form>
      ) : (
        <button
          className="text-button"
          type="button"
          onClick={() => {
            setNotice('')
            setOpen(true)
          }}
        >
          Report user
        </button>
      )}
    </div>
  )
}
