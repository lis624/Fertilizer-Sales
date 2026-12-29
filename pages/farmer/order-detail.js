const store = require('../../utils/store.js');
const util = require('../../utils/util.js');

Page({
  data: {
    order: null,
    timeText: '',
    payText: ''
  },

  onLoad(options) {
    this.orderId = options.id || '';
  },

  onShow() {
    this.loadData();
  },

  async loadData() {
    try {
      const app = getApp();
      const info = await app.ensureLogin();
      const order = await store.getOrder(this.orderId);
      // 只允许查看本人的订单
      if (!order || (order.customerOpenid && order.customerOpenid !== info.openid)) {
        wx.showToast({ title: '订单不存在', icon: 'none' });
        return;
      }
      let payText = order.payStatus === 'paid' ? '已收款' : '待付款（由经销商线下收款）';
      if (order.status === 'returned') {
        payText = '已退货';
      }
      this.setData({
        order,
        timeText: util.formatTime(order.createTime),
        payText
      });
    } catch (e) {
      console.error('加载订单详情失败', e);
      wx.showToast({ title: '加载失败，请重试', icon: 'none' });
    }
  }
});
