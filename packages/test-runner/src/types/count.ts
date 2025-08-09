export function parseCount(value: unknown): { count: number; greaterThan: boolean } {
  if (value === undefined) return { count: 1, greaterThan: false };
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) {
    return { count: value, greaterThan: false };
  }
  if (typeof value === 'string') {
    const match = /^(>)?\s*(\d+)$/.exec(value.trim());
    if (match && Number.isSafeInteger(Number(match[2]))) {
      return { count: Number(match[2]), greaterThan: Boolean(match[1]) };
    }
  }
  throw new Error('A count assertion requires a non-negative integer or an expression such as "> 0".');
}
