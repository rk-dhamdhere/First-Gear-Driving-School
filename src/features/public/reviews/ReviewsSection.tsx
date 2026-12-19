import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { publicSite } from '@/config/publicSite'

function ReviewsSection({ standalone = false }: { standalone?: boolean }) {
  const Heading = standalone ? 'h1' : 'h2'

  return (
    <section
      aria-labelledby="reviews-title"
      className={`public-reviews-section${standalone ? ' public-reviews-section--page' : ''}`}
    >
      <div className="public-container">
        <div className="public-reviews-heading">
          <div>
            <p className="public-eyebrow">GOOGLE REVIEWS</p>
            <Heading id="reviews-title">{standalone ? 'Reviews from the road.' : 'Learner stories, coming soon.'}</Heading>
          </div>
          <div className="public-reviews-summary">
            <strong>{publicSite.reviews.summary.rating}</strong>
            <span aria-hidden="true">★★★★★</span>
            <p>{publicSite.reviews.summary.count} Google reviews</p>
          </div>
        </div>
        <div className="public-reviews-grid">
          {publicSite.reviews.entries.map((review) => (
            <article className="public-review-card" key={review.id}>
              <div
                aria-label="5 out of 5 stars (placeholder)"
                className="public-review-stars"
                role="img"
              >
                ★★★★★
              </div>
              <p>{review.excerpt}</p>
              <footer>
                <span>{review.author}</span>
                <span>Google review · placeholder</span>
              </footer>
            </article>
          ))}
        </div>
        {!standalone && (
          <Link className="public-text-link public-reviews-link" to="/reviews">
            Reviews <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        )}
      </div>
    </section>
  )
}

export default ReviewsSection
