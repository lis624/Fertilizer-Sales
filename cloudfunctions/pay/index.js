/**
 * 云函数 pay：农户端发起微信支付（云开发 cloudPay）
 * 使用前：
 * 1. 在下方 SUB_MCH_ID 填入你的微信支付商户号
 * 2. 在云开发控制台绑定该商户号并配置 APIv3 密钥
 * 入参：event.orderId；返回 { ok: true, payment } 或 { ok: false, message }
 */
const cloud = require('wx-server-sdk');

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
});

const db = cloud.database();

const ENV_ID = 'fertilizer-sales-d9ekbs6b40470e2';
// 改成你的微信支付商户号（未填写时支付接口会返回提示）
const SUB_MCH_ID = '请填写你的微信支付商户号';

exports.main = async (event) => {
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID;
  const orderId = event && event.orderId;

  if (!SUB_MCH_ID || SUB_MCH_ID.indexOf('请填写') > -1) {
    return { ok: false, message: '尚未配置微信支付商户号，请联系经销商' };
  }
  if (!orderId) return { ok: false, message: '缺少订单信息' };

  let order = null;
  try {
    const res = await db.collection('orders').doc(orderId).get();
    order = res.data;
  } catch (e) {
    order = null;
  }
  if (!order) return { ok: false, message: '订单不存在' };
  if (!order.customerOpenid) return { ok: false, message: '该订单不支持线上支付' };
  if (order.customerOpenid !== openid) return { ok: false, message: '无权支付该订单' };
  if (order.status === 'returned') return { ok: false, message: '该订单已退货，无法支付' };
  if (order.payStatus === 'paid') return { ok: false, message: '该订单已收款，无需重复支付' };

  // 金额从数据库订单读取，单位换算为分
  const totalFee = Math.round(Number(order.totalAmount) * 100);
  if (!(totalFee > 0)) return { ok: false, message: '订单金额异常' };

  try {
    const res = await cloud.cloudPay.unifiedOrder({
      body: '化肥订单 ' + order.orderNo,
      outTradeNo: order.orderNo,
      spbillCreateIp: '127.0.0.1',
      subMchId: SUB_MCH_ID,
      totalFee,
      envId: ENV_ID,
      functionName: 'payCallback'
    });
    if (res.returnCode !== 'SUCCESS' || res.resultCode !== 'SUCCESS') {
      return { ok: false, message: res.errCodeDes || res.returnMsg || '统一下单失败' };
    }
    return { ok: true, payment: res.payment };
  } catch (e) {
    console.error('统一下单失败', e);
    return { ok: false, message: '统一下单失败：' + (e.errMsg || e.message || '请检查支付配置') };
  }
};
