const store = require('../../utils/store.js');
const util = require('../../utils/util.js');

Page({
  data: {
    order: null,
    timeText: '',
    payText: '',
    statusText: '',
    statusCls: 'pending',
    canCancel: false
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
      const progress = order.progress || 'pending';
      const isNormal = order.status === 'normal';
      let statusText = '待确认';
      let statusCls = 'pending';
      if (order.status === 'returned') {
        statusText = '已退货';
        statusCls = 'returned';
      } else if (order.status === 'cancelled') {
        statusText = '已取消';
        statusCls = 'cancelled';
      } else if (progress === 'delivering') {
        statusText = '配送中';
        statusCls = 'delivering';
      } else if (progress === 'done') {
        statusText = '已完成';
        statusCls = 'done';
      }
      const payText = order.payStatus === 'paid' ? '已收款' : '未收款';
      const canCancel = isNormal && progress === 'pending' && order.payStatus !== 'paid';
      this.setData({
        order,
        timeText: util.formatTime(order.createTime),
        payText,
        statusText,
        statusCls,
        canCancel
      });
    } catch (e) {
      console.error('加载订单详情失败', e);
      wx.showToast({ title: '加载失败，请重试', icon: 'none' });
    }
  },

  // 取消订单：仅待确认且未收款可取消，库存自动退回
  onCancelOrder() {
    const that = this;
    wx.showModal({
      title: '取消订单',
      content: '取消后商品库存会自动退回，确定取消该订单吗？',
      confirmColor: '#e64340',
      success: async function (res) {
        if (!res.confirm) return;
        wx.showLoading({ title: '处理中' });
        try {
          const r = await store.farmerCancelOrder(that.orderId);
          wx.hideLoading();
          if (!r.ok) {
            wx.showToast({ title: r.message || '取消失败', icon: 'none' });
            return;
          }
          wx.showToast({ title: '订单已取消', icon: 'success' });
          that.loadData();
        } catch (e) {
          wx.hideLoading();
          console.error('取消订单失败', e);
          wx.showToast({ title: '取消订单失败，请重试', icon: 'none' });
        }
      }
    });
  }
});
