import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { toListing, type Listing, type ListingRow } from './listing'

// Seller names are optional; directory access must not hide public listings.
async function loadSellerNames(rows: ListingRow[]): Promise<Map<string, string>> {
  const sellerIds = [
    ...new Set(rows.map((row) => row.seller_id).filter((id): id is string => !!id)),
  ]
  if (!supabase || sellerIds.length === 0) return new Map()
  try {
    const members = await supabase
      .from('messaging_members')
      .select('id, full_name')
      .in('id', sellerIds)
    if (!members.error)
      return new Map((members.data ?? []).map((member) => [member.id, member.full_name]))
  } catch {
    // toListing supplies the public fallback when the directory is unavailable.
  }
  return new Map()
}

function withSellerName(row: ListingRow, names: Map<string, string>): Listing {
  return toListing({ ...row, sellerName: row.seller_id ? names.get(row.seller_id) : undefined })
}

export function useListings(userId: string | null = null) {
  const [listings, setListings] = useState<Listing[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    let cancelled = false

    async function load() {
      setLoading(true)
      setError(null)
      try {
        if (!supabase) {
          setError('Listings are unavailable. Supabase is not configured.')
          return
        }
        const result = await supabase
          .from('listings')
          .select(
            'id, name, description, price, category, condition, image_path, seller_id, course_code, status, sold_at, moderation_status',
          )
          .eq('moderation_status', 'approved')
          .order('id', { ascending: false })
        if (cancelled) return
        if (result.error) {
          setError(result.error.message)
          return
        }

        const rows = (result.data ?? []) as ListingRow[]
        const names = await loadSellerNames(rows)
        if (cancelled) return
        setListings(rows.map((row) => withSellerName(row, names)))
      } catch {
        if (!cancelled) setError('Unable to load listings. Please try again.')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    void load()
    // Ignore late responses from a previous refresh or an unmounted page.
    return () => {
      cancelled = true
    }
  }, [revision])

  const [owned, setOwned] = useState<{ userId: string | null; listings: Listing[] }>({
    userId: null,
    listings: [],
  })
  useEffect(() => {
    let cancelled = false
    async function loadOwned() {
      if (!supabase || !userId) return
      try {
        const result = await supabase
          .from('listings')
          .select(
            'id, name, description, price, category, condition, image_path, seller_id, course_code, status, sold_at, moderation_status',
          )
          .eq('seller_id', userId)
          .order('id', { ascending: false })
        if (cancelled) return
        if (result.error) {
          setError(result.error.message)
          return
        }
        const ownRows = ((result.data ?? []) as ListingRow[]).filter(
          (row) => row.seller_id === userId,
        )
        const names = await loadSellerNames(ownRows)
        if (cancelled) return
        setOwned({ userId, listings: ownRows.map((row) => withSellerName(row, names)) })
      } catch {
        if (!cancelled) setError('Unable to load your listings. Please try again.')
      }
    }
    void loadOwned()
    return () => {
      cancelled = true
    }
  }, [userId, revision])

  const ownListings = owned.userId === userId ? owned.listings : []
  const allListings = [
    ...new Map([...listings, ...ownListings].map((listing) => [listing.id, listing])).values(),
  ]
  function updateListings(update: (current: Listing[]) => Listing[]) {
    setListings(update)
    setOwned((current) => ({ ...current, listings: update(current.listings) }))
  }
  return {
    listings: allListings,
    setListings: updateListings,
    loading,
    error,
    reload: () => setRevision((value) => value + 1),
  }
}
