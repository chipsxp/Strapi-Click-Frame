import type { Core } from '@strapi/strapi';

const config: Core.Config.Middlewares = [
  'strapi::logger',
  'strapi::errors',
  {
    name: 'strapi::security',
    config: {
      contentSecurityPolicy: {
        useDefaults: true,
        directives: {
          'connect-src': ["'self'", 'https:'],
          'img-src': ["'self'", 'data:', 'blob:', 'market-assets.strapi.io', 'ik.imagekit.io'],
          'media-src': ["'self'", 'data:', 'blob:', 'ik.imagekit.io'],
          // ImageKit's admin Media Library page embeds an iframe from
          // https://eml.imagekit.io/media-library-widget. Without an explicit
          // frame-src, CSP falls back to `default-src 'self'` (helmet default)
          // and the browser silently blocks the iframe, leaving the ImageKit
          // admin page blank. See docs/Imagekit-Plugin/imagekit-plugin-strapi.md.
          'frame-src': [
            "'self'",
            'https://eml.imagekit.io',
            'https://imagekit.io',
            'https://*.imagekit.io',
          ],
          upgradeInsecureRequests: null,
        },
      },
    },
  },
  'strapi::cors',
  'strapi::poweredBy',
  'strapi::query',
  'global::rate-limit',
  'strapi::body',
  'strapi::session',
  'strapi::favicon',
  'strapi::public',
];

export default config;
