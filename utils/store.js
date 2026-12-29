/**
 * 数据层（云函数版）
 * 商品查询直接读云数据库（products 权限：所有用户可读、仅云函数可写）
 * 其余读写全部通过 api 云函数完成，服务端统一校验身份、价格和库存
 */

function db() {
  return wx.cloud.database();
}

// 调用聚合业务云函数，成功返回 data，失败抛出带提示信息的 Error
async function callApi(action, data) {
  let res;
  try {
    res = await wx.cloud.callFunction({
      name: 'api',
      data: { action, data: data || {} }
    });
  } catch (e) {
    console.error('调用 api 云函数失败', action, e);
    throw new Error('服务调用失败，请检查 api 云函数是否已部署');
  }
  const result = (res && res.result) || {};
  if (!result.ok) {
    throw new Error(result.message || '操作失败');
  }
  return result.data;
}

// 小程序端单次最多返回 20 条，这里循环把商品全部取完
async function fetchAllProducts() {
  const MAX = 20;
  let all = [];
  while (true) {
    const res = await db()
      .collection('products')
      .orderBy('createTime', 'desc')
      .skip(all.length)
      .limit(MAX)
      .get();
    all = all.concat(res.data);
    if (res.data.length < MAX) break;
  }
  return all;
}

/* ---------------- 商品（读直连，写走云函数） ---------------- */

async function getProducts() {
  return fetchAllProducts();
}

async function getProduct(id) {
  try {
    const res = await db().collection('products').doc(id).get();
    return res.data;
  } catch (e) {
    return null;
  }
}

// 新增或修改商品：有 _id 为修改，无 _id 为新增
async function saveProduct(product) {
  return callApi('saveProduct', { product });
}

async function deleteProduct(id) {
  await callApi('deleteProduct', { id });
}

/* ---------------- 库存流水 ---------------- */

async function getStockRecords(productId) {
  return callApi('getStockRecords', { productId: productId || '' });
}

// 入库：增加库存并写一条流水
async function addStockIn(productId, quantity, remark) {
  try {
    const product = await callApi('addStockIn', {
      productId,
      quantity,
      remark: remark || ''
    });
    return { ok: true, product };
  } catch (e) {
    return { ok: false, message: e.message || '入库失败' };
  }
}

/* ---------------- 订单 ---------------- */

async function getOrders() {
  return callApi('getOrders');
}

async function getOrder(id) {
  return callApi('getOrder', { id });
}

// 农户端：查询当前微信用户自己的订单（服务端按 OPENID 查询）
async function getMyOrders() {
  return callApi('farmerGetMyOrders');
}

/**
 * 创建销售订单并自动扣减库存
 * 价格、库存、身份全部由 api 云函数在服务端校验
 * items: [{ productId, quantity }]
 * source 为 'farmer' 时走农户下单接口，其余走管理端开单接口
 */
async function createOrder(params) {
  const p = params || {};
  const items = (p.items || []).map((it) => ({
    productId: it.productId,
    quantity: Number(it.quantity)
  }));

  try {
    let order;
    if (p.source === 'farmer') {
      order = await callApi('farmerCreateOrder', {
        customerName: p.customerName,
        customerPhone: p.customerPhone,
        address: p.address,
        remark: p.remark,
        items
      });
    } else {
      order = await callApi('createOrder', {
        customerId: p.customerId,
        customerName: p.customerName,
        customerPhone: p.customerPhone,
        remark: p.remark,
        payStatus: p.payStatus,
        items
      });
    }
    return { ok: true, order };
  } catch (e) {
    return { ok: false, message: e.message || '开单失败' };
  }
}

async function updatePayStatus(orderId, payStatus) {
  await callApi('updatePayStatus', { orderId, payStatus });
}

// 整单退货：商品数量加回库存，订单标记为已退货
async function returnOrder(orderId) {
  try {
    await callApi('returnOrder', { orderId });
    return { ok: true };
  } catch (e) {
    return { ok: false, message: e.message || '退货失败' };
  }
}

// 管理端开始配送：待确认 -> 配送中
async function startDelivery(orderId) {
  try {
    await callApi('startDelivery', { orderId });
    return { ok: true };
  } catch (e) {
    return { ok: false, message: e.message || '操作失败' };
  }
}

// 管理端完成订单：配送中 -> 已完成
async function finishOrder(orderId) {
  try {
    await callApi('finishOrder', { orderId });
    return { ok: true };
  } catch (e) {
    return { ok: false, message: e.message || '操作失败' };
  }
}

// 管理端取消订单：仅待确认可取消，库存自动退回
async function cancelOrder(orderId) {
  try {
    await callApi('cancelOrder', { orderId });
    return { ok: true };
  } catch (e) {
    return { ok: false, message: e.message || '取消失败' };
  }
}

// 农户取消自己的订单：仅待确认且未收款可取消
async function farmerCancelOrder(orderId) {
  try {
    await callApi('farmerCancelOrder', { orderId });
    return { ok: true };
  } catch (e) {
    return { ok: false, message: e.message || '取消失败' };
  }
}

// 发起微信支付：返回 { ok, payment } 或 { ok:false, message }
async function createPayment(orderId) {
  try {
    const res = await wx.cloud.callFunction({ name: 'pay', data: { orderId } });
    return (res && res.result) || { ok: false, message: '支付服务异常' };
  } catch (e) {
    console.error('调用 pay 云函数失败', e);
    return { ok: false, message: '支付服务未部署或网络异常' };
  }
}

/* ---------------- 客户 ---------------- */

async function getCustomers() {
  return callApi('getCustomers');
}

async function getCustomer(id) {
  return callApi('getCustomer', { id });
}

async function saveCustomer(customer) {
  return callApi('saveCustomer', { customer });
}

async function deleteCustomer(id) {
  await callApi('deleteCustomer', { id });
}

module.exports = {
  getProducts,
  getProduct,
  saveProduct,
  deleteProduct,
  getStockRecords,
  addStockIn,
  getOrders,
  getOrder,
  getMyOrders,
  createOrder,
  updatePayStatus,
  returnOrder,
  startDelivery,
  finishOrder,
  cancelOrder,
  farmerCancelOrder,
  createPayment,
  getCustomers,
  getCustomer,
  saveCustomer,
  deleteCustomer
};
