/**
 * 数据层（云开发版）
 * 集合：products 商品 / stock_records 库存流水 / orders 订单 / customers 客户
 * 所有方法都是异步的，调用时需要 await 或 .then()
 */

function db() {
  return wx.cloud.database();
}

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

// 小程序端单次最多返回 20 条，这里循环把数据全部取完
async function fetchAll(collectionName, options) {
  const opts = options || {};
  const MAX = 20;
  let all = [];
  while (true) {
    let query = db().collection(collectionName);
    if (opts.where) query = query.where(opts.where);
    if (opts.orderBy) query = query.orderBy(opts.orderBy.field, opts.orderBy.type || 'desc');
    const res = await query.skip(all.length).limit(MAX).get();
    all = all.concat(res.data);
    if (res.data.length < MAX) break;
  }
  return all;
}

/* ---------------- 商品 ---------------- */

async function getProducts() {
  return fetchAll('products', { orderBy: { field: 'createTime', type: 'desc' } });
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
  const products = db().collection('products');
  if (product._id) {
    const id = product._id;
    const data = Object.assign({}, product);
    delete data._id;
    await products.doc(id).update({ data });
    return Object.assign({}, product);
  }

  const data = Object.assign({}, product, { createTime: Date.now() });
  delete data._id;
  const res = await products.add({ data });
  const saved = Object.assign({}, data, { _id: res._id });

  if (saved.stock > 0) {
    await pushStockRecord({
      productId: res._id,
      productName: saved.name,
      type: 'in',
      quantity: saved.stock,
      remark: '初始库存'
    });
  }
  return saved;
}

async function deleteProduct(id) {
  await db().collection('products').doc(id).remove();
}

/* ---------------- 库存流水 ---------------- */

async function getStockRecords(productId) {
  const opts = { orderBy: { field: 'createTime', type: 'desc' } };
  if (productId) opts.where = { productId };
  return fetchAll('stock_records', opts);
}

async function pushStockRecord(record) {
  const data = Object.assign({ operator: '店员', createTime: Date.now() }, record);
  return db().collection('stock_records').add({ data });
}

// 入库：增加库存并写一条流水
async function addStockIn(productId, quantity, remark) {
  const product = await getProduct(productId);
  if (!product) return { ok: false, message: '商品不存在' };
  if (!(quantity > 0)) return { ok: false, message: '入库数量必须大于 0' };

  const newStock = roundMoney(product.stock + quantity);
  await db().collection('products').doc(productId).update({ data: { stock: newStock } });
  await pushStockRecord({
    productId,
    productName: product.name,
    type: 'in',
    quantity,
    remark: remark || '采购入库'
  });
  return { ok: true, product: Object.assign({}, product, { stock: newStock }) };
}

/* ---------------- 订单 ---------------- */

async function getOrders() {
  return fetchAll('orders', { orderBy: { field: 'createTime', type: 'desc' } });
}

async function getOrder(id) {
  try {
    const res = await db().collection('orders').doc(id).get();
    return res.data;
  } catch (e) {
    return null;
  }
}

// 农户端：查询当前微信用户自己的订单
async function getMyOrders(openid) {
  if (!openid) return [];
  return fetchAll('orders', {
    where: { customerOpenid: openid },
    orderBy: { field: 'createTime', type: 'desc' }
  });
}

/**
 * 创建销售订单并自动扣减库存
 * items: [{ productId, quantity, price }]
 * customerOpenid / address / source 供农户端下单使用，管理端开单可不传
 */
async function createOrder({
  customerId,
  customerName,
  customerPhone,
  items,
  remark,
  payStatus,
  customerOpenid,
  address,
  source
}) {
  if (!items || items.length === 0) return { ok: false, message: '请先选择商品' };

  const products = await getProducts();
  const orderItems = [];
  let totalAmount = 0;
  let totalCost = 0;

  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const p = products.find((x) => x._id === it.productId);
    if (!p) return { ok: false, message: '商品不存在或已被删除，请刷新后重试' };
    const quantity = Number(it.quantity);
    if (!(quantity > 0)) return { ok: false, message: '商品数量必须大于 0' };
    if (p.stock < quantity) {
      return { ok: false, message: p.name + ' 库存不足，仅剩 ' + p.stock + ' 袋' };
    }
    const price = roundMoney(it.price);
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

  // 扣减库存
  for (let i = 0; i < orderItems.length; i++) {
    const oi = orderItems[i];
    const p = products.find((x) => x._id === oi.productId);
    await db()
      .collection('products')
      .doc(p._id)
      .update({ data: { stock: roundMoney(p.stock - oi.quantity) } });
  }

  const orderNo = genOrderNo();
  const data = {
    orderNo,
    customerId: customerId || '',
    customerName: (customerName || '').trim() || '散客',
    customerPhone: (customerPhone || '').trim(),
    customerOpenid: customerOpenid || '',
    address: (address || '').trim(),
    source: source === 'farmer' ? 'farmer' : 'staff',
    items: orderItems,
    totalAmount: roundMoney(totalAmount),
    totalCost: roundMoney(totalCost),
    payStatus: payStatus === 'unpaid' ? 'unpaid' : 'paid',
    status: 'normal',
    remark: (remark || '').trim(),
    createTime: Date.now()
  };
  const res = await db().collection('orders').add({ data });
  const order = Object.assign({}, data, { _id: res._id });

  // 每个商品写一条出库流水
  for (let i = 0; i < orderItems.length; i++) {
    const oi = orderItems[i];
    await pushStockRecord({
      productId: oi.productId,
      productName: oi.name,
      type: 'out',
      quantity: oi.quantity,
      remark: '销售开单 ' + orderNo
    });
  }

  return { ok: true, order };
}

async function updatePayStatus(orderId, payStatus) {
  await db().collection('orders').doc(orderId).update({ data: { payStatus } });
}

// 整单退货：商品数量加回库存，订单标记为已退货
async function returnOrder(orderId) {
  const order = await getOrder(orderId);
  if (!order) return { ok: false, message: '订单不存在' };
  if (order.status === 'returned') return { ok: false, message: '该订单已退货' };

  for (let i = 0; i < order.items.length; i++) {
    const oi = order.items[i];
    const p = await getProduct(oi.productId);
    if (p) {
      await db()
        .collection('products')
        .doc(p._id)
        .update({ data: { stock: roundMoney(p.stock + oi.quantity) } });
    }
    await pushStockRecord({
      productId: oi.productId,
      productName: oi.name,
      type: 'in',
      quantity: oi.quantity,
      remark: '销售退货 ' + order.orderNo
    });
  }

  await db()
    .collection('orders')
    .doc(orderId)
    .update({ data: { status: 'returned', returnTime: Date.now() } });
  return { ok: true };
}

/* ---------------- 客户 ---------------- */

async function getCustomers() {
  return fetchAll('customers', { orderBy: { field: 'createTime', type: 'desc' } });
}

async function getCustomer(id) {
  try {
    const res = await db().collection('customers').doc(id).get();
    return res.data;
  } catch (e) {
    return null;
  }
}

async function saveCustomer(customer) {
  const col = db().collection('customers');
  if (customer._id) {
    const id = customer._id;
    const data = Object.assign({}, customer);
    delete data._id;
    await col.doc(id).update({ data });
    return Object.assign({}, customer);
  }
  const data = Object.assign({}, customer, { createTime: Date.now() });
  delete data._id;
  const res = await col.add({ data });
  return Object.assign({}, data, { _id: res._id });
}

async function deleteCustomer(id) {
  await db().collection('customers').doc(id).remove();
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
  getCustomers,
  getCustomer,
  saveCustomer,
  deleteCustomer
};
