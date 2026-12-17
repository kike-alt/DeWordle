export function labelCount(label: string, count: number): string {
  return `${count} ${label}${count === 1 ? '' : 's'}`
}

export function truncate(value: string, max: number): string {
  if (value.length <= max) return value
  return `${value.slice(0, Math.max(0, max - 1))}…`
}
