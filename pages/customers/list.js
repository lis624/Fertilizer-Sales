const store = require('../../utils/store.js');
const auth = require('../../utils/auth.js');

Page({
  data: {
    keyword: '',
    list: [],
    selectMode: false,
    isAdmin: false
  },

  onLoad(options) {
    const selectMode = options.select === '1';
    this.setData({ selectMode });
    wx.setNavigationBarTitle({ title: selectMode ? '选择客户' : '客户管理' });
  },

  async onShow() {
    if (!(await auth.requireStaff())) return;
    this.setData({ isAdmin: await auth.isAdmin() });
    this.loadData();
  },

  async loadData() {
    try {
      this.allCustomers = await store.getCustomers();
      this.applyFilter();
    } catch (e) {
      console.error('加载客户失败', e);
      wx.showToast({ title: '加载失败，请检查云环境', icon: 'none' });
    }
  },

  applyFilter() {
    const keyword = this.data.keyword.trim();
    let list = this.allCustomers || [];
    if (keyword) {
      list = list.filter((c) => {
        const text = (c.name || '') + ' ' + (c.phone || '');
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
    wx.navigateTo({ url: '/pages/customers/edit' });
  },

  goEdit(e) {
    wx.navigateTo({ url: '/pages/customers/edit?id=' + e.currentTarget.dataset.id });
  },

  onTapCustomer(e) {
    const id = e.currentTarget.dataset.id;
    const customer = (this.allCustomers || []).find((c) => c._id === id);
    if (!customer) return;

    if (this.data.selectMode) {
      this.getOpenerEventChannel().emit('selectCustomer', customer);
      wx.navigateBack();
      return;
    }
    wx.navigateTo({ url: '/pages/customers/edit?id=' + id });
  },

  onDelete(e) {
    if (!this.data.isAdmin) {
      wx.showToast({ title: '仅管理员可删除客户', icon: 'none' });
      return;
    }
    const id = e.currentTarget.dataset.id;
    const that = this;
    wx.showModal({
      title: '确认删除',
      content: '确定删除这个客户吗？',
      confirmColor: '#e64340',
      success: async function (res) {
        if (res.confirm) {
          try {
            await store.deleteCustomer(id);
            wx.showToast({ title: '已删除', icon: 'none' });
            that.loadData();
          } catch (err) {
            console.error('删除客户失败', err);
            wx.showToast({ title: '删除失败，请重试', icon: 'none' });
          }
        }
      }
    });
  }
});
