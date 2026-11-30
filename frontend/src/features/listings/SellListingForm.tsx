import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { supabase } from '../../lib/supabase'
import { listingCategories } from './listing'
import FeedbackNotice from '../../components/FeedbackNotice'
import { normalizeCourseCode } from '../../lib/courseCode'

type SellListingFormProps = {
  isOpen: boolean
  onClose: () => void
  onCreated: () => void
}

export default function SellListingForm({ isOpen, onClose, onCreated }: SellListingFormProps) {
  const [newTitle, setNewTitle] = useState('')
  const [newPrice, setNewPrice] = useState('')
  const [newCategories, setNewCategories] = useState<string[]>(['Textbooks'])
  const [newCondition, setNewCondition] = useState('Good condition')
  const [newCourse, setNewCourse] = useState('')
  const [saving, setSaving] = useState(false)
  const submitting = useRef(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [newImage, setNewImage] = useState<File | null>(null)

  const imagePreview = useMemo(() => (newImage ? URL.createObjectURL(newImage) : null), [newImage])

  useEffect(() => {
    if (!imagePreview) return
    return () => URL.revokeObjectURL(imagePreview)
  }, [imagePreview])

  function toggleCategory(category: string) {
    setNewCategories((current) =>
      current.includes(category)
        ? current.filter((value) => value !== category)
        : [...current, category],
    )
  }

  function handleImageChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null
    if (file && !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setFormError('Please choose a JPEG, PNG, or WebP image.')
      return
    }
    if (file && file.size > 5 * 1024 * 1024) {
      setFormError('Image must be under 5 MB.')
      return
    }
    setFormError(null)
    setNewImage(file)
  }

  async function handleCreateListing() {
    if (submitting.current) return
    setFormError(null)
    if (!supabase) {
      setFormError('Supabase is not configured.')
      return
    }

    const price = Number(newPrice.replace('$', ''))
    if (
      !newTitle.trim() ||
      !newPrice.replace('$', '').trim() ||
      !Number.isFinite(price) ||
      price < 0
    ) {
      setFormError('Enter a title and a valid price.')
      return
    }

    const chosenCategories = listingCategories.filter((category) =>
      newCategories.includes(category),
    )
    if (!chosenCategories.length) {
      setFormError('Choose at least one category.')
      return
    }

    // A course only applies to textbooks; store it in one shape so searches can match it.
    let courseCode: string | null = null
    if (chosenCategories.includes('Textbooks') && newCourse.trim()) {
      courseCode = normalizeCourseCode(newCourse)
      if (!courseCode) {
        setFormError('Enter a course code like MATH-1010, or leave it blank.')
        return
      }
    }

    submitting.current = true
    setSaving(true)
    try {
      const { data: userData } = await supabase.auth.getUser()
      if (!userData.user) {
        setFormError('You need to sign in to post a listing.')
        return
      }

      let imagePath: string | null = null
      if (newImage) {
        const ext = newImage.name.split('.').pop()?.toLowerCase() || 'jpg'
        imagePath = `${userData.user.id}/${crypto.randomUUID()}.${ext}`
        const { error: uploadError } = await supabase.storage
          .from('listing-images')
          .upload(imagePath, newImage, { contentType: newImage.type, upsert: false })
        if (uploadError) {
          setFormError(uploadError.message)
          return
        }
      }

      const { error } = await supabase
        .from('listings')
        .insert({
          name: newTitle.trim(),
          price,
          category: chosenCategories,
          condition: newCondition,
          seller_id: userData.user.id,
          image_path: imagePath,
          course_code: courseCode,
        })
        .select('id, name, price, category, condition, image_path, course_code, seller_id')
        .single()

      if (error) {
        setFormError(error.message)
        if (imagePath) {
          await supabase.storage
            .from('listing-images')
            .remove([imagePath])
            .catch(() => {})
        }
        return
      }

      onCreated()
      setNewTitle('')
      setNewPrice('')
      setNewCategories(['Textbooks'])
      setNewCondition('Good condition')
      setNewCourse('')
      setNewImage(null)
      onClose()
    } catch {
      setFormError('Unable to post listing. Please try again.')
    } finally {
      submitting.current = false
      setSaving(false)
    }
  }

  if (!isOpen) return null

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose()
      }}
    >
      <div className="sell-modal" role="dialog" aria-modal="true" aria-labelledby="sell-title">
        <button
          className="modal-close"
          disabled={saving}
          onClick={() => onClose()}
          type="button"
          aria-label="Close"
        >
          ×
        </button>
        <p className="eyebrow">LIST SOMETHING NEW</p>
        <h2 id="sell-title">What are you selling?</h2>
        <p className="modal-copy">
          Add the basics now. You can fill in more details before posting.
        </p>
        <label>
          Photo
          <input disabled={saving} type="file" accept="image/*" onChange={handleImageChange} />
        </label>
        {imagePreview && (
          <img
            src={imagePreview}
            alt="Preview"
            style={{ width: '100%', maxHeight: 200, objectFit: 'cover', borderRadius: 8 }}
          />
        )}
        <label>
          Item title
          <input
            disabled={saving}
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="e.g. Mini fridge, desk lamp..."
          />
        </label>
        <label>
          Price
          <input
            disabled={saving}
            value={newPrice}
            onChange={(e) => setNewPrice(e.target.value)}
            placeholder="$ 0.00"
            inputMode="decimal"
          />
        </label>
        <fieldset disabled={saving} className="listing-category-picker">
          <legend>Categories</legend>
          <p>Choose one or more categories.</p>
          <div className="category-scroller">
            {listingCategories.map((category) => (
              <button
                key={category}
                type="button"
                className={
                  newCategories.includes(category) ? 'category-chip active' : 'category-chip'
                }
                aria-pressed={newCategories.includes(category)}
                onClick={() => toggleCategory(category)}
              >
                {category}
              </button>
            ))}
          </div>
        </fieldset>
        {newCategories.includes('Textbooks') && (
          <label>
            Course (optional)
            <input
              disabled={saving}
              value={newCourse}
              onChange={(e) => setNewCourse(e.target.value)}
              placeholder="e.g. MATH-1010"
            />
            <small>Helps students taking that class find your book.</small>
          </label>
        )}
        <label>
          Condition
          <select
            disabled={saving}
            value={newCondition}
            onChange={(e) => setNewCondition(e.target.value)}
          >
            <option>New</option>
            <option>Like new</option>
            <option>Good condition</option>
            <option>Fair</option>
          </select>
        </label>
        {formError && <FeedbackNotice kind="error">{formError}</FeedbackNotice>}
        <div className="modal-actions">
          <button
            className="cancel-button"
            disabled={saving}
            type="button"
            onClick={() => onClose()}
          >
            Cancel
          </button>
          <button
            className="sell-button"
            type="button"
            onClick={handleCreateListing}
            disabled={saving}
          >
            {saving ? 'Posting…' : 'Post listing'} <span></span>
          </button>
        </div>
      </div>
    </div>
  )
}
