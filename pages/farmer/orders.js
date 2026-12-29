const store = require('../../utils/store.js');
const util = require('../../utils/util.js');

Page({
  data: {
    list: [],
    loaded: false
  },

  onShow() {
    this.loadData();
  },

  async loadData() {
    try {
      const app = getApp();
      const info = await app.ensureLogin();
      if (!info.openid) {
        this.setData({ list: [], loaded: true });
        wx.showToast({ title: '身份获取失败，请稍后重试', icon: 'none' });
        return;
      }
      const orders = await store.getMyOrders(info.openid);
      const list = orders.map((o) => {
        const items = o.items || [];
        const first = items[0];
        const firstText = first ? first.name + ' ×' + first.quantity : '';
        const summary = items.length > 1 ? firstText + ' 等 ' + items.length + ' 种商品' : firstText;
        return Object.assign({}, o, {
          itemsSummary: summary,
          timeText: util.formatTime(o.createTime)
        });
      });
      this.setData({ list, loaded: true });
    } catch (e) {
      console.error('加载我的订单失败', e);
      this.setData({ loaded: true });
      wx.showToast({ title: '加载订单失败，请重试', icon: 'none' });
    }
  },

  goDetail(e) {
    wx.navigateTo({ url: '/pages/farmer/order-detail?id=' + e.currentTarget.dataset.id });
  },

  goHome() {
    wx.reLaunch({ url: '/pages/farmer/home' });
  }
});
