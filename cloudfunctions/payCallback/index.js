/**
 * 云函数 payCallback：微信支付结果回调
 * 由微信支付服务器在用户支付成功后自动调用，更新订单收款状态
 * 必须返回 { errcode: 0, errmsg: 'ok' }，否则微信会重复通知
 */
const cloud = require('wx-server-sdk');

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
});

const db = cloud.database();

exports.main = async (event) => {
  try {
    // 非成功通知直接确认收到
    if (event.returnCode !== 'SUCCESS' || event.resultCode !== 'SUCCESS') {
      console.log('收到非成功支付通知', event.outTradeNo, event.resultCode);
      return { errcode: 0, errmsg: 'ok' };
    }

    const outTradeNo = event.outTradeNo;
    const totalFee = Number(event.totalFee);

    const res = await db.collection('orders').where({ orderNo: outTradeNo }).get();
    const order = res.data && res.data[0];
    if (!order) {
      console.error('支付回调未找到订单', outTradeNo);
      return { errcode: 0, errmsg: 'ok' };
    }

    // 幂等：订单已是已收款，直接确认
    if (order.payStatus === 'paid') {
      return { errcode: 0, errmsg: 'ok' };
    }

    // 核对金额（数据库金额换算为分）
    if (Math.round(Number(order.totalAmount) * 100) !== totalFee) {
      console.error('支付金额不一致', outTradeNo, totalFee, order.totalAmount);
      return { errcode: 0, errmsg: 'ok' };
    }

    await db
      .collection('orders')
      .doc(order._id)
      .update({
        data: {
          payStatus: 'paid',
          payMethod: 'wxpay',
          payTime: Date.now(),
          transactionId: event.transactionId || ''
        }
      });

    return { errcode: 0, errmsg: 'ok' };
  } catch (e) {
    console.error('payCallback 处理失败', e);
    return { errcode: -1, errmsg: '处理失败，请重试' };
  }
};
