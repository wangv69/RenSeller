import { useEffect, useRef, useState, type ChangeEvent } from 'react'

export type PhotoDraft = {
  title: string | null
  category: string | null
  condition: string | null
  item_type: string | null
}

type Props = {
  photo: File | null
  accessToken: string
  disabled: boolean
  onPhoto: (photo: File) => void
  onPreparing: (preparing: boolean) => void
  onDraft: (draft: PhotoDraft) => string
}

const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const PHONE_TYPES = ['image/heic', 'image/heif']
const MAX_SIZE = 5 * 1024 * 1024
const DRAFT_ERROR = 'Photo suggestions are unavailable. You can enter the details manually.'

async function resizePhoto(file: File) {
  const canvas = document.createElement('canvas')
  function draw(image: CanvasImageSource, width: number, height: number) {
    const scale = Math.min(1, 1600 / Math.max(width, height))
    canvas.width = Math.max(1, Math.round(width * scale))
    canvas.height = Math.max(1, Math.round(height * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('No canvas context')
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
  }

  if (PHONE_TYPES.includes(file.type) || /\.hei[cf]$/i.test(file.name)) {
    const url = URL.createObjectURL(file)
    try {
      const image = new Image()
      image.src = url
      await image.decode()
      draw(image, image.naturalWidth, image.naturalHeight)
    } finally {
      URL.revokeObjectURL(url)
    }
  } else {
    const bitmap = await createImageBitmap(file)
    try {
      draw(bitmap, bitmap.width, bitmap.height)
    } finally {
      bitmap.close()
    }
  }
  const jpeg = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', 0.85),
  )
  if (!jpeg?.size || jpeg.size > MAX_SIZE) throw new Error('Unable to resize photo')
  return new File([jpeg], 'listing-photo.jpg', { type: 'image/jpeg' })
}

function isPhotoDraft(value: unknown): value is PhotoDraft {
  if (!value || typeof value !== 'object') return false
  return (['title', 'category', 'condition', 'item_type'] as const).every((key) => {
    const field = (value as Partial<PhotoDraft>)[key]
    return field === null || typeof field === 'string'
  })
}

export default function ListingPhoto({
  photo,
  accessToken,
  disabled,
  onPhoto,
  onPreparing,
  onDraft,
}: Props) {
  const [loading, setLoading] = useState(false)
  const [preparing, setPreparing] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const request = useRef<AbortController | null>(null)
  const preview = useRef<HTMLImageElement>(null)

  useEffect(
    () => () => {
      request.current?.abort()
      onPreparing(false)
    },
    [onPreparing],
  )

  useEffect(() => {
    if (!photo || !preview.current) return
    const url = URL.createObjectURL(photo)
    preview.current.src = url
    return () => URL.revokeObjectURL(url)
  }, [photo])

  async function selectPhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    request.current?.abort()
    setLoading(false)
    setPreparing(false)
    onPreparing(false)
    setStatus('')
    const standard = PHOTO_TYPES.includes(file.type)
    const phoneFormat = PHONE_TYPES.includes(file.type) || /\.hei[cf]$/i.test(file.name)
    if (!standard && !phoneFormat) {
      setError('Choose a JPEG, PNG, or WebP image.')
      return
    }
    if (file.size === 0 || file.size > 30 * 1024 * 1024) {
      setError('Choose a nonempty image under 5 MB.')
      return
    }
    setError('')
    if (standard && file.size <= MAX_SIZE) {
      onPhoto(file)
      return
    }
    const controller = new AbortController()
    request.current = controller
    setPreparing(true)
    onPreparing(true)
    try {
      const resized = await resizePhoto(file)
      if (!controller.signal.aborted) onPhoto(resized)
    } catch {
      if (!controller.signal.aborted)
        setError('Could not prepare this photo. Choose a JPEG, PNG, or WebP image under 5 MB.')
    } finally {
      if (!controller.signal.aborted) {
        setPreparing(false)
        onPreparing(false)
      }
    }
  }

  async function draftFromPhoto() {
    if (!photo || loading) return
    const controller = new AbortController()
    request.current = controller
    setLoading(true)
    setError('')
    setStatus('')
    try {
      const response = await fetch('/api/listings/photo-draft', {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': photo.type },
        body: photo,
        signal: controller.signal,
      })
      if (!response.ok) throw new Error(DRAFT_ERROR)
      const draft: unknown = await response.json()
      if (!isPhotoDraft(draft)) throw new Error(DRAFT_ERROR)
      if (!controller.signal.aborted) setStatus(onDraft(draft))
    } catch {
      if (!controller.signal.aborted) setError(DRAFT_ERROR)
    } finally {
      if (!controller.signal.aborted) setLoading(false)
    }
  }

  return (
    <fieldset className="listing-photo" disabled={disabled}>
      <legend>Listing photo</legend>
      <div className="listing-photo-actions">
        <label className="photo-file-button">
          Take photo
          <input type="file" accept="image/*" capture="environment" onChange={selectPhoto} />
        </label>
        <label className="photo-file-button">
          Choose photo
          <input
            type="file"
            accept={[...PHOTO_TYPES, ...PHONE_TYPES, '.heic', '.heif'].join(',')}
            onChange={selectPhoto}
          />
        </label>
      </div>
      {photo && <img ref={preview} className="listing-photo-preview" alt="Listing photo preview" />}
      {photo && (
        <div className="listing-photo-ai">
          <button
            className="sell-button"
            type="button"
            onClick={draftFromPhoto}
            disabled={loading || preparing}
          >
            {loading ? 'Analyzing photo…' : 'Fill from photo'}
          </button>
          <p>
            Fill from photo sends the image to the AI provider. Review suggestions before posting.
          </p>
        </div>
      )}
      {preparing && <p role="status">Preparing photo…</p>}
      {error && <p role="alert">{error}</p>}
      {status && <p role="status">{status}</p>}
    </fieldset>
  )
}
