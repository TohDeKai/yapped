import { defineConfig } from 'vite';
import { SITE_URL } from './src/config';
import { previewTags } from './src/meta';

export default defineConfig({
  plugins: [
    {
      name: 'yapped-preview-tags',
      transformIndexHtml: (html) => html.replace('<!-- preview-tags -->', previewTags(SITE_URL)),
    },
  ],
});
