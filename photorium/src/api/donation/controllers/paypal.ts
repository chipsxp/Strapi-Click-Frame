import { Context } from 'koa';

interface PayPalTokenResponse {
  access_token?: string;
  error_description?: string;
  error?: string;
}

interface PayPalOrderResponse {
  id?: string;
  status?: string;
  message?: string;
  purchase_units?: Array<{
    custom_id?: string;
    payments?: {
      captures?: Array<{
        status?: string;
        amount?: {
          value?: string;
        };
      }>;
    };
  }>;
}

interface StateUser {
  id: number;
  documentId: string;
  nickname?: string;
  username?: string;
}

interface CreateOrderBody {
  amount?: string | number;
  type?: string;
}

interface CaptureOrderBody {
  orderID?: string;
  isAnonymous?: boolean;
  nickname?: string;
  type?: string;
}

const CHEDDAR_PRICE_USD = '1.99';

function getPayPalBaseUrl(): string {
  return process.env.PAYPAL_MODE === 'live'
    ? 'https://api-m.paypal.com'
    : 'https://api-m.sandbox.paypal.com';
}

async function getPayPalAccessToken(): Promise<string> {
  const clientId = process.env.PAYPAL_CLIENT_ID;
  const secret = process.env.PAYPAL_SECRET;

  if (!clientId || !secret) {
    throw new Error('PayPal credentials missing from environment.');
  }

  const auth = Buffer.from(`${clientId}:${secret}`).toString('base64');
  const response = await fetch(`${getPayPalBaseUrl()}/v1/oauth2/token`, {
    method: 'POST',
    body: 'grant_type=client_credentials',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
  });

  const data = (await response.json()) as PayPalTokenResponse;
  if (!response.ok || !data.access_token) {
    throw new Error(`Failed to get PayPal access token: ${data.error_description || data.error || response.status}`);
  }

  return data.access_token;
}

function currentMonthKey(): string {
  const now = new Date();
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
}

export default {
  async createOrder(ctx: Context) {
    try {
      const body = (ctx.request.body as CreateOrderBody | undefined) ?? {};
      const orderType = body.type === 'cheddar' ? 'cheddar' : 'tip';
      const user = ctx.state.user as StateUser | undefined;

      if (orderType === 'cheddar' && !user) {
        return ctx.unauthorized('Please log in to purchase a Cheddar chip.');
      }

      const rawAmount = orderType === 'cheddar' ? CHEDDAR_PRICE_USD : String(body.amount ?? '');
      const parsedAmount = Number.parseFloat(rawAmount);

      if (!Number.isFinite(parsedAmount) || parsedAmount <= 0 || parsedAmount > 10_000) {
        return ctx.badRequest('Invalid amount.');
      }

      const accessToken = await getPayPalAccessToken();
      const response = await fetch(`${getPayPalBaseUrl()}/v2/checkout/orders`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          intent: 'CAPTURE',
          purchase_units: [
            {
              custom_id: orderType === 'cheddar' && user?.documentId ? `cheddar:${user.documentId}` : orderType,
              amount: {
                currency_code: 'USD',
                value: parsedAmount.toFixed(2),
              },
              description: orderType === 'cheddar' ? 'Premium Cheddar Chip' : 'Support the Hub Donation',
            },
          ],
        }),
      });

      const data = (await response.json()) as PayPalOrderResponse;
      if (!response.ok || !data.id) {
        return ctx.badRequest(data.message || 'Failed to create PayPal order.');
      }

      return ctx.send({ id: data.id });
    } catch (err) {
      strapi.log.error('PayPal createOrder error:', err);
      return ctx.internalServerError('Failed to create order.');
    }
  },

  async captureOrder(ctx: Context) {
    try {
      const body = (ctx.request.body as CaptureOrderBody | undefined) ?? {};
      const { orderID, isAnonymous, nickname } = body;
      const user = ctx.state.user as StateUser | undefined;

      if (!orderID || !/^[A-Za-z0-9-]+$/.test(orderID)) {
        return ctx.badRequest('Valid orderID is required.');
      }

      // Idempotency guard: an orderID is captured exactly once. A replay must NOT
      // re-capture or re-credit — this blocks donation double-writes and cheddar farming.
      const alreadyRecorded = await strapi.db.query('api::donation.donation').findOne({
        where: { paypal_order_id: orderID },
        select: ['id'],
      });
      if (alreadyRecorded) {
        return ctx.send({ success: true, message: 'Already recorded.', alreadyProcessed: true });
      }

      const accessToken = await getPayPalAccessToken();
      const response = await fetch(
        `${getPayPalBaseUrl()}/v2/checkout/orders/${encodeURIComponent(orderID)}/capture`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
        }
      );

      const data = (await response.json()) as PayPalOrderResponse;
      if (!response.ok) {
        return ctx.badRequest(data.message || 'Failed to capture PayPal order.');
      }

      if (data.status !== 'COMPLETED') {
        return ctx.badRequest('Order not completed.');
      }

      const unit = data.purchase_units?.[0];
      const capturedValue = unit?.payments?.captures?.[0]?.amount?.value;
      const capturedAmount = capturedValue ? Number.parseFloat(capturedValue) : Number.NaN;

      if (!Number.isFinite(capturedAmount) || capturedAmount <= 0) {
        return ctx.badRequest('Failed to verify captured amount.');
      }

      // Authoritative classification comes from PayPal's stored `custom_id`
      // (set server-side in createOrder), never from the client body.
      let customId = unit?.custom_id ?? null;
      if (!customId) {
        const orderRes = await fetch(
          `${getPayPalBaseUrl()}/v2/checkout/orders/${encodeURIComponent(orderID)}`,
          { headers: { Authorization: `Bearer ${accessToken}` } }
        );
        if (orderRes.ok) {
          const orderData = (await orderRes.json()) as PayPalOrderResponse;
          customId = orderData.purchase_units?.[0]?.custom_id ?? null;
        }
      }

      const isCheddarOrder =
        !!customId &&
        (customId === 'cheddar' || customId.startsWith('cheddar:')) &&
        capturedAmount >= Number.parseFloat(CHEDDAR_PRICE_USD);

      // The buyer is encoded in custom_id at createOrder (`cheddar:<docId>`), so the
      // cheddar credit goes to the paying buyer even if a different caller captures.
      const buyerDocumentId =
        customId && customId.startsWith('cheddar:') ? customId.slice('cheddar:'.length) : null;

      let creditUserId: number | null = null;
      let donationUserDocId: string | null = null;

      if (isCheddarOrder && buyerDocumentId) {
        const buyer = (await strapi.db
          .query('plugin::users-permissions.user')
          .findOne({ where: { documentId: buyerDocumentId }, select: ['id', 'documentId'] })) as
          | { id: number; documentId: string }
          | null;
        if (buyer) {
          creditUserId = buyer.id;
          donationUserDocId = buyer.documentId;
        }
      }
      if (isCheddarOrder && creditUserId === null && user?.id) {
        // Legacy fallback for orders created before buyer-binding existed.
        creditUserId = user.id;
        donationUserDocId = user.documentId ?? null;
      }
      if (!donationUserDocId && user?.documentId && !Boolean(isAnonymous)) {
        donationUserDocId = user.documentId;
      }

      const anon = Boolean(isAnonymous);
      const safeNickname = anon
        ? 'Anonymous'
        : (typeof nickname === 'string' && nickname.trim().slice(0, 80)) ||
          user?.nickname ||
          user?.username ||
          'Supporter';

      try {
        await strapi.db.transaction(async ({ trx }) => {
          await strapi.documents('api::donation.donation').create({
            data: {
              amount: capturedAmount,
              isAnonymous: anon,
              nickname: safeNickname,
              month: currentMonthKey(),
              paypal_order_id: orderID,
              ...(donationUserDocId ? { user: donationUserDocId } : {}),
            },
            status: 'published',
          });

          if (isCheddarOrder && creditUserId !== null) {
            // Purchased cheddar is "Support Cheddar": unlimited, private balance,
            // spent on photos to push an artist to win the monthly prize.
            await trx('up_users')
              .where('id', creditUserId)
              .update({
                support_cheddar_balance: trx.raw('COALESCE(??, 0) + 1', ['support_cheddar_balance']),
              });
          }
        });
      } catch (writeErr) {
        // A concurrent replay may have inserted the same orderID first (unique
        // constraint). If so, treat this call as an idempotent no-op success.
        const nowRecorded = await strapi.db.query('api::donation.donation').findOne({
          where: { paypal_order_id: orderID },
          select: ['id'],
        });
        if (nowRecorded) {
          return ctx.send({ success: true, message: 'Already recorded.', alreadyProcessed: true });
        }
        throw writeErr;
      }

      return ctx.send({
        success: true,
        message:
          isCheddarOrder && creditUserId !== null ? 'Cheddar purchased!' : 'Donation recorded!',
      });
    } catch (err) {
      strapi.log.error('PayPal captureOrder error:', err);
      return ctx.internalServerError('Failed to capture order.');
    }
  },
};
