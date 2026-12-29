const store = require('../../utils/store.js');
const auth = require('../../utils/auth.js');

Page({
  data: {
    id: '',
    levels: ['零售客户', '批发客户'],
    levelIndex: 0,
    form: {
      name: '',
      phone: '',
      remark: ''
    }
  },

  async onLoad(options) {
    if (!(await auth.requireStaff())) return;
    if (options.id) {
      wx.setNavigationBarTitle({ title: '编辑客户' });
      try {
        const c = await store.getCustomer(options.id);
        if (c) {
          this.setData({
            id: c._id,
            levelIndex: c.level === 'wholesale' ? 1 : 0,
            form: {
              name: c.name || '',
              phone: c.phone || '',
              remark: c.remark || ''
            }
          });
        }
      } catch (e) {
        console.error('读取客户失败', e);
        wx.showToast({ title: '读取客户失败', icon: 'none' });
      }
      return;
    }
    wx.setNavigationBarTitle({ title: '新增客户' });
  },

  onInput(e) {
    const field = e.currentTarget.dataset.field;
    this.setData({ ['form.' + field]: e.detail.value });
  },

  onLevelChange(e) {
    this.setData({ levelIndex: Number(e.detail.value) });
  },

  async onSave() {
    if (this.saving) return;

    const f = this.data.form;
    const name = f.name.trim();
    if (!name) {
      wx.showToast({ title: '请输入客户姓名', icon: 'none' });
      return;
    }

    const payload = {
      name,
      phone: f.phone.trim(),
      level: this.data.levelIndex === 1 ? 'wholesale' : 'retail',
      remark: f.remark.trim()
    };
    if (this.data.id) payload._id = this.data.id;

    this.saving = true;
    wx.showLoading({ title: '保存中' });
    try {
      await store.saveCustomer(payload);
      wx.hideLoading();
      wx.showToast({ title: '保存成功', icon: 'success' });
      setTimeout(() => wx.navigateBack(), 600);
    } catch (e) {
      wx.hideLoading();
      console.error('保存客户失败', e);
      wx.showToast({ title: '保存失败，请重试', icon: 'none' });
    } finally {
      this.saving = false;
    }
  }
});
