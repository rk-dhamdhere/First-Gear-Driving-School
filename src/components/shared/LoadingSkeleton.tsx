interface LoadingSkeletonProps {
  lines?: number
  className?: string
}

export function LoadingSkeleton({ lines = 3, className = '' }: LoadingSkeletonProps) {
  return (
    <div role="status" aria-label="Loading" className={`w1-skeleton ${className}`}>
      {Array.from({ length: lines }, (_, index) => (
        <div
          key={index}
          className={`w1-skeleton__line ${index === lines - 1 ? 'w1-skeleton__line--short' : ''}`}
        />
      ))}
    </div>
  )
}
