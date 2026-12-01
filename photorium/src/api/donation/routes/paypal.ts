export default {
  routes: [
    {
      method: 'POST',
      path: '/donations/paypal/create-order',
      handler: 'api::donation.paypal.createOrder',
      config: {
        policies: [],
        middlewares: [],
      },
    },
    {
      method: 'POST',
      path: '/donations/paypal/capture-order',
      handler: 'api::donation.paypal.captureOrder',
      config: {
        policies: [],
        middlewares: [],
      },
    },
  ],
};
