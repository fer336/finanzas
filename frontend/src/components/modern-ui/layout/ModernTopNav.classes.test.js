import { describe, expect, it } from 'vitest';
import source from './ModernTopNav.jsx?raw';

// Tailwind only generates the classes it finds written out in the source. A variant built
// at runtime (`${WIDE}:flex`) renders the right class name but ships no CSS for it, so the
// wide-screen layout of the top bar silently never applied.
describe('ModernTopNav wide-screen classes', () => {
  it('spells every breakpoint variant literally', () => {
    expect(source).not.toMatch(/\$\{[A-Za-z_]+\}:/);
    for (const cls of ['hidden min-[1600px]:flex', 'min-[1600px]:hidden', 'hidden min-[1600px]:block']) {
      expect(source).toContain(cls);
    }
  });
});
