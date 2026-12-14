type StudyNumberProps = {
  value: number | string
  className?: string
}

/** Tabular figures for live counts, scores, and chapter/page references. */
export function StudyNumber({ value, className }: StudyNumberProps) {
  return <span className={className ? `s84-num ${className}` : 's84-num'}>{value}</span>
}
