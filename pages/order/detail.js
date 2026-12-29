const store = require('../../utils/store.js');
const util = require('../../utils/util.js');

Page({
  data: {
    order: null,
    timeText: '',
    profit: '0.00'
  },

  onLoad(options) {
    this.orderId = options.id || '';
  },

  onShow() {
    this.loadData();
  },

  loadData() {
    const order = store.getOrder(this.orderId);
    if (!order) {
      wx.showToast({ title: '订单不存在', icon: 'none' });
      return;
    }
    const profit = (Number(order.totalAmount) - Number(order.totalCost || 0)).toFixed(2);
    this.setData({
      order,
      timeText: util.formatTime(order.createTime),
      profit
    });
  },

  onMarkPaid() {
    store.updatePayStatus(this.orderId, 'paid');
    wx.showToast({ title: '已标记收款', icon: 'success' });
    this.loadData();
  }
});
