import type { ChangeEvent } from 'react'
import AccountStanding from '../reports/AccountStanding'
import { soldLabel } from './soldLabel'

type Props = {
  userId?: string
  displayName: string
  username: string
  initial: string
  image: string
  group: 'user' | 'admin' | null
  rating?: { average: number; count: number }
  soldCount?: number
  balance: number | null
  onImageChange: (event: ChangeEvent<HTMLInputElement>) => void
}

export default function AccountOverview({
  userId,
  displayName,
  username,
  initial,
  image,
  group,
  rating,
  soldCount = 0,
  balance,
  onImageChange,
}: Props) {
  return (
    <section className="profile-panel profile-identity-panel" aria-label="Account overview">
      <div className="profile-picture-wrap">
        <div className="profile-picture">{image ? <img src={image} alt="Profile" /> : initial}</div>
        <label className="upload-picture">
          Change picture
          <input type="file" accept="image/*" onChange={onImageChange} />
        </label>
      </div>
      <div className="profile-identity-details">
        <p className="eyebrow">ACCOUNT DETAILS</p>
        <h2>{displayName}</h2>
        <p className="profile-username">@{username}</p>
        <p className="profile-username">
          ★ {rating ? `${rating.average.toFixed(1)} · ${rating.count} ratings` : 'No ratings yet'}
        </p>
        {soldCount > 0 && <p className="profile-username">{soldLabel(soldCount)}</p>}
        {group && (
          <p className="profile-group">Account group: {group === 'admin' ? 'Admin' : 'User'}</p>
        )}
      </div>
      <div className="profile-account-summary">
        {balance !== null && (
          <p className="profile-wallet">
            <span className="wallet-label">Demo wallet balance</span>
            <strong>${balance.toFixed(2).replace(/\.00$/, '')}</strong>
          </p>
        )}
        {userId && <AccountStanding key={userId} targetId={userId} />}
      </div>
    </section>
  )
}
