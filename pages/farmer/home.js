const store = require('../../utils/store.js');

Page({
  data: {
    openid: '',
    keyword: '',
    list: [],
    filteredList: [],
    customerName: '',
    customerPhone: '',
    address: '',
    remark: '',
    selectedCount: 0,
    totalAmount: '0.00'
  },

  onLoad() {
    // 自动带出上次填写的收货信息
    try {
      const profile = wx.getStorageSync('farmerProfile') || {};
      if (profile.customerName || profile.customerPhone || profile.address) {
        this.setData({
          customerName: profile.customerName || '',
          customerPhone: profile.customerPhone || '',
          address: profile.address || ''
        });
      }
    } catch (e) {
      console.error('读取收货信息失败', e);
    }
  },

  onShow() {
    this.initAndLoad();
  },

  // 先确保拿到微信身份，再加载在售商品
  async initAndLoad() {
    try {
      const app = getApp();
      const info = await app.ensureLogin();
      if (!this.data.openid && info.openid) {
        this.setData({ openid: info.openid });
      }
      await this.loadProducts();
    } catch (e) {
      console.error('初始化农户端失败', e);
      wx.showToast({ title: '加载失败，请重试', icon: 'none' });
    }
  },

  // 读取商品，保留已选数量；农户统一使用零售价 salePrice
  async loadProducts() {
    try {
      const products = await store.getProducts();
      const oldQty = {};
      this.data.list.forEach((p) => {
        if (p.qty > 0) oldQty[p._id] = p.qty;
      });
      const list = products.map((p) => {
        const stock = Number(p.stock) || 0;
        let qty = oldQty[p._id] || 0;
        if (qty > stock) qty = stock;
        return Object.assign({}, p, { stock, qty });
      });
      this.setData({ list }, () => this.applyFilter());
    } catch (e) {
      console.error('加载商品失败', e);
      wx.showToast({ title: '加载商品失败，请检查云环境', icon: 'none' });
    }
  },

  applyFilter() {
    const keyword = this.data.keyword.trim();
    let filteredList = this.data.list;
    if (keyword) {
      filteredList = filteredList.filter((p) => {
        const text = (p.name || '') + ' ' + (p.brand || '') + ' ' + (p.category || '');
        return text.indexOf(keyword) > -1;
      });
    }
    this.setData({ filteredList });
    this.calcTotal();
  },

  calcTotal() {
    let selectedCount = 0;
    let totalAmount = 0;
    this.data.list.forEach((p) => {
      if (p.qty > 0) {
        selectedCount += p.qty;
        totalAmount += p.qty * Number(p.salePrice || 0);
      }
    });
    this.setData({
      selectedCount,
      totalAmount: (Math.round(totalAmount * 100) / 100).toFixed(2)
    });
  },

  findIndex(id) {
    return this.data.list.findIndex((p) => p._id === id);
  },

  onPlus(e) {
    const list = this.data.list;
    const idx = this.findIndex(e.currentTarget.dataset.id);
    if (idx < 0) return;
    const item = list[idx];
    if (item.qty >= item.stock) {
      wx.showToast({ title: item.stock > 0 ? '已达到库存上限' : '该商品已售罄', icon: 'none' });
      return;
    }
    item.qty += 1;
    this.setData({ list }, () => this.applyFilter());
  },

  onMinus(e) {
    const list = this.data.list;
    const idx = this.findIndex(e.currentTarget.dataset.id);
    if (idx < 0) return;
    list[idx].qty = Math.max(0, list[idx].qty - 1);
    this.setData({ list }, () => this.applyFilter());
  },

  onSearch(e) {
    this.setData({ keyword: e.detail.value }, () => this.applyFilter());
  },

  onNameInput(e) {
    this.setData({ customerName: e.detail.value });
  },

  onPhoneInput(e) {
    this.setData({ customerPhone: e.detail.value });
  },

  onAddressInput(e) {
    this.setData({ address: e.detail.value });
  },

  onRemarkInput(e) {
    this.setData({ remark: e.detail.value });
  },

  onCopyOpenid() {
    if (!this.data.openid) {
      wx.showToast({ title: '身份码获取失败，请稍后重试', icon: 'none' });
      return;
    }
    wx.setClipboardData({
      data: this.data.openid,
      success: () => {
        wx.showToast({ title: '身份码已复制', icon: 'success' });
      }
    });
  },

  async onSubmit() {
    if (this.submitting) return;

    const name = this.data.customerName.trim();
    if (!name) {
      wx.showToast({ title: '请填写姓名', icon: 'none' });
      return;
    }
    const phone = this.data.customerPhone.trim();
    if (!phone) {
      wx.showToast({ title: '请填写联系电话', icon: 'none' });
      return;
    }
    if (!this.data.openid) {
      wx.showToast({ title: '身份获取失败，请稍后重试', icon: 'none' });
      return;
    }

    // 只传商品和数量，价格由云函数按数据库中的零售价计算
    const items = this.data.list
      .filter((p) => p.qty > 0)
      .map((p) => ({ productId: p._id, quantity: p.qty }));
    if (items.length === 0) {
      wx.showToast({ title: '请先选择商品', icon: 'none' });
      return;
    }

    this.submitting = true;
    wx.showLoading({ title: '提交中' });
    try {
      const res = await store.createOrder({
        customerName: name,
        customerPhone: phone,
        address: this.data.address,
        remark: this.data.remark,
        payStatus: 'unpaid',
        source: 'farmer',
        customerOpenid: this.data.openid,
        items
      });
      wx.hideLoading();
      if (!res.ok) {
        wx.showToast({ title: res.message, icon: 'none' });
        return;
      }

      const orderId = res.order._id;

      // 记住本次收货信息，下次进入自动带出
      try {
        wx.setStorageSync('farmerProfile', {
          customerName: name,
          customerPhone: phone,
          address: this.data.address.trim()
        });
      } catch (e) {
        console.error('保存收货信息失败', e);
      }

      this.setData(
        {
          list: this.data.list.map((p) => Object.assign({}, p, { qty: 0 })),
          remark: ''
        },
        () => this.applyFilter()
      );
      wx.showToast({ title: '下单成功', icon: 'success' });
      setTimeout(() => {
        wx.navigateTo({ url: '/pages/farmer/order-detail?id=' + orderId });
      }, 600);
    } catch (e) {
      wx.hideLoading();
      console.error('农户下单失败', e);
      wx.showToast({ title: '下单失败，请重试', icon: 'none' });
    } finally {
      this.submitting = false;
    }
  }
});
