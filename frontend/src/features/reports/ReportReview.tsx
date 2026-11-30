import FeedbackNotice from '../../components/FeedbackNotice'
import { useEffect, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import '../../Moderation.css'
import './Reports.css'

type Report = {
  id: number
  reporter_id: string
  target_id: string
  reason: string
  created_at: string
}
type Decision = 'strike' | 'dismiss'

export default function ReportReview({ userId, onBack }: { userId: string; onBack: () => void }) {
  const [reports, setReports] = useState<Report[]>([])
  const [offset, setOffset] = useState(0)
  const [revision, setRevision] = useState(0)
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [selection, setSelection] = useState<{ report: Report; decision: Decision } | null>(null)
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)
  const mutation = useRef<AbortController | null>(null)
  useEffect(() => () => mutation.current?.abort(), [])
  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      setLoading(true)
      setReports([])
      setHasMore(false)
      setError('')
      try {
        if (!supabase) throw new Error('Supabase is not configured.')
        const result = await supabase
          .rpc('list_user_reports', { page_offset: offset })
          .abortSignal(controller.signal)
        if (result.error) throw new Error(result.error.message)
        if (!controller.signal.aborted) {
          setReports(result.data.slice(0, 50) as Report[])
          setHasMore(result.data.length > 50)
        }
      } catch (failure) {
        if (!controller.signal.aborted)
          setError(failure instanceof Error ? failure.message : 'Unable to load reports.')
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }
    void load()
    return () => controller.abort()
  }, [offset, revision])

  function choose(report: Report, decision: Decision) {
    setSelection({ report, decision })
    setReason('')
    setError('')
    setNotice('')
  }
  async function confirmDecision() {
    if (!selection || mutation.current) return
    setError('')
    if (!reason.trim() || reason.trim().length > 500) {
      setError('Enter a review reason of 1 to 500 characters.')
      return
    }
    const controller = new AbortController()
    mutation.current = controller
    setSaving(true)
    try {
      if (!supabase) throw new Error('Supabase is not configured.')
      const result = await supabase
        .rpc('review_user_report', {
          report_id: selection.report.id,
          decision: selection.decision,
          reason: reason.trim(),
        })
        .abortSignal(controller.signal)
      if (result.error) throw new Error(result.error.message)
      if (controller.signal.aborted) return
      setSelection(null)
      setNotice('Report decision recorded. Three upheld reports result in an account ban.')
      setRevision((value) => value + 1)
    } catch (failure) {
      if (!controller.signal.aborted)
        setError(failure instanceof Error ? failure.message : 'Unable to save report decision.')
    } finally {
      if (!controller.signal.aborted) {
        mutation.current = null
        setSaving(false)
      }
    }
  }
  function changePage(next: number) {
    setSelection(null)
    setOffset(next)
  }
  function refresh() {
    setSelection(null)
    setRevision((value) => value + 1)
  }
  return (
    <section className="moderation-page report-review page-width" aria-labelledby="reports-title">
      <button className="back-button" disabled={saving} type="button" onClick={onBack}>
        Back to listings
      </button>
      <h1 id="reports-title">User reports</h1>
      <p>
        Review evidence before issuing a strike. Three upheld reports ban the account. Another admin
        must review reports involving you.
      </p>
      <button className="filter-button" disabled={saving} type="button" onClick={refresh}>
        Refresh reports
      </button>
      {notice && <FeedbackNotice kind="success">{notice}</FeedbackNotice>}
      {error && (
        <FeedbackNotice kind="error" title="Reports unavailable">
          {error}
        </FeedbackNotice>
      )}
      {loading ? (
        <FeedbackNotice kind="info">Loading reports...</FeedbackNotice>
      ) : reports.length === 0 ? (
        !error && <FeedbackNotice kind="info">No pending reports.</FeedbackNotice>
      ) : (
        <div className="moderation-list">
          {reports.map((report) => (
            <article className="moderation-card" key={report.id}>
              <div>
                <h2>Report #{report.id}</h2>
                <p>Reported account: {report.target_id}</p>
                <p>Reporter: {report.reporter_id}</p>
                <p>{report.reason}</p>
                <p>{new Date(report.created_at).toLocaleString()}</p>
                <button
                  className="filter-button"
                  disabled={saving || userId === report.reporter_id || userId === report.target_id}
                  type="button"
                  onClick={() => choose(report, 'strike')}
                >
                  Issue strike
                </button>
                <button
                  className="filter-button"
                  disabled={saving || userId === report.reporter_id || userId === report.target_id}
                  type="button"
                  onClick={() => choose(report, 'dismiss')}
                >
                  Dismiss report
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
      {selection && (
        <div className="profile-panel">
          <p>
            Confirm{' '}
            {selection.decision === 'strike' ? 'issuing a strike' : 'dismissing this report'} for
            report #{selection.report.id}.
          </p>
          <label>
            Review reason
            <textarea
              value={reason}
              maxLength={500}
              disabled={saving}
              onChange={(event) => setReason(event.target.value)}
            />
          </label>
          <button
            className="sell-button"
            type="button"
            disabled={saving}
            onClick={() => void confirmDecision()}
          >
            {saving ? 'Saving decision...' : 'Confirm report decision'}
          </button>
          <button
            className="text-button"
            type="button"
            disabled={saving}
            onClick={() => setSelection(null)}
          >
            Cancel decision
          </button>
        </div>
      )}
      <button
        className="text-button"
        type="button"
        disabled={saving || loading || offset === 0}
        onClick={() => changePage(offset - 50)}
      >
        Previous reports
      </button>
      <button
        className="text-button"
        type="button"
        disabled={saving || loading || !hasMore}
        onClick={() => changePage(offset + 50)}
      >
        Next reports
      </button>
    </section>
  )
}
