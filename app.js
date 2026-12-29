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
  },
  globalData: {
    envId: ENV_ID
  }
});
