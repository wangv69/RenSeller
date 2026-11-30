import { useEffect, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import type { Listing } from './listing'
import type { Purchase, PendingTransaction } from '../profiles/types'

const money = (amount: unknown) => `$${Number(amount).toFixed(2).replace(/\.00$/, '')}`

// Key this hook's owner by account: late reads and mutations must not cross sessions.
export function useMarketplaceAccount(
  userId: string | null,
  listings: Listing[],
  reloadListings: () => void,
) {
  const [favorites, setFavorites] = useState<number[]>([])
  const [purchases, setPurchases] = useState<Purchase[]>([])
  const [walletBalance, setWalletBalance] = useState(0)
  const [transactions, setTransactions] = useState<PendingTransaction[]>([])
  const [ratings, setRatings] = useState<Record<string, { average: number; count: number }>>({})
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [revision, setRevision] = useState(0)
  const [ratingTransaction, setRatingTransaction] = useState<PendingTransaction | null>(null)
  const [paymentSetting, setPaymentSetting] = useState<{
    userId: string
    enabled: boolean | null
  }>()
  const [paymentNotice, setPaymentNotice] = useState('')
  const fakeMoneyEnabled = paymentSetting?.userId === userId ? paymentSetting?.enabled : undefined
  const lastAccount = useRef<string | null>(null)
  const lifetime = useRef(0)
  const mutation = useRef(false)
  const savingFavorites = useRef(new Set<number>())

  useEffect(() => {
    const version = ++lifetime.current
    let cancelled = false
    async function load() {
      if (lastAccount.current !== userId) {
        lastAccount.current = userId
        setFavorites([])
        setPurchases([])
        setTransactions([])
        setWalletBalance(0)
        setRatings({})
        setNotice('')
        setRatingTransaction(null)
        setBusy(false)
        setPaymentSetting(undefined)
        setPaymentNotice('')
        mutation.current = false
      }
      setError(null)
      savingFavorites.current.clear()
      if (!supabase || !userId) return
      try {
        const [saved, history, wallet, pending, ratingRows, settings] = await Promise.all([
          supabase.from('listing_favorites').select('listing_id').eq('user_id', userId),
          supabase
            .from('purchases')
            .select('id,title,seller_name,amount,purchased_at,status')
            .eq('buyer_id', userId),
          supabase.from('fake_wallets').select('balance').eq('user_id', userId).maybeSingle(),
          supabase
            .from('marketplace_transactions')
            .select('id,listing_id,seller_id,amount,status,fake_money_used')
            .eq('buyer_id', userId)
            .eq('status', 'pending_receipt'),
          supabase.from('seller_ratings').select('seller_id,rating'),
          supabase
            .from('marketplace_settings')
            .select('fake_money_enabled')
            .eq('singleton', true)
            .maybeSingle(),
        ])
        if (cancelled) return
        const failure = [saved, history, wallet, pending, ratingRows].find((result) => result.error)
        if (failure?.error) setError(failure.error.message)
        const mode = settings.error ? null : settings.data?.fake_money_enabled
        setPaymentSetting({ userId, enabled: typeof mode === 'boolean' ? mode : null })
        if (typeof mode !== 'boolean')
          setError(settings.error?.message ?? 'Checkout settings are unavailable. Please retry.')
        setFavorites((saved.data ?? []).map((row) => row.listing_id))
        setPurchases(
          [...(history.data ?? [])]
            .sort((a, b) => b.purchased_at.localeCompare(a.purchased_at))
            .map((row) => ({
              id: String(row.id),
              title: row.title,
              seller: row.seller_name || 'RPI student',
              date: new Date(row.purchased_at).toLocaleDateString(undefined, {
                year: 'numeric',
                month: 'long',
                day: 'numeric',
              }),
              price: money(row.amount),
              status: row.status,
            })),
        )
        setWalletBalance(Number(wallet.data?.balance ?? 0))
        setTransactions(
          (pending.data ?? []).map((row) => ({
            id: String(row.id),
            listingId: row.listing_id,
            title: 'Marketplace item',
            seller: 'RPI student',
            sellerId: row.seller_id,
            amount: money(row.amount),
            fakeMoneyUsed: row.fake_money_used !== false,
          })),
        )
        const totals: Record<string, { total: number; count: number }> = {}
        for (const row of ratingRows.data ?? []) {
          const value = totals[row.seller_id] ?? { total: 0, count: 0 }
          totals[row.seller_id] = {
            total: value.total + Number(row.rating),
            count: value.count + 1,
          }
        }
        setRatings(
          Object.fromEntries(
            Object.entries(totals).map(([id, value]) => [
              id,
              { average: value.total / value.count, count: value.count },
            ]),
          ),
        )
      } catch {
        if (!cancelled) {
          setPaymentSetting({ userId, enabled: null })
          setError('Unable to load your marketplace account. Please try again.')
        }
      }
    }
    void load()
    return () => {
      cancelled = true
      lifetime.current = version + 1
    }
  }, [userId, revision])

  const pendingTransactions = transactions.map((row) => {
    const listing = listings.find((item) => item.id === row.listingId)
    return { ...row, title: listing?.title ?? row.title, seller: listing?.seller ?? row.seller }
  })

  async function toggleFavorite(id: number) {
    if (!supabase || !userId) {
      setError('You need to sign in to save listings.')
      return
    }
    if (savingFavorites.current.has(id)) return
    savingFavorites.current.add(id)
    const version = lifetime.current
    const saved = favorites.includes(id)
    setFavorites((current) => (saved ? current.filter((value) => value !== id) : [...current, id]))
    try {
      const result = saved
        ? await supabase
            .from('listing_favorites')
            .delete()
            .eq('user_id', userId)
            .eq('listing_id', id)
        : await supabase.from('listing_favorites').insert({ user_id: userId, listing_id: id })
      if (result.error) throw result.error
    } catch {
      if (lifetime.current === version) {
        setFavorites((current) =>
          saved ? [...current, id] : current.filter((value) => value !== id),
        )
        setError('Save failed. Please try again.')
      }
    } finally {
      if (lifetime.current === version) savingFavorites.current.delete(id)
    }
  }

  async function transact(name: string, args: Record<string, unknown>) {
    if (!supabase || !userId || mutation.current) return false
    const version = lifetime.current
    mutation.current = true
    setBusy(true)
    setError(null)
    try {
      const result = await supabase.rpc(name, args)
      if (lifetime.current !== version) return false
      if (result.error) {
        setError(result.error.message)
        if (name === 'start_purchase' && result.error.code === 'PT409') {
          setPaymentNotice(result.error.message)
          refreshCheckout()
        }
        return false
      }
      reloadListings()
      setRevision((value) => value + 1)
      return true
    } catch {
      if (lifetime.current === version) setError('Transaction failed. Please try again.')
      return false
    } finally {
      if (lifetime.current === version) {
        mutation.current = false
        setBusy(false)
      }
    }
  }

  async function purchase(listing: Listing) {
    if (listing.sellerId === userId || (listing.status && listing.status !== 'active')) return false
    if (!supabase || !userId) return false
    if (typeof fakeMoneyEnabled !== 'boolean') {
      setError('Checkout settings are unavailable. Please retry.')
      return false
    }
    setPaymentNotice('')
    const success = await transact('start_purchase', {
      p_listing_id: listing.id,
      p_fake_money_enabled: fakeMoneyEnabled,
    })
    if (success)
      setNotice(
        fakeMoneyEnabled
          ? 'Purchase started. The seller has been sent an automated direct message.'
          : 'Purchase started. Check Messages to arrange pickup and pay the seller in person.',
      )
    return success
  }
  function refreshCheckout() {
    setPaymentSetting(undefined)
    setRevision((value) => value + 1)
  }
  async function confirmReceived(id: string) {
    const transaction = pendingTransactions.find((row) => row.id === id)
    if (await transact('confirm_receipt', { p_transaction_id: Number(id) }))
      setRatingTransaction(transaction ?? null)
  }
  async function cancelPurchase(id: string) {
    const transaction = pendingTransactions.find((row) => row.id === id)
    if (await transact('cancel_purchase', { p_transaction_id: Number(id) }))
      setNotice(
        transaction?.fakeMoneyUsed === false
          ? 'Purchase canceled. No demo funds were charged; the item was returned to the listings.'
          : 'Purchase canceled. Your fake money was refunded and the item was returned to the listings.',
      )
  }
  async function rateSeller(id: string, sellerId: string, rating: number) {
    if (
      await transact('rate_seller', {
        p_transaction_id: Number(id),
        p_seller_id: sellerId,
        p_rating: rating,
      })
    )
      setRatingTransaction(null)
  }

  return {
    favorites,
    setFavorites,
    purchases,
    walletBalance,
    pendingTransactions,
    ratings,
    error,
    notice,
    busy,
    toggleFavorite,
    purchase,
    confirmReceived,
    cancelPurchase,
    rateSeller,
    ratingTransaction,
    dismissRating: () => setRatingTransaction(null),
    fakeMoneyEnabled,
    paymentNotice,
    refreshCheckout,
  }
}
