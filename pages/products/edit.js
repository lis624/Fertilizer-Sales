const store = require('../../utils/store.js');

Page({
  data: {
    id: '',
    stock: 0,
    categories: ['氮肥', '磷肥', '钾肥', '复合肥', '有机肥', '其他'],
    categoryIndex: 0,
    form: {
      name: '',
      brand: '',
      spec: '',
      salePrice: '',
      purchasePrice: '',
      stock: '',
      warningStock: '10'
    }
  },

  onLoad(options) {
    if (options.id) {
      const p = store.getProduct(options.id);
      if (p) {
        wx.setNavigationBarTitle({ title: '编辑商品' });
        let categoryIndex = this.data.categories.indexOf(p.category);
        if (categoryIndex < 0) categoryIndex = 0;
        this.setData({
          id: p._id,
          stock: p.stock,
          categoryIndex,
          form: {
            name: p.name,
            brand: p.brand || '',
            spec: p.spec || '',
            salePrice: String(p.salePrice),
            purchasePrice: String(p.purchasePrice || 0),
            stock: String(p.stock),
            warningStock: String(p.warningStock || 0)
          }
        });
        return;
      }
    }
    wx.setNavigationBarTitle({ title: '新增商品' });
  },

  onInput(e) {
    const field = e.currentTarget.dataset.field;
    this.setData({ ['form.' + field]: e.detail.value });
  },

  onCategoryChange(e) {
    this.setData({ categoryIndex: Number(e.detail.value) });
  },

  onSave() {
    const f = this.data.form;
    const name = f.name.trim();
    if (!name) {
      wx.showToast({ title: '请输入商品名称', icon: 'none' });
      return;
    }
    const salePrice = Number(f.salePrice);
    if (!(salePrice > 0)) {
      wx.showToast({ title: '零售价需大于 0', icon: 'none' });
      return;
    }
    const purchasePrice = Number(f.purchasePrice) || 0;
    const warningStock = Number(f.warningStock) || 0;
    const category = this.data.categories[this.data.categoryIndex];

    if (this.data.id) {
      store.saveProduct({
        _id: this.data.id,
        name,
        category,
        brand: f.brand.trim(),
        spec: f.spec.trim(),
        purchasePrice,
        salePrice,
        warningStock
      });
      wx.showToast({ title: '保存成功', icon: 'success' });
    } else {
      const stock = Number(f.stock) || 0;
      if (stock < 0) {
        wx.showToast({ title: '初始库存不能为负数', icon: 'none' });
        return;
      }
      store.saveProduct({
        name,
        category,
        brand: f.brand.trim(),
        spec: f.spec.trim(),
        purchasePrice,
        salePrice,
        stock,
        warningStock
      });
      wx.showToast({ title: '已新增', icon: 'success' });
    }

    setTimeout(() => wx.navigateBack(), 600);
  }
});
