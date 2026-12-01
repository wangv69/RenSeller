import { useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { listingCategories, type Listing } from './listing'
import { validateListingFields } from './listingFields'
import FeedbackNotice from '../../components/FeedbackNotice'

type EditListingFormProps = {
  listing: Listing
  onClose: () => void
  onSaved: (moderationStatus: string) => void
}

export default function EditListingForm({ listing, onClose, onSaved }: EditListingFormProps) {
  const [title, setTitle] = useState(listing.title)
  const [price, setPrice] = useState(listing.price.replace('$', ''))
  const [categories, setCategories] = useState(listing.category)
  const [condition, setCondition] = useState(listing.condition)
  const [course, setCourse] = useState(listing.courseCode ?? '')
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const submitting = useRef(false)

  function toggleCategory(category: string) {
    setCategories((current) =>
      current.includes(category)
        ? current.filter((value) => value !== category)
        : [...current, category],
    )
  }

  async function handleSave() {
    if (submitting.current) return
    setFormError(null)
    const checked = validateListingFields({ title, price, categories, course })
    if ('error' in checked) {
      setFormError(checked.error)
      return
    }
    if (!supabase) {
      setFormError('Supabase is not configured.')
      return
    }

    submitting.current = true
    setSaving(true)
    try {
      const { fields } = checked
      const { data, error } = await supabase.rpc('edit_listing', {
        p_listing_id: listing.id,
        p_name: fields.name,
        p_price: fields.price,
        p_category: fields.category,
        p_condition: condition,
        p_course_code: fields.courseCode,
      })
      if (error) {
        setFormError(error.message)
        return
      }
      onSaved(String(data))
    } catch {
      setFormError('Unable to save changes. Please try again.')
    } finally {
      submitting.current = false
      setSaving(false)
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose()
      }}
    >
      <div className="sell-modal" role="dialog" aria-modal="true" aria-labelledby="edit-title">
        <button
          className="modal-close"
          disabled={saving}
          onClick={onClose}
          type="button"
          aria-label="Close"
        >
          ×
        </button>
        <p className="eyebrow">EDIT LISTING</p>
        <h2 id="edit-title">Edit your listing</h2>
        <p className="modal-copy">
          If you change the title or categories, the listing will be reviewed again before it shows
          publicly. Other changes apply right away.
        </p>
        <label>
          Item title
          <input disabled={saving} value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label>
          Price
          <input
            disabled={saving}
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            inputMode="decimal"
          />
        </label>
        <fieldset disabled={saving} className="listing-category-picker">
          <legend>Categories</legend>
          <div className="category-scroller">
            {listingCategories.map((category) => (
              <button
                key={category}
                type="button"
                className={categories.includes(category) ? 'category-chip active' : 'category-chip'}
                aria-pressed={categories.includes(category)}
                onClick={() => toggleCategory(category)}
              >
                {category}
              </button>
            ))}
          </div>
        </fieldset>
        {categories.includes('Textbooks') && (
          <label>
            Course (optional)
            <input
              disabled={saving}
              value={course}
              onChange={(e) => setCourse(e.target.value)}
              placeholder="e.g. MATH-1010"
            />
            <small>Helps students taking that class find your book.</small>
          </label>
        )}
        <label>
          Condition
          <select
            disabled={saving}
            value={condition}
            onChange={(e) => setCondition(e.target.value)}
          >
            <option>New</option>
            <option>Like new</option>
            <option>Good condition</option>
            <option>Fair</option>
          </select>
        </label>
        {formError && <FeedbackNotice kind="error">{formError}</FeedbackNotice>}
        <div className="modal-actions">
          <button className="cancel-button" disabled={saving} type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="sell-button" type="button" onClick={handleSave} disabled={saving}>
            {saving ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      </div>
    </div>
  )
}
