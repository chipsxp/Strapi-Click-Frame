export default {
  routes: [
    {
      method: 'GET',
      path: '/notifications/mine',
      handler: 'api::notification.custom-notification.mine',
      config: {
        policies: [],
        middlewares: [],
      },
    },
    {
      method: 'POST',
      path: '/notifications/:documentId/read',
      handler: 'api::notification.custom-notification.markRead',
      config: {
        policies: [],
        middlewares: [],
      },
    },
  ],
};
