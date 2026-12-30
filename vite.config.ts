import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// On Vercel, /api/ws is api/ws.js. On your own computer, `npm run relay` runs the same file.
const proxy = { '/api': { target: 'ws://127.0.0.1:3001', ws: true } };

/**
 * For the website only: tells browsers to run our own script and no other, and to talk only to our relay and the
 * PeerJS server. If someone ever finds a way to put a script of their own on the page, the browser refuses it.
 */
function onlyOurScript(): Plugin {
  return {
    name: 'only-our-script', apply: 'build', enforce: 'post',
    closeBundle() {
      if (!process.env.VERCEL) return;
      const page = readFileSync('dist/index.html', 'utf8');
      const hashes = [...page.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`);
      if (hashes.length === 0) throw new Error('No script found in the page to protect.');
      const start = '<meta charset="utf-8" />';
      if (!page.includes(start)) throw new Error('No place found in the page for the security rules.');
      const rules = [
        "default-src 'none'", `script-src ${hashes.join(' ')}`, "style-src 'unsafe-inline'", "img-src 'self' data: blob:", 'font-src data:', 'worker-src blob:',
        "connect-src 'self' data: blob: wss://*.vercel.app https://0.peerjs.com wss://0.peerjs.com", "base-uri 'none'", "form-action 'none'", "object-src 'none'",
      ].join('; ');
      writeFileSync('dist/index.html', page.replace(start, () => `${start}\n    <meta http-equiv="Content-Security-Policy" content="${rules}" />`));
    },
  };
}

// Everything ends up in one dist/index.html, so the game runs by opening a single file.
// Laptops often have a browser that is a few years old, so new ways of writing JavaScript are turned into older ones.
export default defineConfig({ build: { target: ['chrome87', 'edge88', 'firefox78', 'safari15'] }, plugins: [react(), viteSingleFile(), onlyOurScript()], server: { proxy }, preview: { proxy } });
