const store = require('../../utils/store.js');
const util = require('../../utils/util.js');
const auth = require('../../utils/auth.js');

Page({
  data: {
    order: null,
    timeText: '',
    profit: '0.00'
  },

  onLoad(options) {
    this.orderId = options.id || '';
  },

  async onShow() {
    if (!(await auth.requireStaff())) return;
    this.loadData();
  },

  async loadData() {
    try {
      const order = await store.getOrder(this.orderId);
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
    } catch (e) {
      console.error('加载订单详情失败', e);
      wx.showToast({ title: '加载失败，请重试', icon: 'none' });
    }
  },

  async onMarkPaid() {
    try {
      await store.updatePayStatus(this.orderId, 'paid');
      wx.showToast({ title: '已标记收款', icon: 'success' });
      this.loadData();
    } catch (e) {
      console.error('更新收款状态失败', e);
      wx.showToast({ title: '操作失败，请重试', icon: 'none' });
    }
  },

  onReturn() {
    const that = this;
    wx.showModal({
      title: '确认整单退货',
      content: '退货后商品数量会自动加回库存，收款状态不变，退款请线下处理。确定退货吗？',
      confirmColor: '#e64340',
      success: async function (res) {
        if (!res.confirm) return;
        wx.showLoading({ title: '处理中' });
        try {
          const r = await store.returnOrder(that.orderId);
          wx.hideLoading();
          if (!r.ok) {
            wx.showToast({ title: r.message, icon: 'none' });
            return;
          }
          wx.showToast({ title: '已退货', icon: 'success' });
          that.loadData();
        } catch (e) {
          wx.hideLoading();
          console.error('退货失败', e);
          wx.showToast({ title: '退货失败，请重试', icon: 'none' });
        }
      }
    });
  }
});
