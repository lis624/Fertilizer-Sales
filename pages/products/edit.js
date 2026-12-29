const store = require('../../utils/store.js');
const auth = require('../../utils/auth.js');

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
      wholesalePrice: '',
      purchasePrice: '',
      stock: '',
      warningStock: '10'
    }
  },

  async onLoad(options) {
    if (!(await auth.requireStaff())) return;
    if (options.id) {
      wx.setNavigationBarTitle({ title: '编辑商品' });
      try {
        const p = await store.getProduct(options.id);
        if (p) {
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
              wholesalePrice: p.wholesalePrice ? String(p.wholesalePrice) : '',
              purchasePrice: String(p.purchasePrice || 0),
              stock: String(p.stock),
              warningStock: String(p.warningStock || 0)
            }
          });
        }
      } catch (e) {
        console.error('读取商品失败', e);
        wx.showToast({ title: '读取商品失败', icon: 'none' });
      }
      return;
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

  async onSave() {
    if (this.saving) return;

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
    const wholesalePrice = Number(f.wholesalePrice) || 0;
    const warningStock = Number(f.warningStock) || 0;
    const category = this.data.categories[this.data.categoryIndex];

    const payload = {
      name,
      category,
      brand: f.brand.trim(),
      spec: f.spec.trim(),
      purchasePrice,
      salePrice,
      wholesalePrice,
      warningStock
    };

    if (this.data.id) {
      payload._id = this.data.id;
    } else {
      const stock = Number(f.stock) || 0;
      if (stock < 0) {
        wx.showToast({ title: '初始库存不能为负数', icon: 'none' });
        return;
      }
      payload.stock = stock;
    }

    this.saving = true;
    wx.showLoading({ title: '保存中' });
    try {
      await store.saveProduct(payload);
      wx.hideLoading();
      wx.showToast({ title: '保存成功', icon: 'success' });
      setTimeout(() => wx.navigateBack(), 600);
    } catch (e) {
      wx.hideLoading();
      console.error('保存商品失败', e);
      wx.showToast({ title: '保存失败，请重试', icon: 'none' });
    } finally {
      this.saving = false;
    }
  }
});
