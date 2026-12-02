import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

// Link previews need an absolute image URL. On Vercel the site address is known at build time;
// SITE_URL overrides it (set it when a custom domain is attached).
function siteUrl(): Plugin {
  const env = process.env;
  const host = env.SITE_URL ?? (env.VERCEL_ENV === 'production' && env.VERCEL_PROJECT_PRODUCTION_URL ? env.VERCEL_PROJECT_PRODUCTION_URL : env.VERCEL_URL) ?? '';
  const base = host === '' ? '' : (host.startsWith('http') ? host : `https://${host}`).replace(/\/$/, '');
  return { name: 'anthill-site-url', transformIndexHtml: (html) => html.replaceAll('%SITE_URL%', base) };
}

export default defineConfig({
  plugins: [react(), siteUrl()],
  worker: { format: 'es' },
  build: { target: 'es2022', sourcemap: false },
});
