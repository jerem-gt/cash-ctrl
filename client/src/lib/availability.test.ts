import { describe, expect, it } from 'vitest';

import { AVAILABILITIES, isAvailability } from './availability';

describe('isAvailability', () => {
  it('accepte les valeurs connues et refuse le reste', () => {
    expect(AVAILABILITIES).toEqual(['available', 'home_purchase', 'locked']);
    expect(AVAILABILITIES.every(isAvailability)).toBe(true);
    expect(['', 'autre', 'toString', 5, null].some(isAvailability)).toBe(false);
  });
});
