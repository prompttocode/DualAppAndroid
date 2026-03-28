import {formatBytes, formatDateTime, joinFlags} from '../src/utils/format';

describe('format helpers', () => {
  it('formats bytes with sensible units', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(1024)).toBe('1.0 KB');
    expect(formatBytes(5 * 1024 * 1024)).toBe('5.0 MB');
  });

  it('formats optional timestamps and flags', () => {
    expect(formatDateTime(null)).toBe('Never');
    expect(joinFlags([])).toBe('none');
    expect(joinFlags(['camera', 'contacts'])).toBe('camera, contacts');
  });
});
