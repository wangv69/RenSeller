import { useState } from 'react'
import { supabase } from '../../lib/supabase'

type Props = {
  enabled: boolean | null | undefined
  onChange: (enabled: boolean) => void
}

export default function MarketplacePaymentSettings({ enabled, onChange }: Props) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function toggle() {
    if (!supabase || typeof enabled !== 'boolean' || saving) return
    const next = !enabled
    setError(null)
    setSaving(true)
    const { error } = await supabase.rpc('set_fake_money_enabled', { p_enabled: next })
    if (error) setError(error.message)
    else onChange(next)
    setSaving(false)
  }

  return (
    <section className="profile-panel" aria-labelledby="marketplace-payment-title">
      <div className="profile-panel-heading">
        <h2 id="marketplace-payment-title">Marketplace payments</h2>
        <button
          type="button"
          className="sell-button"
          role="switch"
          aria-label="Fake money"
          aria-checked={enabled === true}
          disabled={typeof enabled !== 'boolean' || saving}
          onClick={toggle}
        >
          {saving ? 'Saving…' : enabled ? 'Fake money on' : 'Fake money off'}
        </button>
      </div>
      <p>With fake money off, buyers and sellers arrange pickup and pay in person.</p>
      {enabled === undefined && <p role="status">Loading payment settings…</p>}
      {enabled === null && (
        <p role="alert">Payment settings are unavailable. Reload the page to try again.</p>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  )
}
