export function required<T>(value: T | undefined, label: string): T {
  if (value === undefined) {
    throw new RangeError(`${label} is missing`);
  }
  return value;
}

export function requiredAt<T>(values: ArrayLike<T>, index: number, label: string): T {
  const value = values[index];
  if (value === undefined) {
    throw new RangeError(`${label}[${index}] is missing`);
  }
  return value;
}
