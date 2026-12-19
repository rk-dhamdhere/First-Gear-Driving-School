interface MoneyProps {
  amount: number
  className?: string
}

const indianRupees = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 2,
})

export function Money({ amount, className = '' }: MoneyProps) {
  return <span className={className}>{indianRupees.format(amount)}</span>
}
