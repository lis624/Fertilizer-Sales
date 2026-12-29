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

  async loadData() {
    try {
      const todayStart = util.getTodayStart();
      const products = await store.getProducts();
      const orders = await store.getOrders();

      const todayOrders = orders.filter((o) => o.createTime >= todayStart && o.status !== 'returned');
      const todayAmount = todayOrders.reduce((sum, o) => sum + Number(o.totalAmount || 0), 0);
      const warningList = products.filter((p) => Number(p.stock) <= Number(p.warningStock || 0));

      this.setData({
        todayAmount: todayAmount.toFixed(2),
        todayOrders: todayOrders.length,
        productCount: products.length,
        warningCount: warningList.length,
        warningList
      });
    } catch (e) {
      console.error('加载工作台失败', e);
      wx.showToast({ title: '加载失败，请检查云环境', icon: 'none' });
    }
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

  goCustomers() {
    wx.navigateTo({ url: '/pages/customers/list' });
  },

  goStockRecords() {
    wx.navigateTo({ url: '/pages/stock/records' });
  },

  goReport() {
    wx.navigateTo({ url: '/pages/report/report' });
  },

  goStockIn(e) {
    wx.navigateTo({ url: '/pages/stock/in?productId=' + e.currentTarget.dataset.id });
  }
});
