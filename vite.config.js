import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: '/Nabdjo/',
  plugins: [react()],
  build: {
    sourcemap: false,
    target: 'es2022',
  },
});