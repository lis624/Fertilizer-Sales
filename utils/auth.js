/**
 * 角色权限守卫
 * 管理员/店员（admin/staff）使用管理端页面，普通用户（customer）使用农户端页面
 */

// 管理端页面调用：非管理员/店员会跳转到农户端首页并返回 false
async function requireStaff() {
  const app = getApp();
  await app.ensureLogin();
  const role = app.globalData.role;
  if (role === 'admin' || role === 'staff') {
    return true;
  }
  wx.reLaunch({ url: '/pages/farmer/home' });
  return false;
}

// 判断当前登录用户是否管理员/店员
async function isStaff() {
  const app = getApp();
  await app.ensureLogin();
  const role = app.globalData.role;
  return role === 'admin' || role === 'staff';
}

// 判断当前登录用户是否管理员（细分权限：删除、退货、取消订单仅管理员可用）
async function isAdmin() {
  const app = getApp();
  await app.ensureLogin();
  return app.globalData.role === 'admin';
}

module.exports = {
  requireStaff,
  isStaff,
  isAdmin
};
