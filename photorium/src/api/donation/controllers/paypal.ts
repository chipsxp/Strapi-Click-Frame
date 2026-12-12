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
              custom_id: orderType,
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

      const isCheddarOrder =
        (unit?.custom_id === 'cheddar' || body.type === 'cheddar') &&
        capturedAmount >= Number.parseFloat(CHEDDAR_PRICE_USD);

      const anon = Boolean(isAnonymous);
      const safeNickname = anon
        ? 'Anonymous'
        : (typeof nickname === 'string' && nickname.trim().slice(0, 80)) ||
          user?.nickname ||
          user?.username ||
          'Supporter';

      await strapi.db.transaction(async ({ trx }) => {
        await strapi.documents('api::donation.donation').create({
          data: {
            amount: capturedAmount,
            isAnonymous: anon,
            nickname: safeNickname,
            month: currentMonthKey(),
            ...(user?.documentId ? { user: user.documentId } : {}),
          },
          status: 'published',
        });

        if (isCheddarOrder && user?.id) {
          // Purchased cheddar is "Support Cheddar": unlimited, private balance,
          // spent on photos to push an artist to win the monthly prize.
          await trx('up_users')
            .where('id', user.id)
            .update({
              support_cheddar_balance: trx.raw('COALESCE(??, 0) + 1', ['support_cheddar_balance']),
            });
        }
      });

      return ctx.send({
        success: true,
        message: isCheddarOrder && user ? 'Cheddar purchased!' : 'Donation recorded!',
      });
    } catch (err) {
      strapi.log.error('PayPal captureOrder error:', err);
      return ctx.internalServerError('Failed to capture order.');
    }
  },
};
