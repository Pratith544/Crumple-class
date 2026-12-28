import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Everything ends up in one dist/index.html, so the game runs by opening a single file.
export default defineConfig({ plugins: [react(), viteSingleFile()] });
