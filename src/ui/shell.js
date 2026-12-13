// @ts-check

export const DISCLAIMER = 'For educational purposes only. Not financial advice.';

/**
 * Renders the static app shell (milestone 0 placeholder). Replaced by real
 * components in milestone 3.
 * @param {HTMLElement} root
 */
export function renderShell(root) {
  root.innerHTML = `
    <header class="border-b border-slate-200 px-4 py-3 dark:border-slate-800">
      <h1 class="text-lg font-semibold">Stock Valuation Dashboard</h1>
    </header>
    <main class="flex flex-1 items-center justify-center px-4 py-12">
      <p class="text-slate-600 dark:text-slate-400">Search a ticker to begin</p>
    </main>
    <footer class="border-t border-slate-200 px-4 py-3 text-center text-sm text-slate-600 dark:border-slate-800 dark:text-slate-400">
      ${DISCLAIMER}
    </footer>
  `;
}
