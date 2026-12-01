import { useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { listingCategories, type Listing } from './listing'
import ListingPhoto, { type PhotoDraft } from './ListingPhoto'
import { comparablePrice } from './comparablePrice'
import FeedbackNotice from '../../components/FeedbackNotice'
import { normalizeCourseCode } from '../../lib/courseCode'

type SellListingFormProps = {
  isOpen: boolean
  accessToken: string
  listings: Listing[]
  onClose: () => void
  onCreated: () => void
}

const conditions = ['New', 'Like new', 'Good condition', 'Fair']
const maxDescriptionLength = 1000
const unedited = () => ({
  title: false,
  description: false,
  price: false,
  categories: false,
  condition: false,
})

export default function SellListingForm({
  isOpen,
  accessToken,
  listings,
  onClose,
  onCreated,
}: SellListingFormProps) {
  const [newTitle, setNewTitle] = useState('')
  const [newDescription, setNewDescription] = useState('')
  const [newPrice, setNewPrice] = useState('')
  const [newCategories, setNewCategories] = useState<string[]>(['Textbooks'])
  const [newCondition, setNewCondition] = useState('Good condition')
  const [newCourse, setNewCourse] = useState('')
  const [saving, setSaving] = useState(false)
  const submitting = useRef(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [newImage, setNewImage] = useState<File | null>(null)
  const [preparingPhoto, setPreparingPhoto] = useState(false)
  const edited = useRef(unedited())

  function toggleCategory(category: string) {
    edited.current.categories = true
    setNewCategories((current) =>
      current.includes(category)
        ? current.filter((value) => value !== category)
        : [...current, category],
    )
  }

  function replacePhoto(file: File) {
    if (newImage) {
      if (!edited.current.title) setNewTitle('')
      if (!edited.current.description) setNewDescription('')
      if (!edited.current.price) setNewPrice('')
      if (!edited.current.categories) setNewCategories(['Textbooks'])
      if (!edited.current.condition) setNewCondition('Good condition')
    }
    setFormError(null)
    setNewImage(file)
  }

  function applyDraft(draft: PhotoDraft) {
    const { title, description, category, condition } = draft
    if (title) setNewTitle((current) => (current.trim() ? current : title))
    if (description && !edited.current.description) setNewDescription(description)
    if (!edited.current.categories && category && listingCategories.includes(category)) {
      setNewCategories([category])
    }
    if (!edited.current.condition && condition && conditions.includes(condition)) {
      setNewCondition(condition)
    }
    const comparable = comparablePrice(listings, draft)
    if (!comparable) return 'There are not enough similar sold listings to suggest a price.'
    setNewPrice((current) => (current.trim() ? current : comparable.price))
    return `Comparable price $${comparable.price}, the median of ${comparable.count} similar sold listings.`
  }

  async function handleCreateListing() {
    if (submitting.current || preparingPhoto) return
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

    const description = newDescription.trim()
    if ([...description].length > maxDescriptionLength) {
      setFormError('Keep the description to 1,000 characters or less.')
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
          description: description || null,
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
      setNewDescription('')
      setNewPrice('')
      setNewCategories(['Textbooks'])
      setNewCondition('Good condition')
      setNewCourse('')
      setNewImage(null)
      edited.current = unedited()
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
        <ListingPhoto
          photo={newImage}
          disabled={saving}
          accessToken={accessToken}
          onPhoto={replacePhoto}
          onPreparing={setPreparingPhoto}
          onDraft={applyDraft}
        />
        <label>
          Item title
          <input
            disabled={saving}
            value={newTitle}
            onChange={(e) => {
              edited.current.title = true
              setNewTitle(e.target.value)
            }}
            placeholder="e.g. Mini fridge, desk lamp..."
          />
        </label>
        <label>
          Description (optional)
          <textarea
            disabled={saving}
            value={newDescription}
            onChange={(event) => {
              edited.current.description = true
              setNewDescription(event.target.value)
            }}
            rows={3}
            placeholder="What’s included or anything buyers should know"
          />
        </label>
        <label>
          Price
          <input
            disabled={saving}
            value={newPrice}
            onChange={(e) => {
              edited.current.price = true
              setNewPrice(e.target.value)
            }}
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
            onChange={(e) => {
              edited.current.condition = true
              setNewCondition(e.target.value)
            }}
          >
            {conditions.map((condition) => (
              <option key={condition}>{condition}</option>
            ))}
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
            disabled={saving || preparingPhoto}
          >
            {saving ? 'Posting…' : 'Post listing'} <span></span>
          </button>
        </div>
      </div>
    </div>
  )
}
