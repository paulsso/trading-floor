// @ts-check
import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  // GitHub Pages serves from /<repo>/; CI sets VITE_BASE for the deploy build.
  base: process.env.VITE_BASE ?? '/',
  plugins: [tailwindcss()],
  server: {
    proxy: { '/api': `http://localhost:${process.env.PORT ?? 3000}` },
  },
});
