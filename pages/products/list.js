const store = require('../../utils/store.js');

Page({
  data: {
    keyword: '',
    list: []
  },

  onShow() {
    this.loadData();
  },

  loadData() {
    const keyword = this.data.keyword.trim();
    let list = store.getProducts();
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
    this.loadData();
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
    const id = e.currentTarget.dataset.id;
    const that = this;
    wx.showModal({
      title: '确认删除',
      content: '删除后该商品将不再显示，确定删除吗？',
      confirmColor: '#e64340',
      success(res) {
        if (res.confirm) {
          store.deleteProduct(id);
          wx.showToast({ title: '已删除', icon: 'none' });
          that.loadData();
        }
      }
    });
  }
});
