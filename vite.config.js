import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
export default defineConfig({ resolve:{alias:{vue:'vue/dist/vue.esm-bundler.js'}}, plugins:[vue()], build:{outDir:'assets', emptyOutDir:true, rollupOptions:{input:'js/app/main.js',output:{entryFileNames:'main.js',chunkFileNames:'chunks/[name]-[hash].js',assetFileNames:'[name]-[hash][extname]'}}} })
