const store = require('../../utils/store.js');
const util = require('../../utils/util.js');
const auth = require('../../utils/auth.js');

Page({
  data: {
    period: 'today',
    summary: {
      amount: '0.00',
      orderCount: 0,
      profit: '0.00',
      quantity: 0
    },
    topProducts: []
  },

  async onShow() {
    if (!(await auth.requireStaff())) return;
    this.loadData();
  },

  onPeriod(e) {
    this.setData({ period: e.currentTarget.dataset.period }, () => this.loadData());
  },

  getStart(period) {
    const todayStart = util.getTodayStart();
    if (period === 'week') return todayStart - 6 * 24 * 60 * 60 * 1000;
    if (period === 'month') {
      const d = new Date();
      return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
    }
    return todayStart;
  },

  async loadData() {
    try {
      const start = this.getStart(this.data.period);
      const orders = (await store.getOrders()).filter(
        (o) => o.createTime >= start && o.status !== 'returned'
      );

      let amount = 0;
      let cost = 0;
      let quantity = 0;
      const map = {};

      orders.forEach((o) => {
        amount += Number(o.totalAmount || 0);
        cost += Number(o.totalCost || 0);
        (o.items || []).forEach((it) => {
          quantity += Number(it.quantity || 0);
          if (!map[it.productId]) {
            map[it.productId] = { productId: it.productId, name: it.name, quantity: 0, amount: 0 };
          }
          map[it.productId].quantity += Number(it.quantity || 0);
          map[it.productId].amount += Number(it.subtotal || 0);
        });
      });

      const topProducts = Object.keys(map)
        .map((k) => map[k])
        .sort((a, b) => b.quantity - a.quantity)
        .slice(0, 5)
        .map((p) => Object.assign({}, p, { amount: (Math.round(p.amount * 100) / 100).toFixed(2) }));

      this.setData({
        summary: {
          amount: (Math.round(amount * 100) / 100).toFixed(2),
          orderCount: orders.length,
          profit: (Math.round((amount - cost) * 100) / 100).toFixed(2),
          quantity
        },
        topProducts
      });
    } catch (e) {
      console.error('加载报表失败', e);
      wx.showToast({ title: '加载失败，请检查云环境', icon: 'none' });
    }
  }
});
