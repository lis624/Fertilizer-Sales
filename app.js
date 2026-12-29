const ENV_ID = 'fertilizer-sales-d9ekbs6b40470e2';

App({
  onLaunch() {
    if (!wx.cloud) {
      console.error('当前基础库版本过低，无法使用云能力');
      return;
    }
    wx.cloud.init({
      env: ENV_ID,
      traceUser: true
    });
    console.log('化肥销售系统启动，云环境：' + ENV_ID);

    // 启动时开始登录识别，页面通过 ensureLogin 等待结果
    this.globalData.loginReady = this.doLogin();
  },

  globalData: {
    envId: ENV_ID,
    openid: '',
    role: '',
    staffName: '',
    loginReady: null
  },

  // 调用 login 云函数识别当前微信用户身份
  async doLogin() {
    try {
      const res = await wx.cloud.callFunction({ name: 'login' });
      const data = (res && res.result) || {};
      if (data.error) {
        console.error('login 云函数返回错误：' + data.error);
        wx.showModal({
          title: '登录校验失败',
          content: '请确认云开发控制台已创建 staff 集合并已部署 login 云函数。' + data.error,
          showCancel: false
        });
      }
      this.globalData.openid = data.openid || '';
      this.globalData.role = data.role || 'customer';
      this.globalData.staffName = data.name || '';
      console.log('登录完成：role=' + this.globalData.role + '，openid=' + this.globalData.openid);
      return data;
    } catch (e) {
      console.error('调用 login 云函数失败，请检查 login 云函数是否已上传部署', e);
      this.globalData.openid = '';
      this.globalData.role = '';
      this.globalData.staffName = '';
      wx.showToast({ title: '登录失败，请检查 login 云函数', icon: 'none' });
      return null;
    }
  },

  // 页面统一调用：保证登录已完成，返回 { openid, role, name }
  async ensureLogin() {
    if (!this.globalData.loginReady) {
      this.globalData.loginReady = this.doLogin();
    }
    const data = await this.globalData.loginReady;
    // 登录失败时允许下次重试
    if (!data) {
      this.globalData.loginReady = null;
    }
    return {
      openid: this.globalData.openid,
      role: this.globalData.role,
      name: this.globalData.staffName
    };
  }
});
