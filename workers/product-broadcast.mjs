import { runProductBroadcasts } from '../public/product-broadcast.mjs';
import { retryFailedShopOrders } from '../public/order-retry.mjs';

export default {
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(Promise.all([runProductBroadcasts(env), retryFailedShopOrders(env)]));
  },
};
