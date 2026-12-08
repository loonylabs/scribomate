import { useEffect, useState } from 'react';

/**
 * Returns a debounced copy of `value` that updates at most once per
 * `delay` milliseconds. Useful for rate-limiting API calls driven by
 * rapidly-changing inputs (autocomplete, live-search, etc.).
 *
 * @example
 *   const input = useState('');
 *   const debouncedInput = useDebouncedValue(input, 300);
 *   useEffect(() => { fetch(...) }, [debouncedInput]);
 */
export function useDebouncedValue<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const handle = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(handle);
  }, [value, delay]);

  return debounced;
}
