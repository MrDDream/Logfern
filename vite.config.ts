import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // Chemins relatifs : le build fonctionne aussi bien à la racine d'un domaine
  // que dans un sous-dossier (GitHub Pages : /Logfern/).
  base: './',
  plugins: [react()],
  test: {
    environment: 'node',
  },
});
