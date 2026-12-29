// 农户端自定义底部导航（选购 / 我的订单）
Component({
  properties: {
    active: {
      type: String,
      value: 'home'
    }
  },

  methods: {
    goHome() {
      if (this.data.active === 'home') return;
      wx.reLaunch({ url: '/pages/farmer/home' });
    },

    goOrders() {
      if (this.data.active === 'orders') return;
      wx.reLaunch({ url: '/pages/farmer/orders' });
    }
  }
});
