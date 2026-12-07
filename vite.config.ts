import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  // На GitHub Pages приложение лежит в подпапке /SecondBrain/ (передаётся через VITE_BASE в deploy.yml).
  // Для локальной разработки, E2E-тестов и Android APK используется корень '/'.
  base: process.env.VITE_BASE || '/',
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: null,
      includeAssets: ['favicon.svg', 'apple-touch-icon.png', 'theme-init.js'],
      manifest: {
        name: 'SecondBrain',
        short_name: 'SecondBrain',
        description: 'Заметки, которые помнят людей, даты и договорённости',
        lang: 'ru',
        display: 'standalone',
        theme_color: '#3B6FD4',
        background_color: '#16171d',
        share_target: {
          action: './',
          method: 'GET',
          params: {
            title: 'title',
            text: 'text',
            url: 'url',
          },
        },
        // Быстрый запуск: при долгом нажатии на значок приложения предлагаются частые действия
        shortcuts: [
          {
            name: 'Новая запись',
            short_name: 'Запись',
            description: 'Сразу открыть поле для быстрой заметки',
            url: './#/',
            icons: [{ src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
          },
          {
            name: 'Новая задача',
            short_name: 'Задача',
            description: 'Создать задачу со сроком и напоминанием',
            url: './#/compose?kind=task',
            icons: [{ src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
          },
          {
            name: 'Разбор дня',
            short_name: 'Разбор',
            description: 'Открыть вечерний разбор и неразобранные заметки',
            url: './#/review',
            icons: [{ src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
          },
        ],
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'pwa-maskable-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}'],
      },
    }),
  ],
})
