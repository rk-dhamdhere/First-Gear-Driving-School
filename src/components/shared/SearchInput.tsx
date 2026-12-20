import { Search } from 'lucide-react'
import type { InputHTMLAttributes } from 'react'

interface SearchInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'type' | 'value'> {
  value: string
  onChange: (value: string) => void
  label?: string
}

export function SearchInput({
  value,
  onChange,
  label,
  placeholder = 'Search...',
  className = '',
  ...inputProps
}: SearchInputProps) {
  return (
    <label className="relative block">
      <span className="sr-only">{label ?? placeholder}</span>
      <Search aria-hidden="true" className="w1-search-input__icon" />
      <input
        {...inputProps}
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className={`w1-control w1-input w1-search-input__field ${className}`}
      />
    </label>
  )
}
