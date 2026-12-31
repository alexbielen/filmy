import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

export default defineConfig({
  // Relative, so the build works at any address, including GitHub Pages' /<repo>/.
  base: './',
  plugins: [vue()],
})
