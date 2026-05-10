/**
 * Spintax: {a|b|c} → pilih satu segmen secara acak. Mendukung bersarang: {a|{b|c}}.
 * Pipe di dalam teks biasa tidak diproses kecuali dibungkus {...}.
 */
export function expandSpintax(input) {
  if (input == null || input === '') return '';
  let s = String(input);
  const re = /\{([^{}]*)\}/;
  let guard = 0;
  const max = 2000;
  while (re.test(s) && guard++ < max) {
    s = s.replace(re, (_, inner) => {
      const parts = inner.split('|');
      const opts = parts.map((p) => p.trim()).filter((p) => p.length > 0);
      const pool = opts.length ? opts : parts.map((p) => p.trim());
      if (!pool.length) return '';
      return pool[Math.floor(Math.random() * pool.length)];
    });
  }
  return s;
}
