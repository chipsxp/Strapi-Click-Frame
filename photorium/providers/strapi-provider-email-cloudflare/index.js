'use strict';

const CLOUDFLARE_API_BASE = 'https://api.cloudflare.com/client/v4';
const REQUEST_TIMEOUT_MS = 15000;
const LOCAL_FRONTEND_ORIGIN_RE = /https?:\/\/(?:localhost|127\.0\.0\.1):4321/gi;
const LOCALHOST_CHECK_RE = /^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?(?:\/|$)/i;

/**
 * Parse a single email input (string like "Name <email@domain.com>", plain email,
 * or { address/email, name } object) into Cloudflare REST API's accepted address shape:
 * { address, name } when a display name exists, or a plain email string.
 */
function parseSingleAddress(raw) {
  if (!raw) return null;

  if (typeof raw === 'object') {
    const rawAddr =
      typeof raw.address === 'string'
        ? raw.address
        : typeof raw.email === 'string'
          ? raw.email
          : '';
    const address = rawAddr.trim();
    if (!address) return null;
    const name = typeof raw.name === 'string' ? raw.name.trim() : '';
    return name ? { address, name } : address;
  }

  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const angleMatch = trimmed.match(/^(?:"?([^"<]*)"?\s*)?<([^<>@\s]+@[^<>@\s]+)>$/);
  if (angleMatch) {
    const name = (angleMatch[1] || '').trim();
    const address = angleMatch[2].trim();
    return name ? { address, name } : address;
  }

  return trimmed;
}

/**
 * Extract the bare lowercase email address from a parsed address for validation.
 */
function extractBareEmail(parsed) {
  if (!parsed) return '';
  if (typeof parsed === 'string') return parsed.toLowerCase();
  if (typeof parsed === 'object' && typeof parsed.address === 'string') {
    return parsed.address.toLowerCase();
  }
  return '';
}

/**
 * Parse single or multiple recipients into an array as expected by Cloudflare's REST schema.
 */
function parseRecipientField(input) {
  if (!input) return undefined;

  if (Array.isArray(input)) {
    const list = input.map(parseSingleAddress).filter(Boolean);
    return list.length > 0 ? list : undefined;
  }

  if (typeof input === 'string' && input.includes(',') && !input.includes('<')) {
    const list = input
      .split(',')
      .map((part) => parseSingleAddress(part))
      .filter(Boolean);
    return list.length > 0 ? list : undefined;
  }

  const single = parseSingleAddress(input);
  return single ? [single] : undefined;
}

/**
 * Rewrite accidental http://localhost:4321 or http://127.0.0.1:4321 links
 * when a non-localhost FRONTEND_URL is configured.
 */
function rewriteLocalLinks(content, frontendUrl) {
  if (typeof content !== 'string' || !content) return content;
  if (!frontendUrl || LOCALHOST_CHECK_RE.test(frontendUrl)) return content;
  const normalizedBase = frontendUrl.replace(/\/+$/, '');
  return content.replace(LOCAL_FRONTEND_ORIGIN_RE, normalizedBase);
}

/**
 * Format Cloudflare v4 error array safely (never includes auth headers/tokens).
 */
function formatCloudflareErrors(data, status) {
  if (data && Array.isArray(data.errors) && data.errors.length > 0) {
    return data.errors
      .map((err) => {
        const code = err && err.code !== undefined ? `[${err.code}] ` : '';
        const msg = err && typeof err.message === 'string' ? err.message : 'Unknown error';
        return `${code}${msg}`;
      })
      .join('; ');
  }
  return `HTTP ${status}`;
}

async function callTokenVerify(url, apiToken) {
  const res = await fetch(url, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${apiToken}`,
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const data = await res.json().catch(() => null);
  return { ok: Boolean(res.ok && data && data.success === true), status: res.status, data };
}

module.exports = {
  init(providerOptions = {}, settings = {}) {
    const accountId =
      typeof providerOptions.accountId === 'string' ? providerOptions.accountId.trim() : '';
    const apiToken =
      typeof providerOptions.apiToken === 'string' ? providerOptions.apiToken.trim() : '';
    const frontendUrl =
      typeof providerOptions.frontendUrl === 'string' ? providerOptions.frontendUrl.trim() : '';

    return {
      async send(options = {}) {
        if (!accountId) {
          throw new Error(
            'Cloudflare Email provider is missing CLOUDFLARE_ACCOUNT_ID configuration.'
          );
        }
        if (!apiToken) {
          throw new Error(
            'Cloudflare Email provider is missing CLOUDFLARE_EMAIL_API_TOKEN configuration.'
          );
        }

        const defaultFrom = parseSingleAddress(settings.defaultFrom);
        let fromAddress = parseSingleAddress(options.from) || defaultFrom;

        // Guard against Strapi's unverified built-in fallback sender (no-reply@strapi.io)
        if (extractBareEmail(fromAddress) === 'no-reply@strapi.io' && defaultFrom) {
          fromAddress = defaultFrom;
        }

        if (!fromAddress) {
          throw new Error('Cloudflare Email provider requires a valid "from" address.');
        }

        const toField = parseRecipientField(options.to);
        const ccField = parseRecipientField(options.cc);
        const bccField = parseRecipientField(options.bcc);

        if (!toField && !ccField && !bccField) {
          throw new Error('Cloudflare Email provider requires at least one recipient (to/cc/bcc).');
        }

        const replyToAddress =
          parseSingleAddress(options.replyTo) || parseSingleAddress(settings.defaultReplyTo);

        const subject =
          typeof options.subject === 'string' && options.subject.trim()
            ? options.subject.trim()
            : '(No subject)';

        const rawHtml = typeof options.html === 'string' ? options.html : undefined;
        const rawText = typeof options.text === 'string' ? options.text : undefined;

        const html = rewriteLocalLinks(rawHtml, frontendUrl);
        const text = rewriteLocalLinks(
          rawText !== undefined
            ? rawText
            : rawHtml
              ? rawHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
              : '',
          frontendUrl
        );

        const payload = {
          from: fromAddress,
          subject,
        };

        if (toField) payload.to = toField;
        if (ccField) payload.cc = ccField;
        if (bccField) payload.bcc = bccField;
        if (replyToAddress) payload.reply_to = replyToAddress;
        if (html) payload.html = html;
        if (text) payload.text = text;

        const endpoint = `${CLOUDFLARE_API_BASE}/accounts/${encodeURIComponent(accountId)}/email/sending/send`;

        const res = await fetch(endpoint, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiToken}`,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });

        const data = await res.json().catch(() => null);

        if (!res.ok || !data || data.success !== true) {
          const detail = formatCloudflareErrors(data, res.status);
          throw new Error(`Cloudflare Email Sending API failed (${res.status}): ${detail}`);
        }

        return {
          messageId: data.result && data.result.message_id ? data.result.message_id : undefined,
        };
      },

      async verify() {
        if (!accountId || !apiToken) {
          throw new Error(
            'Missing CLOUDFLARE_ACCOUNT_ID or CLOUDFLARE_EMAIL_API_TOKEN for verification.'
          );
        }

        const accountVerifyUrl = `${CLOUDFLARE_API_BASE}/accounts/${encodeURIComponent(accountId)}/tokens/verify`;
        const userVerifyUrl = `${CLOUDFLARE_API_BASE}/user/tokens/verify`;

        const [primaryUrl, fallbackUrl] = apiToken.startsWith('cfut_')
          ? [userVerifyUrl, accountVerifyUrl]
          : [accountVerifyUrl, userVerifyUrl];

        const first = await callTokenVerify(primaryUrl, apiToken);
        if (first.ok) {
          return true;
        }

        const second = await callTokenVerify(fallbackUrl, apiToken);
        if (second.ok) {
          return true;
        }

        const detail = formatCloudflareErrors(first.data, first.status);
        throw new Error(`Cloudflare token verification failed: ${detail}`);
      },

      isIdle() {
        return true;
      },

      close() {
        // Stateless HTTPS transport — nothing to close.
      },

      getCapabilities() {
        return {
          transport: {
            host: 'api.cloudflare.com',
            port: 443,
            secure: true,
          },
          auth: {
            type: 'bearer',
            user: accountId ? `account:${accountId.slice(0, 8)}...` : 'cloudflare-api-token',
          },
          features: ['https-rest-api'],
        };
      },
    };
  },
};
