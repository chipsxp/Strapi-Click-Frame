import type { Core } from '@strapi/strapi';

const config = ({ env }: Core.Config.Shared.ConfigParams): Core.Config.Plugin => ({
  upload: {
    config: {
      provider: 'strapi-provider-upload-imagekit',
      providerOptions: {
        publicKey: env('IMAGEKIT_PUBLIC_KEY', 'dummy_public_key'),
        privateKey: env('IMAGEKIT_PRIVATE_KEY', 'dummy_private_key'),
        urlEndpoint: env('IMAGEKIT_URL_ENDPOINT', 'https://ik.imagekit.io/dummy'),
        transformation: {
          format: 'webp,avif',
          quality: 80,
        },
      },
      sizeLimit: 15 * 1024 * 1024, // 15MB max
    },
  },
  imagekit: {
    enabled: true,
    config: {
      publicKey: env('IMAGEKIT_PUBLIC_KEY', 'dummy_public_key'),
      privateKey: env('IMAGEKIT_PRIVATE_KEY', 'dummy_private_key'),
      urlEndpoint: env('IMAGEKIT_URL_ENDPOINT', 'https://ik.imagekit.io/dummy'),
    },
  },
  email: {
    config: {
      provider: 'strapi-provider-email-cloudflare',
      providerOptions: {
        accountId: env('CLOUDFLARE_ACCOUNT_ID', ''),
        apiToken: env('CLOUDFLARE_EMAIL_API_TOKEN', ''),
        frontendUrl: env(
          'FRONTEND_URL',
          process.env.NODE_ENV === 'production'
            ? 'https://chipncheddar.com'
            : 'http://localhost:4321'
        ),
      },
      settings: {
        defaultFrom: env('EMAIL_FROM', 'ChipnCheddar <support@chipncheddar.com>'),
        defaultReplyTo: env('EMAIL_REPLY_TO', 'support@chipncheddar.com'),
      },
    },
  },
});

export default config;
