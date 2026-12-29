const store = require('../../utils/store.js');
const util = require('../../utils/util.js');
const payConfig = require('../../utils/payConfig.js');

Page({
  data: {
    order: null,
    timeText: '',
    payText: '',
    statusText: '',
    statusCls: 'pending',
    canPay: false,
    canCancel: false,
    payMode: payConfig.PAY_MODE,
    payQrImage: payConfig.PAY_QR_IMAGE,
    showPayQr: false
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
      const payText = order.payStatus === 'paid' ? '已收款' : '待付款';
      const canPay = isNormal && order.payStatus !== 'paid' && !!order.customerOpenid;
      const canCancel = isNormal && progress === 'pending' && order.payStatus !== 'paid';
      this.setData({
        order,
        timeText: util.formatTime(order.createTime),
        payText,
        statusText,
        statusCls,
        canPay,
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
  },

  // 个人收款码模式：打开收款码弹窗
  onShowPayQr() {
    this.setData({ showPayQr: true });
  },

  onClosePayQr() {
    this.setData({ showPayQr: false });
  },

  // 阻止点击弹窗内容时关闭弹窗
  noop() {},

  // 复制订单号，方便农户付款时粘贴到备注
  onCopyOrderNo() {
    if (!this.data.order) return;
    wx.setClipboardData({
      data: this.data.order.orderNo,
      success: function () {
        wx.showToast({ title: '订单号已复制', icon: 'success' });
      }
    });
  },

  // 保存收款码图片到相册
  onSaveQr() {
    wx.getImageInfo({
      src: payConfig.PAY_QR_IMAGE,
      success: function (res) {
        wx.saveImageToPhotosAlbum({
          filePath: res.path,
          success: function () {
            wx.showToast({ title: '已保存到相册', icon: 'success' });
          },
          fail: function (err) {
            console.log('保存收款码失败', err);
            wx.showToast({ title: '保存失败，请长按图片保存', icon: 'none' });
          }
        });
      },
      fail: function (err) {
        console.error('读取收款码图片失败', err);
        wx.showToast({ title: '收款码未配置，请联系经销商', icon: 'none' });
      }
    });
  },

  // 微信支付模式：云函数统一下单后拉起收银台，最终结果以支付回调为准
  async onPay() {
    if (this.paying) return;
    this.paying = true;
    wx.showLoading({ title: '发起支付中' });
    try {
      const res = await store.createPayment(this.orderId);
      wx.hideLoading();
      if (!res.ok) {
        wx.showToast({ title: res.message || '发起支付失败', icon: 'none' });
        return;
      }
      const payment = res.payment || {};
      wx.requestPayment({
        timeStamp: payment.timeStamp,
        nonceStr: payment.nonceStr,
        package: payment.package,
        signType: payment.signType || 'MD5',
        paySign: payment.paySign,
        success: () => {
          wx.showToast({ title: '支付成功', icon: 'success' });
          setTimeout(() => this.loadData(), 1200);
        },
        fail: (err) => {
          console.log('支付未完成', err);
          if (!err || !err.errMsg || err.errMsg.indexOf('cancel') === -1) {
            wx.showToast({ title: '支付未完成', icon: 'none' });
          }
        }
      });
    } catch (e) {
      wx.hideLoading();
      console.error('发起支付失败', e);
      wx.showToast({ title: '发起支付失败，请重试', icon: 'none' });
    } finally {
      this.paying = false;
    }
  }
});
