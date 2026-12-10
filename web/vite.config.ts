/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  // Relative base so the static build works from any host path.
  base: './',
  test: {
    environment: 'node',
  },
})
