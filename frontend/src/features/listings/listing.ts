import { supabase } from '../../lib/supabase'

export type Listing = {
  id: number
  status?: 'active' | 'reserved' | 'sold'
  moderationStatus?: string
  sellerId: string | null
  courseCode?: string | null
  soldAt?: string | null
  title: string
  description?: string | null
  price: string
  category: string[]
  image: string | null
  condition: string
  seller: string
}

export const categories = [
  'All listings',
  'Textbooks',
  'Electronics',
  'Furniture',
  'Clothing',
  'Tickets',
]

export const listingCategories = categories.filter((category) => category !== 'All listings')

export function normalizeCategories(value: unknown): string[] {
  let entries: unknown[] = []
  if (Array.isArray(value)) entries = value
  else if (typeof value === 'string' && value.trim()) {
    const text = value.trim()
    if (text.startsWith('[')) {
      try {
        const parsed: unknown = JSON.parse(text)
        if (Array.isArray(parsed)) entries = parsed
      } catch {
        return []
      }
    } else if (text.startsWith('{') && text.endsWith('}')) {
      entries = text
        .slice(1, -1)
        .split(',')
        .map((category) => category.trim().replace(/^"|"$/g, ''))
    } else entries = [text]
  }
  return [
    ...new Set(
      entries
        .filter((entry): entry is string => typeof entry === 'string')
        .map((entry) => entry.trim())
        .filter(Boolean),
    ),
  ]
}

export type ListingRow = {
  id: number
  seller_id: string | null
  name: string
  description?: string | null
  price: number
  category: string[] | string | null
  condition: string | null
  image_path: string | null
  course_code?: string | null
  sold_at?: string | null
  status?: 'active' | 'reserved' | 'sold'
  profiles?: { display_name: string | null } | { display_name: string | null }[] | null
  moderation_status?: string
  sellerName?: string
}

export function toListing(row: ListingRow): Listing {
  const imageUrl =
    row.image_path && supabase
      ? supabase.storage.from('listing-images').getPublicUrl(row.image_path).data.publicUrl
      : null
  return {
    id: row.id,
    status: row.status ?? 'active',
    moderationStatus: row.moderation_status ?? 'approved',
    sellerId: row.seller_id ?? null,
    courseCode: row.course_code ?? null,
    soldAt: row.sold_at ?? null,
    title: row.name,
    description: row.description ?? null,
    price: `$${Number(row.price).toFixed(2).replace(/\.00$/, '')}`,
    category: normalizeCategories(row.category),
    condition: row.condition ?? 'Good condition',
    image: imageUrl,
    seller:
      row.sellerName?.trim() ||
      (Array.isArray(row.profiles) ? row.profiles[0] : row.profiles)?.display_name?.trim() ||
      'RPI student',
  }
}
