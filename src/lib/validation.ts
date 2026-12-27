export function isWhitespaceOnly(value: string | null | undefined): boolean {
  return !value || value.trim().length === 0;
}

export function hasRejectionReason(value: string | null | undefined): boolean {
  return !isWhitespaceOnly(value);
}

export function formatAdminDate(value: string | null, hasNoExpiry = false): string {
  if (hasNoExpiry || !value) return 'No expiry';
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}
