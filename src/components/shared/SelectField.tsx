import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

// Radix does not allow an item with an empty value.
const EMPTY = '__empty__'

interface SelectFieldProps<T extends string> {
  options: readonly (readonly [value: T, label: string])[]
  value?: T
  onValueChange?: (value: T) => void
  /** Shown while nothing is chosen. Add an option with the value '' instead when "none" is a real choice. */
  placeholder?: string
  name?: string
  required?: boolean
  'aria-label'?: string
}

export function SelectField<T extends string>({ options, value, onValueChange, placeholder, 'aria-label': label, ...props }: SelectFieldProps<T>) {
  const hasEmptyOption = options.some(([option]) => option === '')
  return (
    <Select
      onValueChange={(next) => onValueChange?.((next === EMPTY ? '' : next) as T)}
      value={value === '' && hasEmptyOption ? EMPTY : value}
      {...props}
    >
      <SelectTrigger aria-label={label}><SelectValue placeholder={placeholder} /></SelectTrigger>
      <SelectContent>
        {options.map(([option, text]) => <SelectItem key={option} value={option || EMPTY}>{text}</SelectItem>)}
      </SelectContent>
    </Select>
  )
}
