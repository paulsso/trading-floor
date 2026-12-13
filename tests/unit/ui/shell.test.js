// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { renderShell, DISCLAIMER } from '../../../src/ui/shell.js';

describe('renderShell', () => {
  it('renders the empty state and the disclaimer footer', () => {
    const root = document.createElement('div');
    renderShell(root);
    expect(root.textContent).toContain('Search a ticker to begin');
    expect(root.querySelector('footer')?.textContent).toContain(DISCLAIMER);
  });

  it('uses the exact disclaimer wording from the spec', () => {
    expect(DISCLAIMER).toBe('For educational purposes only. Not financial advice.');
  });
});
