const store = require('../../utils/store.js');
const auth = require('../../utils/auth.js');

Page({
  data: {
    keyword: '',
    list: [],
    filteredList: [],
    customerId: '',
    customerName: '',
    customerPhone: '',
    customerLevel: 'retail',
    remark: '',
    payStatus: 'paid',
    selectedCount: 0,
    totalAmount: '0.00'
  },

  async onShow() {
    if (!(await auth.requireStaff())) return;
    this.loadProducts();
  },

  // 重新读取商品，保留已经选好的数量；按客户等级决定用零售价还是批发价
  async loadProducts() {
    try {
      const products = await store.getProducts();
      const oldQty = {};
      this.data.list.forEach((p) => {
        if (p.qty > 0) oldQty[p._id] = p.qty;
      });
      const isWholesale = this.data.customerLevel === 'wholesale';
      const list = products.map((p) => {
        const useWholesale = isWholesale && Number(p.wholesalePrice) > 0;
        return Object.assign({}, p, {
          qty: oldQty[p._id] || 0,
          price: useWholesale ? p.wholesalePrice : p.salePrice,
          priceLabel: useWholesale ? '批发价' : '零售价'
        });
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
        totalAmount += p.qty * Number(p.price || 0);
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

  goSelectCustomer() {
    const that = this;
    wx.navigateTo({
      url: '/pages/customers/list?select=1',
      events: {
        selectCustomer(customer) {
          that.setData(
            {
              customerId: customer._id,
              customerName: customer.name || '',
              customerPhone: customer.phone || '',
              customerLevel: customer.level || 'retail'
            },
            () => that.loadProducts()
          );
        }
      }
    });
  },

  clearCustomer() {
    this.setData(
      {
        customerId: '',
        customerName: '',
        customerPhone: '',
        customerLevel: 'retail'
      },
      () => this.loadProducts()
    );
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

  async onSubmit() {
    if (this.submitting) return;

    // 只传商品和数量，价格由云函数按数据库中的商品信息计算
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
        customerId: this.data.customerId,
        customerName: this.data.customerName,
        customerPhone: this.data.customerPhone,
        remark: this.data.remark,
        payStatus: this.data.payStatus,
        items
      });
      wx.hideLoading();
      if (!res.ok) {
        wx.showToast({ title: res.message, icon: 'none' });
        return;
      }

      const orderId = res.order._id;
      this.setData(
        {
          list: this.data.list.map((p) => Object.assign({}, p, { qty: 0 })),
          customerId: '',
          customerName: '',
          customerPhone: '',
          customerLevel: 'retail',
          remark: '',
          payStatus: 'paid'
        },
        () => {
          this.applyFilter();
          this.loadProducts();
        }
      );
      wx.showToast({ title: '开单成功', icon: 'success' });
      setTimeout(() => wx.navigateTo({ url: '/pages/order/detail?id=' + orderId }), 500);
    } catch (e) {
      wx.hideLoading();
      console.error('开单失败', e);
      wx.showToast({ title: '开单失败，请重试', icon: 'none' });
    } finally {
      this.submitting = false;
    }
  }
});
