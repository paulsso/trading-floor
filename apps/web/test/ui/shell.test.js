// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { DISCLAIMER } from '@tf/core';
import { renderShell } from '../../src/ui/shell.js';

describe('renderShell', () => {
  it('renders the empty state and the disclaimer footer', () => {
    const root = document.createElement('div');
    renderShell(root);
    expect(root.textContent).toContain('Search a company to begin');
    expect(root.querySelector('footer')?.textContent).toContain(DISCLAIMER);
  });
});
