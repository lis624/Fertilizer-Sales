const store = require('../../utils/store.js');
const util = require('../../utils/util.js');
const auth = require('../../utils/auth.js');

Page({
  data: {
    order: null,
    timeText: '',
    profit: '0.00',
    statusText: '',
    statusCls: 'pending',
    deliveryTimeText: '',
    finishTimeText: '',
    closeTimeText: '',
    canPay: false,
    canStart: false,
    canFinish: false,
    canCancel: false,
    canReturn: false,
    isAdmin: false
  },

  onLoad(options) {
    this.orderId = options.id || '';
  },

  async onShow() {
    if (!(await auth.requireStaff())) return;
    this.setData({ isAdmin: await auth.isAdmin() });
    this.loadData();
  },

  async loadData() {
    try {
      const order = await store.getOrder(this.orderId);
      if (!order) {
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

      const closeTime = order.returnTime || order.cancelTime || 0;
      const profit = (Number(order.totalAmount) - Number(order.totalCost || 0)).toFixed(2);
      this.setData({
        order,
        timeText: util.formatTime(order.createTime),
        profit,
        statusText,
        statusCls,
        deliveryTimeText: order.deliveryTime ? util.formatTime(order.deliveryTime) : '',
        finishTimeText: order.finishTime ? util.formatTime(order.finishTime) : '',
        closeTimeText: closeTime ? util.formatTime(closeTime) : '',
        canPay: isNormal && order.payStatus === 'unpaid',
        canStart: isNormal && progress === 'pending',
        canFinish: isNormal && progress === 'delivering',
        canCancel: isNormal && progress === 'pending',
        canReturn: isNormal && (progress === 'delivering' || progress === 'done')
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

  // 开始配送：待确认 -> 配送中
  onStartDelivery() {
    const that = this;
    wx.showModal({
      title: '开始配送',
      content: '确认该订单已安排配送吗？',
      success: async function (res) {
        if (!res.confirm) return;
        wx.showLoading({ title: '处理中' });
        try {
          const r = await store.startDelivery(that.orderId);
          wx.hideLoading();
          if (!r.ok) {
            wx.showToast({ title: r.message, icon: 'none' });
            return;
          }
          wx.showToast({ title: '已开始配送', icon: 'success' });
          that.loadData();
        } catch (e) {
          wx.hideLoading();
          console.error('开始配送失败', e);
          wx.showToast({ title: '操作失败，请重试', icon: 'none' });
        }
      }
    });
  },

  // 完成订单：配送中 -> 已完成
  onFinishOrder() {
    const that = this;
    wx.showModal({
      title: '完成订单',
      content: '确认订单已送达并完成吗？',
      success: async function (res) {
        if (!res.confirm) return;
        wx.showLoading({ title: '处理中' });
        try {
          const r = await store.finishOrder(that.orderId);
          wx.hideLoading();
          if (!r.ok) {
            wx.showToast({ title: r.message, icon: 'none' });
            return;
          }
          wx.showToast({ title: '订单已完成', icon: 'success' });
          that.loadData();
        } catch (e) {
          wx.hideLoading();
          console.error('完成订单失败', e);
          wx.showToast({ title: '操作失败，请重试', icon: 'none' });
        }
      }
    });
  },

  // 取消订单：仅待确认可用，库存自动退回
  onCancel() {
    const that = this;
    wx.showModal({
      title: '取消订单',
      content: '取消后商品数量会自动加回库存。确定取消该订单吗？',
      confirmColor: '#e64340',
      success: async function (res) {
        if (!res.confirm) return;
        wx.showLoading({ title: '处理中' });
        try {
          const r = await store.cancelOrder(that.orderId);
          wx.hideLoading();
          if (!r.ok) {
            wx.showToast({ title: r.message, icon: 'none' });
            return;
          }
          wx.showToast({ title: '订单已取消', icon: 'success' });
          that.loadData();
        } catch (e) {
          wx.hideLoading();
          console.error('取消订单失败', e);
          wx.showToast({ title: '操作失败，请重试', icon: 'none' });
        }
      }
    });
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
