/**
 * 云函数 login：根据当前微信用户的 openid 识别身份
 * 返回 role：admin（管理员）/ staff（店员）/ customer（普通用户，即农户端）
 * 管理员和店员记录维护在云数据库 staff 集合：{ openid, name, role }
 */
const cloud = require('wx-server-sdk');

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
});

const db = cloud.database();

exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID;

  try {
    // 1. 先在 staff 集合里查找当前用户
    const staffRes = await db.collection('staff').where({ openid }).get();
    if (staffRes.data && staffRes.data.length > 0) {
      const staff = staffRes.data[0];
      return {
        openid,
        role: staff.role === 'admin' ? 'admin' : 'staff',
        name: staff.name || ''
      };
    }

    // 2. staff 集合为空时，把第一个登录的用户自动设为管理员（首次初始化）
    const countRes = await db.collection('staff').count();
    if (countRes.total === 0) {
      const data = {
        openid,
        name: '管理员',
        role: 'admin',
        createTime: Date.now()
      };
      await db.collection('staff').add({ data });
      return { openid, role: 'admin', name: '管理员' };
    }

    // 3. 其他用户一律视为普通用户（农户端）
    return { openid, role: 'customer', name: '' };
  } catch (e) {
    console.error('login 云函数执行失败', e);
    return {
      openid,
      role: 'customer',
      name: '',
      error: e.message || String(e)
    };
  }
};
