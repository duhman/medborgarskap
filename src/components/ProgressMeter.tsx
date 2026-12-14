type Props = {
  value: number
  max: number
  className?: string
}

/** One segment per step. The visible count next to this strip is the accessible value. */
export function ProgressMeter({ value, max, className = '' }: Props) {
  return (
    <div aria-hidden="true" className={`flex gap-1 ${className}`}>
      {Array.from({ length: max }, (_, i) => (
        <span key={i} className={`h-2 flex-1 ${i < value ? 'bg-ink' : 'bg-line'}`} />
      ))}
    </div>
  )
}
