import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const require = createRequire(import.meta.url);

function resolvePdfjsDistDir(): string {
  const pkgJsonPath = require.resolve('pdfjs-dist/package.json');
  return path.dirname(pkgJsonPath);
}

const MIME_TYPES: Record<string, string> = {
  '.bcmap': 'application/octet-stream',
  '.pfb': 'application/octet-stream',
  '.ttf': 'font/ttf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.properties': 'text/plain; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

function pdfjsLocalAssetsPlugin(): Plugin {
  let pdfjsDir = '';
  let resolvedOutDir = path.resolve(import.meta.dirname, 'dist');

  return {
    name: 'pdfjs-local-assets',
    configResolved(config) {
      pdfjsDir = resolvePdfjsDistDir();
      resolvedOutDir = path.resolve(config.root, config.build.outDir);
    },
    configureServer(server) {
      if (!pdfjsDir) {
        pdfjsDir = resolvePdfjsDistDir();
      }
      server.middlewares.use('/pdfjs', (req, res, next) => {
        const rawUrl = req.url?.split('?')[0] ?? '';
        const cleanRel = decodeURIComponent(rawUrl).replace(/^\/+/, '');
        if (!cleanRel.startsWith('cmaps/') && !cleanRel.startsWith('standard_fonts/')) {
          next();
          return;
        }
        const targetPath = path.resolve(pdfjsDir, cleanRel);
        if (!targetPath.startsWith(pdfjsDir + path.sep) || !fs.existsSync(targetPath)) {
          next();
          return;
        }
        const stat = fs.statSync(targetPath);
        if (!stat.isFile()) {
          next();
          return;
        }
        const ext = path.extname(targetPath).toLowerCase();
        res.setHeader('Content-Type', MIME_TYPES[ext] ?? 'application/octet-stream');
        res.setHeader('Cache-Control', 'public, max-age=3600');
        fs.createReadStream(targetPath).pipe(res);
      });
    },
    writeBundle() {
      if (!pdfjsDir) {
        pdfjsDir = resolvePdfjsDistDir();
      }
      const targetRoot = path.join(resolvedOutDir, 'pdfjs');
      for (const subdir of ['cmaps', 'standard_fonts']) {
        const src = path.join(pdfjsDir, subdir);
        const dest = path.join(targetRoot, subdir);
        if (fs.existsSync(src)) {
          fs.mkdirSync(dest, { recursive: true });
          fs.cpSync(src, dest, { recursive: true });
        }
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), pdfjsLocalAssetsPlugin()],
  optimizeDeps: {
    exclude: ['pdfjs-dist'],
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
});
