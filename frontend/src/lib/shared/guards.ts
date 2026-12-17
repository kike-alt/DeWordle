export function isDefined<T>(value: T | null | undefined): value is T {
  return value !== null && value !== undefined
}

export function nonEmpty(value: string): boolean {
  return value.trim().length > 0
}
