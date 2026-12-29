const store = require('../../utils/store.js');
const util = require('../../utils/util.js');
const auth = require('../../utils/auth.js');

// 订单进度显示：已退货/已取消优先，其余按 progress 显示
function getStatusInfo(order) {
  if (order.status === 'returned') return { text: '已退货', cls: 'returned' };
  if (order.status === 'cancelled') return { text: '已取消', cls: 'cancelled' };
  const p = order.progress || 'pending';
  if (p === 'delivering') return { text: '配送中', cls: 'delivering' };
  if (p === 'done') return { text: '已完成', cls: 'done' };
  return { text: '待确认', cls: 'pending' };
}

Page({
  data: {
    filter: 'today',
    list: [],
    totalAmount: '0.00'
  },

  async onShow() {
    if (!(await auth.requireStaff())) return;
    this.loadData();
  },

  onFilter(e) {
    this.setData({ filter: e.currentTarget.dataset.filter }, () => this.loadData());
  },

  async loadData() {
    try {
      let orders = await store.getOrders();
      if (this.data.filter === 'today') {
        const start = util.getTodayStart();
        orders = orders.filter((o) => o.createTime >= start);
      }

      let total = 0;
      const list = orders.map((o) => {
        total += Number(o.totalAmount || 0);
        const first = o.items[0];
        const firstText = first ? first.name + ' ×' + first.quantity : '';
        const summary = o.items.length > 1 ? firstText + ' 等 ' + o.items.length + ' 种商品' : firstText;
        const status = getStatusInfo(o);
        return Object.assign({}, o, {
          itemsSummary: summary,
          timeText: util.formatTime(o.createTime),
          statusText: status.text,
          statusCls: status.cls
        });
      });

      this.setData({
        list,
        totalAmount: (Math.round(total * 100) / 100).toFixed(2)
      });
    } catch (e) {
      console.error('加载订单失败', e);
      wx.showToast({ title: '加载订单失败，请检查云环境', icon: 'none' });
    }
  },

  goDetail(e) {
    wx.navigateTo({ url: '/pages/order/detail?id=' + e.currentTarget.dataset.id });
  }
});
