/**
 * 支付方式配置
 * PAY_MODE：
 *   'qrcode' 个人收款码模式：农户扫码付款后，由经销商在管理端标记已收款（无需商户号）
 *   'wxpay'  微信支付模式：使用云函数 pay / payCallback（需企业主体 + 微信支付商户号）
 * PAY_QR_IMAGE：个人收款码图片路径，把收款码图片放到项目 images 目录下并用对应文件名
 */
module.exports = {
  PAY_MODE: 'qrcode',
  PAY_QR_IMAGE: '/images/pay-qr.png'
};
