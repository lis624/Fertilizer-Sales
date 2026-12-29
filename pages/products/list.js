const store = require('../../utils/store.js');
const auth = require('../../utils/auth.js');

Page({
  data: {
    keyword: '',
    list: [],
    isAdmin: false
  },

  async onShow() {
    if (!(await auth.requireStaff())) return;
    this.setData({ isAdmin: await auth.isAdmin() });
    this.loadData();
  },

  async loadData() {
    try {
      this.allProducts = await store.getProducts();
      this.applyFilter();
    } catch (e) {
      console.error('加载商品失败', e);
      wx.showToast({ title: '加载失败，请检查云环境', icon: 'none' });
    }
  },

  applyFilter() {
    const keyword = this.data.keyword.trim();
    let list = this.allProducts || [];
    if (keyword) {
      list = list.filter((p) => {
        const text = (p.name || '') + ' ' + (p.brand || '') + ' ' + (p.category || '');
        return text.indexOf(keyword) > -1;
      });
    }
    this.setData({ list });
  },

  onSearch(e) {
    this.setData({ keyword: e.detail.value });
    this.applyFilter();
  },

  goAdd() {
    wx.navigateTo({ url: '/pages/products/edit' });
  },

  goEdit(e) {
    wx.navigateTo({ url: '/pages/products/edit?id=' + e.currentTarget.dataset.id });
  },

  goStockIn(e) {
    wx.navigateTo({ url: '/pages/stock/in?productId=' + e.currentTarget.dataset.id });
  },

  onDelete(e) {
    if (!this.data.isAdmin) {
      wx.showToast({ title: '仅管理员可删除商品', icon: 'none' });
      return;
    }
    const id = e.currentTarget.dataset.id;
    const that = this;
    wx.showModal({
      title: '确认删除',
      content: '删除后该商品将不再显示，确定删除吗？',
      confirmColor: '#e64340',
      success: async function (res) {
        if (res.confirm) {
          try {
            await store.deleteProduct(id);
            wx.showToast({ title: '已删除', icon: 'none' });
            that.loadData();
          } catch (err) {
            console.error('删除失败', err);
            wx.showToast({ title: '删除失败，请重试', icon: 'none' });
          }
        }
      }
    });
  }
});
