import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';

export default defineConfig(() => {
    // No API key is built into the page any more: the Gemini key is entered in the app and
    // kept in the browser (services/geminiService.ts).
    return {
        base: '/nectarinjector/',
        plugins: [
            react(),
            {
                name: 'serve-binary-tmp-assets',
                configureServer(server) {
                    server.middlewares.use((req, res, next) => {
                        if (!req.url) return next();
                        // Never intercept Vite's internal module wrapper requests (?import, ?url, ?inline)
                        if (req.url.includes('?import') || req.url.includes('&import')) {
                            return next();
                        }
                        const cleanPath = decodeURIComponent(req.url.split('?')[0]);
                        if (/\.(tem|sno|tmp|pal|glb)$/i.test(cleanPath)) {
                            const relPath = cleanPath.replace(/^\/+/, '');
                            const fullPath = path.resolve(process.cwd(), relPath);
                            if (fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
                                const buf = fs.readFileSync(fullPath);
                                res.statusCode = 200;
                                res.setHeader('Content-Type', 'application/octet-stream');
                                res.setHeader('Content-Length', buf.byteLength);
                                res.end(buf);
                                return;
                            }
                        }
                        next();
                    });
                },
            },
        ],
        assetsInclude: [
            '**/*.tem',
            '**/*.TEM',
            '**/*.sno',
            '**/*.SNO',
            '**/*.tmp',
            '**/*.TMP',
            '**/*.pal',
            '**/*.PAL',
            '**/*.glb',
            '**/*.GLB',
        ],
        server: {
            port: 3000,
            host: '0.0.0.0',
        },
    };
});
