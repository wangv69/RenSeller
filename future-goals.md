# Future goals

## Future work

- Host the app and reviewer in the cloud.
- Get feedback from RPI students outside our friend group.
- Explore in-app payments if practical.
- Improve account protection, profile privacy, and content filters.
- Add safeguards for database load.
- Try image-based listing autofill and item recommendations.
- Keep improving the UI and explore a mobile app.

## Ideas noted while building

These are more specific next steps that came up during development.

### Marketplace

- **Real payments.** Replace the demo wallet. Decide between an honor system (pay in person) and a held-payment escrow such as Stripe Connect.
- **Edit more of a listing.** Let sellers change the description and photo, not just the title, price, categories, condition and course code. Photo changes should go back to review.
- **Price help when selling.** Show the "market for similar items" panel inside the sell and edit forms, so sellers see what similar items sold for before setting a price.
- **Notifications.** Email or push alerts for new messages, purchases and review decisions.

### Classes and recommendations

- **Save the student's courses** to their account (for example a `student_courses` table) so they persist between visits.
- **"For your courses" row** on the home page, built from the saved courses.
- **Better matching.** Match books by more than title words, for example synonyms like "calculus" and "calc", or by course code from a catalog.
- **Prompt sellers to add a course code** when they post a textbook.

### AI features

- **Settle the AI provider.** Smart search and schedule upload use OpenRouter. Confirm the model, cost limits and daily quota.
- **Run the automatic listing reviewer.** Set up the worker's database login and key so new listings are screened automatically, leaving admins only the uncertain ones.
- **Smart search.** Handle synonyms, show which filters it applied, and fall back clearly when the AI is unavailable.

### Quality and operations

- **Apply all Supabase migrations** to the hosted project, including `202611300003_edit_listing.sql`.
- **Run every required check in CI**, including both Docker test services and the Playwright layout tests.
- **Cover known gaps**: the cancelled-transaction delete case, and SQL tests for the purchase functions.
- **Keep coverage at 100%** for the backend and keep the frontend thresholds from slipping.
