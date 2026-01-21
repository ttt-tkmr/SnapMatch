import { defineConfig } from 'vite';

export default defineConfig({
    server: {
        // HTTPSはモバイルデバイスからのカメラアクセスに必要
        // localhostからのアクセスはHTTPでも動作
        https: false,
        host: '0.0.0.0',
        port: 5173,
        proxy: {
            '/api': {
                target: 'http://localhost:3000',
                changeOrigin: true
            }
        }
    },
    build: {
        outDir: 'dist',
        sourcemap: true
    }
});
