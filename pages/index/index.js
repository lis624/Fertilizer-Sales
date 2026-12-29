const store = require('../../utils/store.js');
const util = require('../../utils/util.js');

Page({
  data: {
    todayAmount: '0.00',
    todayOrders: 0,
    productCount: 0,
    warningCount: 0,
    warningList: []
  },

  onShow() {
    this.loadData();
  },

  loadData() {
    const todayStart = util.getTodayStart();
    const todayOrders = store.getOrders().filter((o) => o.createTime >= todayStart);
    const todayAmount = todayOrders.reduce((sum, o) => sum + Number(o.totalAmount || 0), 0);

    const products = store.getProducts();
    const warningList = products.filter((p) => Number(p.stock) <= Number(p.warningStock || 0));

    this.setData({
      todayAmount: todayAmount.toFixed(2),
      todayOrders: todayOrders.length,
      productCount: products.length,
      warningCount: warningList.length,
      warningList
    });
  },

  goCreateOrder() {
    wx.switchTab({ url: '/pages/order/create' });
  },

  goOrders() {
    wx.switchTab({ url: '/pages/order/list' });
  },

  goAddProduct() {
    wx.navigateTo({ url: '/pages/products/edit' });
  },

  goStockIn(e) {
    wx.navigateTo({ url: '/pages/stock/in?productId=' + e.currentTarget.dataset.id });
  }
});
