const store = require('../../utils/store.js');

Page({
  data: {
    productId: '',
    product: null,
    quantity: '',
    remark: ''
  },

  onLoad(options) {
    const productId = options.productId || '';
    const product = store.getProduct(productId);
    this.setData({ productId, product });
  },

  onQuantityInput(e) {
    this.setData({ quantity: e.detail.value });
  },

  onRemarkInput(e) {
    this.setData({ remark: e.detail.value });
  },

  onSubmit() {
    const quantity = Number(this.data.quantity);
    if (!(quantity > 0)) {
      wx.showToast({ title: '请输入正确的入库数量', icon: 'none' });
      return;
    }
    const res = store.addStockIn(this.data.productId, quantity, this.data.remark.trim());
    if (!res.ok) {
      wx.showToast({ title: res.message, icon: 'none' });
      return;
    }
    wx.showToast({ title: '入库成功', icon: 'success' });
    setTimeout(() => wx.navigateBack(), 600);
  }
});
