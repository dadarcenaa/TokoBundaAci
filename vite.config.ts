import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

function posApiDevPlugin(): Plugin {
  return {
    name: 'pos-bunda-aci-api',
    async configureServer(server) {
      const mod = await server.ssrLoadModule('/server/index.ts');
      const { app, close } = mod.createApp();
      server.httpServer?.on('close', () => {
        void close();
      });
      server.middlewares.use((req, res, next) => {
        if (req.url && req.url.startsWith('/api')) {
          return app(req, res, next);
        }
        next();
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), posApiDevPlugin()],
});
