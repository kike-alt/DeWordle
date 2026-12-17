export function first<T>(items: readonly T[]): T | undefined {
  return items[0]
}

export function chunk<T>(items: readonly T[], size: number): T[][] {
  if (size <= 0) return [Array.from(items)]
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}
