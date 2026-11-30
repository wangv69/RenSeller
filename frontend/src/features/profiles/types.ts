import type { Listing } from '../listings/listing'
export type Purchase = {
  id: string
  title: string
  seller: string
  date: string
  price: string
  status: string
}

export type PendingTransaction = {
  id: string
  listingId: number
  title: string
  seller: string
  sellerId: string
  amount: string
  fakeMoneyUsed?: boolean
}

export type SavedListing = Omit<Listing, 'sellerId'> & { sellerId?: string | null }

export type SellerProfileProps = {
  sellerName: string
  listings: SavedListing[]
  profile?: { fullName: string; email: string; dorm: string }
  savedListings: SavedListing[]
  soldListings?: SavedListing[]
  rating?: { average: number; count: number }
}
