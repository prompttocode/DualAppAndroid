export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 B';
  }

  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unitIndex = 0;

  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }

  return `${value.toFixed(value >= 10 || unitIndex === 0 ? 0 : 1)} ${units[unitIndex]}`;
}

export function formatDateTime(timestamp: number | null): string {
  if (!timestamp) {
    return 'Never';
  }

  return new Date(timestamp).toLocaleString();
}

export function joinFlags(flags: ReadonlyArray<string>): string {
  return flags.length > 0 ? flags.join(', ') : 'none';
}
