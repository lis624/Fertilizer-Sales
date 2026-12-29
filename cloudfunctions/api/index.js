/**
 * 聚合业务云函数 api
 * 所有写操作与敏感读操作都在这里完成，服务端统一校验身份、价格与库存
 * 客户端只能通过 action 调用，不再直接读写 orders / stock_records / customers / staff
 */
const cloud = require('wx-server-sdk');

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
});

const db = cloud.database();
const _ = db.command;

function roundMoney(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function genOrderNo() {
  const d = new Date();
  const pad2 = function (n) {
    return n < 10 ? '0' + n : '' + n;
  };
  return (
    '' +
    d.getFullYear() +
    pad2(d.getMonth() + 1) +
    pad2(d.getDate()) +
    pad2(d.getHours()) +
    pad2(d.getMinutes()) +
    pad2(d.getSeconds()) +
    Math.floor(Math.random() * 90 + 10)
  );
}

// 云函数端单次最多返回 100 条，循环取全量
async function fetchAll(collectionName, options) {
  const opts = options || {};
  const MAX = 100;
  let all = [];
  while (true) {
    let query = db.collection(collectionName);
    if (opts.where) query = query.where(opts.where);
    if (opts.orderBy) query = query.orderBy(opts.orderBy.field, opts.orderBy.type || 'desc');
    const res = await query.skip(all.length).limit(MAX).get();
    all = all.concat(res.data);
    if (res.data.length < MAX) break;
  }
  return all;
}

async function getDoc(collectionName, id) {
  if (!id) return null;
  try {
    const res = await db.collection(collectionName).doc(id).get();
    return res.data || null;
  } catch (e) {
    return null;
  }
}

async function getStaff(openid) {
  if (!openid) return null;
  try {
    const res = await db.collection('staff').where({ openid }).get();
    return res.data && res.data[0] ? res.data[0] : null;
  } catch (e) {
    console.error('查询 staff 失败', e);
    return null;
  }
}

// 仅管理员/店员可执行的接口包装
function staffOnly(fn) {
  return async (payload, ctx) => {
    const staff = await getStaff(ctx.openid);
    if (!staff) {
      return { ok: false, code: 'NO_PERMISSION', message: '没有操作权限，仅管理员/店员可操作' };
    }
    ctx.staff = staff;
    return fn(payload, ctx);
  };
}

// 仅管理员可执行的接口包装（角色必须是 admin）
function adminOnly(fn) {
  return async (payload, ctx) => {
    const staff = await getStaff(ctx.openid);
    if (!staff) {
      return { ok: false, code: 'NO_PERMISSION', message: '没有操作权限，仅管理员/店员可操作' };
    }
    if (staff.role !== 'admin') {
      return { ok: false, code: 'NO_PERMISSION', message: '该操作仅管理员可执行' };
    }
    ctx.staff = staff;
    return fn(payload, ctx);
  };
}

function operatorName(ctx) {
  return (ctx.staff && ctx.staff.name) || '店员';
}

async function pushStockRecord(record) {
  const data = Object.assign({ createTime: Date.now() }, record);
  await db.collection('stock_records').add({ data });
}

// 去掉成本价等敏感字段，农户端只返回必要的订单信息
function sanitizeOrderForFarmer(order) {
  const copy = Object.assign({}, order);
  delete copy.totalCost;
  copy.items = (order.items || []).map((it) => {
    const item = Object.assign({}, it);
    delete item.cost;
    return item;
  });
  return copy;
}

// 合并重复商品并清理非法项
function normalizeItems(items) {
  const map = {};
  const list = [];
  (items || []).forEach((it) => {
    const id = it && it.productId;
    if (!id) return;
    const qty = Number(it.quantity);
    if (map[id]) {
      map[id].quantity += qty;
    } else {
      map[id] = { productId: id, quantity: qty };
      list.push(map[id]);
    }
  });
  return list;
}

// 服务端按数据库商品计算明细与金额，绝不使用前端传来的价格
async function buildOrderItems(items, isWholesale) {
  const orderItems = [];
  let totalAmount = 0;
  let totalCost = 0;

  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const p = await getDoc('products', it.productId);
    if (!p) return { ok: false, message: '商品不存在或已被删除，请刷新后重试' };
    const quantity = Number(it.quantity);
    if (!(quantity > 0)) return { ok: false, message: '商品数量必须大于 0' };
    if (Number(p.stock || 0) < quantity) {
      return { ok: false, message: p.name + ' 库存不足，仅剩 ' + p.stock + ' 袋' };
    }
    const wp = Number(p.wholesalePrice) || 0;
    const sp = Number(p.salePrice) || 0;
    const price = roundMoney(isWholesale && wp > 0 ? wp : sp);
    const subtotal = roundMoney(price * quantity);
    orderItems.push({
      productId: p._id,
      name: p.name,
      spec: p.spec || '',
      price,
      cost: Number(p.purchasePrice) || 0,
      quantity,
      subtotal
    });
    totalAmount += subtotal;
    totalCost += (Number(p.purchasePrice) || 0) * quantity;
  }

  return { ok: true, items: orderItems, totalAmount, totalCost };
}

// 原子条件扣减库存，任一项失败则回滚已扣部分
async function deductStock(orderItems) {
  const deducted = [];
  for (let i = 0; i < orderItems.length; i++) {
    const oi = orderItems[i];
    const res = await db
      .collection('products')
      .where({ _id: oi.productId, stock: _.gte(oi.quantity) })
      .update({ data: { stock: _.inc(-oi.quantity) } });
    const updated = res.stats && typeof res.stats.updated === 'number' ? res.stats.updated : 0;
    if (updated < 1) {
      for (let j = 0; j < deducted.length; j++) {
        await db
          .collection('products')
          .doc(deducted[j].productId)
          .update({ data: { stock: _.inc(deducted[j].quantity) } });
      }
      return { ok: false, message: oi.name + ' 库存不足，请刷新后重试' };
    }
    deducted.push(oi);
  }
  return { ok: true };
}

/* ---------------- 订单 ---------------- */

// 管理端开单（按客户等级在服务端决定零售价/批发价）
async function createOrder(payload, ctx) {
  const items = normalizeItems(payload.items);
  if (items.length === 0) return { ok: false, message: '请先选择商品' };

  let isWholesale = false;
  if (payload.customerId) {
    const customer = await getDoc('customers', payload.customerId);
    if (customer && customer.level === 'wholesale') isWholesale = true;
  }

  const built = await buildOrderItems(items, isWholesale);
  if (!built.ok) return built;

  const deducted = await deductStock(built.items);
  if (!deducted.ok) return deducted;

  const orderNo = genOrderNo();
  const data = {
    orderNo,
    customerId: payload.customerId || '',
    customerName: (payload.customerName || '').trim() || '散客',
    customerPhone: (payload.customerPhone || '').trim(),
    customerOpenid: '',
    address: '',
    source: 'staff',
    items: built.items,
    totalAmount: roundMoney(built.totalAmount),
    totalCost: roundMoney(built.totalCost),
    payStatus: payload.payStatus === 'unpaid' ? 'unpaid' : 'paid',
    status: 'normal',
    progress: 'pending',
    remark: (payload.remark || '').trim(),
    createTime: Date.now()
  };
  const res = await db.collection('orders').add({ data });
  const order = Object.assign({}, data, { _id: res._id });

  for (let i = 0; i < built.items.length; i++) {
    const oi = built.items[i];
    await pushStockRecord({
      productId: oi.productId,
      productName: oi.name,
      type: 'out',
      quantity: oi.quantity,
      operator: operatorName(ctx),
      remark: '销售开单 ' + orderNo
    });
  }

  return { ok: true, data: order };
}

// 农户端下单：强制 OPENID、零售价、未收款，客户端无法伪造身份和价格
async function farmerCreateOrder(payload, ctx) {
  if (!ctx.openid) return { ok: false, message: '无法获取微信身份，请重试' };

  const customerName = (payload.customerName || '').trim();
  const customerPhone = (payload.customerPhone || '').trim();
  if (!customerName) return { ok: false, message: '请填写姓名' };
  if (!customerPhone) return { ok: false, message: '请填写联系电话' };

  const items = normalizeItems(payload.items);
  if (items.length === 0) return { ok: false, message: '请先选择商品' };

  const built = await buildOrderItems(items, false);
  if (!built.ok) return built;

  const deducted = await deductStock(built.items);
  if (!deducted.ok) return deducted;

  // 按手机号同步到管理端客户列表：已存在则关联，不存在则自动创建
  let customerId = '';
  try {
    const cRes = await db.collection('customers').where({ phone: customerPhone }).limit(1).get();
    if (cRes.data && cRes.data[0]) {
      customerId = cRes.data[0]._id;
    } else {
      const cAdd = await db.collection('customers').add({
        data: {
          name: customerName,
          phone: customerPhone,
          level: 'retail',
          remark: '农户端下单自动创建',
          createTime: Date.now()
        }
      });
      customerId = cAdd._id;
    }
  } catch (e) {
    console.error('同步客户失败', e);
  }

  const orderNo = genOrderNo();
  const data = {
    orderNo,
    customerId,
    customerName,
    customerPhone,
    customerOpenid: ctx.openid,
    address: (payload.address || '').trim(),
    source: 'farmer',
    items: built.items,
    totalAmount: roundMoney(built.totalAmount),
    totalCost: roundMoney(built.totalCost),
    payStatus: 'unpaid',
    status: 'normal',
    progress: 'pending',
    remark: (payload.remark || '').trim(),
    createTime: Date.now()
  };
  const res = await db.collection('orders').add({ data });
  const order = Object.assign({}, data, { _id: res._id });

  for (let i = 0; i < built.items.length; i++) {
    const oi = built.items[i];
    await pushStockRecord({
      productId: oi.productId,
      productName: oi.name,
      type: 'out',
      quantity: oi.quantity,
      operator: '农户端',
      remark: '农户下单 ' + orderNo
    });
  }

  return { ok: true, data: order };
}

async function getOrders(payload, ctx) {
  const orders = await fetchAll('orders', { orderBy: { field: 'createTime', type: 'desc' } });
  return { ok: true, data: orders };
}

// 订单详情：店员可看全部，普通用户只能看自己的订单
async function getOrder(payload, ctx) {
  const order = await getDoc('orders', payload.id);
  if (!order) return { ok: true, data: null };
  const staff = await getStaff(ctx.openid);
  if (staff) return { ok: true, data: order };
  if (order.customerOpenid && order.customerOpenid === ctx.openid) {
    return { ok: true, data: sanitizeOrderForFarmer(order) };
  }
  return { ok: true, data: null };
}

async function farmerGetMyOrders(payload, ctx) {
  if (!ctx.openid) return { ok: true, data: [] };
  const orders = await fetchAll('orders', {
    where: { customerOpenid: ctx.openid },
    orderBy: { field: 'createTime', type: 'desc' }
  });
  return { ok: true, data: orders.map(sanitizeOrderForFarmer) };
}

async function updatePayStatus(payload, ctx) {
  const payStatus = payload.payStatus === 'paid' ? 'paid' : 'unpaid';
  const order = await getDoc('orders', payload.orderId);
  if (!order) return { ok: false, message: '订单不存在' };
  const data = { payStatus };
  if (payStatus === 'paid') data.payTime = Date.now();
  await db.collection('orders').doc(payload.orderId).update({ data });
  return { ok: true, data: null };
}

// 把订单里的商品数量加回库存，并写入一条入库流水
async function restoreStockForOrder(order, operator, remarkPrefix) {
  const items = order.items || [];
  for (let i = 0; i < items.length; i++) {
    const oi = items[i];
    const p = await getDoc('products', oi.productId);
    if (p) {
      await db
        .collection('products')
        .doc(p._id)
        .update({ data: { stock: _.inc(oi.quantity) } });
    }
    await pushStockRecord({
      productId: oi.productId,
      productName: oi.name,
      type: 'in',
      quantity: oi.quantity,
      operator,
      remark: remarkPrefix + ' ' + order.orderNo
    });
  }
}

async function returnOrder(payload, ctx) {
  const order = await getDoc('orders', payload.orderId);
  if (!order) return { ok: false, message: '订单不存在' };
  if (order.status === 'returned') return { ok: false, message: '该订单已退货' };
  if (order.status !== 'normal') return { ok: false, message: '该订单已取消，无法退货' };

  await restoreStockForOrder(order, operatorName(ctx), '销售退货');
  await db
    .collection('orders')
    .doc(payload.orderId)
    .update({ data: { status: 'returned', returnTime: Date.now() } });
  return { ok: true, data: null };
}

// 开始配送：待确认 -> 配送中
async function startDelivery(payload, ctx) {
  const order = await getDoc('orders', payload.orderId);
  if (!order) return { ok: false, message: '订单不存在' };
  if (order.status !== 'normal') return { ok: false, message: '该订单已结束，无法操作' };
  const progress = order.progress || 'pending';
  if (progress !== 'pending') return { ok: false, message: '订单已开始配送或已完成' };

  await db
    .collection('orders')
    .doc(payload.orderId)
    .update({ data: { progress: 'delivering', deliveryTime: Date.now() } });
  return { ok: true, data: null };
}

// 完成订单：配送中 -> 已完成
async function finishOrder(payload, ctx) {
  const order = await getDoc('orders', payload.orderId);
  if (!order) return { ok: false, message: '订单不存在' };
  if (order.status !== 'normal') return { ok: false, message: '该订单已结束，无法操作' };
  const progress = order.progress || 'pending';
  if (progress !== 'delivering') return { ok: false, message: '请先开始配送再完成订单' };

  await db
    .collection('orders')
    .doc(payload.orderId)
    .update({ data: { progress: 'done', finishTime: Date.now() } });
  return { ok: true, data: null };
}

// 管理端取消订单：仅待确认订单可取消，库存自动退回
async function cancelOrder(payload, ctx) {
  const order = await getDoc('orders', payload.orderId);
  if (!order) return { ok: false, message: '订单不存在' };
  if (order.status !== 'normal') return { ok: false, message: '该订单已结束，无法取消' };
  const progress = order.progress || 'pending';
  if (progress !== 'pending') return { ok: false, message: '已开始配送的订单不能取消，请使用整单退货' };

  await restoreStockForOrder(order, operatorName(ctx), '取消订单退回');
  await db
    .collection('orders')
    .doc(payload.orderId)
    .update({ data: { status: 'cancelled', cancelTime: Date.now() } });
  return { ok: true, data: null };
}

// 农户取消自己的订单：仅待确认且未收款可取消，库存自动退回
async function farmerCancelOrder(payload, ctx) {
  const order = await getDoc('orders', payload.orderId);
  if (!order) return { ok: false, message: '订单不存在' };
  if (order.customerOpenid !== ctx.openid) return { ok: false, message: '无权操作该订单' };
  if (order.status !== 'normal') return { ok: false, message: '该订单已结束，无法取消' };
  const progress = order.progress || 'pending';
  if (progress !== 'pending') return { ok: false, message: '订单已开始处理，无法取消，请联系经销商' };
  if (order.payStatus === 'paid') return { ok: false, message: '订单已付款，如需取消请联系经销商' };

  await restoreStockForOrder(order, '农户端', '农户取消订单');
  await db
    .collection('orders')
    .doc(payload.orderId)
    .update({ data: { status: 'cancelled', cancelTime: Date.now() } });
  return { ok: true, data: null };
}

/* ---------------- 库存 ---------------- */

async function getStockRecords(payload, ctx) {
  const opts = { orderBy: { field: 'createTime', type: 'desc' } };
  if (payload.productId) opts.where = { productId: payload.productId };
  const records = await fetchAll('stock_records', opts);
  return { ok: true, data: records };
}

async function addStockIn(payload, ctx) {
  const quantity = Number(payload.quantity);
  if (!(quantity > 0)) return { ok: false, message: '入库数量必须大于 0' };
  const product = await getDoc('products', payload.productId);
  if (!product) return { ok: false, message: '商品不存在' };

  await db
    .collection('products')
    .doc(product._id)
    .update({ data: { stock: _.inc(quantity) } });
  await pushStockRecord({
    productId: product._id,
    productName: product.name,
    type: 'in',
    quantity,
    operator: operatorName(ctx),
    remark: (payload.remark || '').trim() || '采购入库'
  });

  return {
    ok: true,
    data: Object.assign({}, product, { stock: roundMoney(Number(product.stock || 0) + quantity) })
  };
}

/* ---------------- 商品 ---------------- */

async function saveProduct(payload, ctx) {
  const raw = payload.product || {};
  const product = Object.assign({}, raw);
  const id = product._id;
  delete product._id;
  delete product.createTime;
  const col = db.collection('products');

  if (id) {
    await col.doc(id).update({ data: product });
    return { ok: true, data: Object.assign({}, product, { _id: id }) };
  }

  const data = Object.assign({}, product, { createTime: Date.now() });
  const res = await col.add({ data });
  const saved = Object.assign({}, data, { _id: res._id });

  if (Number(saved.stock) > 0) {
    await pushStockRecord({
      productId: res._id,
      productName: saved.name,
      type: 'in',
      quantity: Number(saved.stock),
      operator: operatorName(ctx),
      remark: '初始库存'
    });
  }
  return { ok: true, data: saved };
}

async function deleteProduct(payload, ctx) {
  await db.collection('products').doc(payload.id).remove();
  return { ok: true, data: null };
}

/* ---------------- 客户 ---------------- */

async function getCustomers(payload, ctx) {
  const customers = await fetchAll('customers', { orderBy: { field: 'createTime', type: 'desc' } });
  return { ok: true, data: customers };
}

async function getCustomer(payload, ctx) {
  const customer = await getDoc('customers', payload.id);
  return { ok: true, data: customer };
}

async function saveCustomer(payload, ctx) {
  const raw = payload.customer || {};
  const customer = Object.assign({}, raw);
  const id = customer._id;
  delete customer._id;
  delete customer.createTime;
  const col = db.collection('customers');

  if (id) {
    await col.doc(id).update({ data: customer });
    return { ok: true, data: Object.assign({}, customer, { _id: id }) };
  }

  const data = Object.assign({}, customer, { createTime: Date.now() });
  const res = await col.add({ data });
  return { ok: true, data: Object.assign({}, data, { _id: res._id }) };
}

async function deleteCustomer(payload, ctx) {
  await db.collection('customers').doc(payload.id).remove();
  return { ok: true, data: null };
}

/* ---------------- 路由 ---------------- */

const handlers = {
  // 管理端接口：必须是管理员/店员
  createOrder: staffOnly(createOrder),
  getOrders: staffOnly(getOrders),
  updatePayStatus: staffOnly(updatePayStatus),
  startDelivery: staffOnly(startDelivery),
  finishOrder: staffOnly(finishOrder),
  getStockRecords: staffOnly(getStockRecords),
  addStockIn: staffOnly(addStockIn),
  saveProduct: staffOnly(saveProduct),
  getCustomers: staffOnly(getCustomers),
  getCustomer: staffOnly(getCustomer),
  saveCustomer: staffOnly(saveCustomer),

  // 管理员专属接口：整单退货、取消订单、删除商品、删除客户
  returnOrder: adminOnly(returnOrder),
  cancelOrder: adminOnly(cancelOrder),
  deleteProduct: adminOnly(deleteProduct),
  deleteCustomer: adminOnly(deleteCustomer),

  // 登录用户均可调用（内部再校验数据归属）
  getOrder,
  farmerCreateOrder,
  farmerGetMyOrders,
  farmerCancelOrder
};

exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext();
  const ctx = { openid: wxContext.OPENID, staff: null };
  const action = event && event.action;
  const payload = (event && event.data) || {};
  const handler = handlers[action];
  if (!handler) return { ok: false, message: '未知操作' };

  try {
    return await handler(payload, ctx);
  } catch (e) {
    console.error('api 处理失败：' + action, e);
    return { ok: false, message: '服务端处理失败，请重试' };
  }
};
