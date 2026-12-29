const store = require('../../utils/store.js');
const auth = require('../../utils/auth.js');

Page({
  data: {
    productId: '',
    product: null,
    quantity: '',
    remark: ''
  },

  async onLoad(options) {
    if (!(await auth.requireStaff())) return;
    const productId = options.productId || '';
    try {
      const product = await store.getProduct(productId);
      this.setData({ productId, product });
    } catch (e) {
      console.error('读取商品失败', e);
      wx.showToast({ title: '读取商品失败', icon: 'none' });
    }
  },

  onQuantityInput(e) {
    this.setData({ quantity: e.detail.value });
  },

  onRemarkInput(e) {
    this.setData({ remark: e.detail.value });
  },

  async onSubmit() {
    if (this.submitting) return;

    const quantity = Number(this.data.quantity);
    if (!(quantity > 0)) {
      wx.showToast({ title: '请输入正确的入库数量', icon: 'none' });
      return;
    }

    this.submitting = true;
    wx.showLoading({ title: '入库中' });
    try {
      const res = await store.addStockIn(this.data.productId, quantity, this.data.remark.trim());
      wx.hideLoading();
      if (!res.ok) {
        wx.showToast({ title: res.message, icon: 'none' });
        return;
      }
      wx.showToast({ title: '入库成功', icon: 'success' });
      setTimeout(() => wx.navigateBack(), 600);
    } catch (e) {
      wx.hideLoading();
      console.error('入库失败', e);
      wx.showToast({ title: '入库失败，请重试', icon: 'none' });
    } finally {
      this.submitting = false;
    }
  }
});
