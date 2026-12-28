import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// On Vercel, /api/ws is api/ws.js. On your own computer, `npm run relay` runs the same file.
const proxy = { '/api': { target: 'ws://127.0.0.1:3001', ws: true } };

// Everything ends up in one dist/index.html, so the game runs by opening a single file.
export default defineConfig({ plugins: [react(), viteSingleFile()], server: { proxy }, preview: { proxy } });
