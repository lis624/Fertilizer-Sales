const store = require('../../utils/store.js');

Page({
  data: {
    keyword: '',
    list: [],
    filteredList: [],
    customerName: '',
    customerPhone: '',
    remark: '',
    payStatus: 'paid',
    selectedCount: 0,
    totalAmount: '0.00'
  },

  onShow() {
    this.loadProducts();
  },

  // 重新读取商品，保留已经选好的数量
  loadProducts() {
    const oldQty = {};
    this.data.list.forEach((p) => {
      if (p.qty > 0) oldQty[p._id] = p.qty;
    });
    const list = store.getProducts().map((p) => Object.assign({}, p, { qty: oldQty[p._id] || 0 }));
    this.setData({ list }, () => this.applyFilter());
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
      wx.showToast({ title: item.stock > 0 ? '已达到库存上限' : '该商品已无库存', icon: 'none' });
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

  onCustomerNameInput(e) {
    this.setData({ customerName: e.detail.value });
  },

  onCustomerPhoneInput(e) {
    this.setData({ customerPhone: e.detail.value });
  },

  onRemarkInput(e) {
    this.setData({ remark: e.detail.value });
  },

  togglePayStatus() {
    this.setData({ payStatus: this.data.payStatus === 'paid' ? 'unpaid' : 'paid' });
  },

  onSubmit() {
    const items = this.data.list
      .filter((p) => p.qty > 0)
      .map((p) => ({ productId: p._id, quantity: p.qty, price: Number(p.salePrice) }));
    if (items.length === 0) {
      wx.showToast({ title: '请先选择商品', icon: 'none' });
      return;
    }

    const res = store.createOrder({
      customerName: this.data.customerName,
      customerPhone: this.data.customerPhone,
      remark: this.data.remark,
      payStatus: this.data.payStatus,
      items
    });
    if (!res.ok) {
      wx.showToast({ title: res.message, icon: 'none' });
      return;
    }

    wx.showToast({ title: '开单成功', icon: 'success' });
    const orderId = res.order._id;
    this.setData(
      {
        list: this.data.list.map((p) => Object.assign({}, p, { qty: 0 })),
        customerName: '',
        customerPhone: '',
        remark: '',
        payStatus: 'paid'
      },
      () => this.applyFilter()
    );
    setTimeout(() => wx.navigateTo({ url: '/pages/order/detail?id=' + orderId }), 500);
  }
});
