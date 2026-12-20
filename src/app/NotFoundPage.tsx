import { Link } from 'react-router-dom'
import { site } from '@/content/site'
import '@/styles/public-inner.css'

export default function NotFoundPage() {
  return (
    <div className="inner-page inner-not-found">
      <header className="inner-page-header">
        <h1>{site.notFound.title}</h1>
        <p>{site.notFound.description}</p>
      </header>
      <Link className="w1-button w1-button--primary w1-button--public" to="/">{site.notFound.home}</Link>
    </div>
  )
}
