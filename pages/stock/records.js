const store = require('../../utils/store.js');
const util = require('../../utils/util.js');

Page({
  data: {
    filter: 'all',
    list: []
  },

  onShow() {
    this.loadData();
  },

  onFilter(e) {
    this.setData({ filter: e.currentTarget.dataset.filter }, () => this.applyFilter());
  },

  async loadData() {
    try {
      this.allRecords = await store.getStockRecords();
      this.applyFilter();
    } catch (e) {
      console.error('加载库存流水失败', e);
      wx.showToast({ title: '加载失败，请检查云环境', icon: 'none' });
    }
  },

  applyFilter() {
    const filter = this.data.filter;
    let records = this.allRecords || [];
    if (filter !== 'all') {
      records = records.filter((r) => r.type === filter);
    }
    const list = records.map((r) => Object.assign({}, r, { timeText: util.formatTime(r.createTime) }));
    this.setData({ list });
  }
});
