/**
 * 数据层
 * 第一阶段用本地缓存存储商品、库存流水、订单；
 * 数据结构与后续云数据库集合保持一致，接入云开发时只需替换这一层的实现。
 */

const PRODUCT_KEY = 'fs_products';
const STOCK_KEY = 'fs_stock_records';
const ORDER_KEY = 'fs_orders';

function roundMoney(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function genId(prefix) {
  return prefix + Date.now().toString(36) + Math.floor(Math.random() * 10000);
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

function getList(key) {
  return wx.getStorageSync(key) || [];
}

function setList(key, list) {
  wx.setStorageSync(key, list);
}

/* ---------------- 商品 ---------------- */

function getProducts() {
  return getList(PRODUCT_KEY);
}

function getProduct(id) {
  return getList(PRODUCT_KEY).find((p) => p._id === id) || null;
}

// 新增或修改商品：有 _id 为修改，无 _id 为新增
function saveProduct(product) {
  const list = getList(PRODUCT_KEY);
  if (product._id) {
    const idx = list.findIndex((p) => p._id === product._id);
    if (idx > -1) {
      list[idx] = Object.assign({}, list[idx], product);
    }
  } else {
    product._id = genId('p_');
    product.createTime = Date.now();
    list.unshift(product);
    if (product.stock > 0) {
      pushStockRecord({
        productId: product._id,
        productName: product.name,
        type: 'in',
        quantity: product.stock,
        remark: '初始库存'
      });
    }
  }
  setList(PRODUCT_KEY, list);
  return product;
}

function deleteProduct(id) {
  setList(
    PRODUCT_KEY,
    getList(PRODUCT_KEY).filter((p) => p._id !== id)
  );
}

/* ---------------- 库存流水 ---------------- */

function getStockRecords(productId) {
  const list = getList(STOCK_KEY);
  return productId ? list.filter((r) => r.productId === productId) : list;
}

function pushStockRecord(record) {
  const list = getList(STOCK_KEY);
  list.unshift(
    Object.assign(
      {
        _id: genId('s_'),
        operator: '店员',
        createTime: Date.now()
      },
      record
    )
  );
  setList(STOCK_KEY, list);
}

// 入库：增加库存并写一条流水
function addStockIn(productId, quantity, remark) {
  const products = getList(PRODUCT_KEY);
  const product = products.find((p) => p._id === productId);
  if (!product) return { ok: false, message: '商品不存在' };
  if (!(quantity > 0)) return { ok: false, message: '入库数量必须大于 0' };
  product.stock = roundMoney(product.stock + quantity);
  setList(PRODUCT_KEY, products);
  pushStockRecord({
    productId,
    productName: product.name,
    type: 'in',
    quantity,
    remark: remark || '采购入库'
  });
  return { ok: true, product };
}

/* ---------------- 订单 ---------------- */

function getOrders() {
  return getList(ORDER_KEY);
}

function getOrder(id) {
  return getList(ORDER_KEY).find((o) => o._id === id) || null;
}

/**
 * 创建销售订单并自动扣减库存
 * items: [{ productId, quantity, price }]
 */
function createOrder({ customerName, customerPhone, items, remark, payStatus }) {
  if (!items || items.length === 0) return { ok: false, message: '请先选择商品' };

  const products = getList(PRODUCT_KEY);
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
  orderItems.forEach((oi) => {
    const p = products.find((x) => x._id === oi.productId);
    p.stock = roundMoney(p.stock - oi.quantity);
  });
  setList(PRODUCT_KEY, products);

  const orderNo = genOrderNo();
  const order = {
    _id: genId('o_'),
    orderNo,
    customerName: (customerName || '').trim() || '散客',
    customerPhone: (customerPhone || '').trim(),
    items: orderItems,
    totalAmount: roundMoney(totalAmount),
    totalCost: roundMoney(totalCost),
    payStatus: payStatus === 'unpaid' ? 'unpaid' : 'paid',
    remark: (remark || '').trim(),
    createTime: Date.now()
  };

  const orders = getList(ORDER_KEY);
  orders.unshift(order);
  setList(ORDER_KEY, orders);

  // 每个商品写一条出库流水
  orderItems.forEach((oi) => {
    pushStockRecord({
      productId: oi.productId,
      productName: oi.name,
      type: 'out',
      quantity: oi.quantity,
      remark: '销售开单 ' + orderNo
    });
  });

  return { ok: true, order };
}

function updatePayStatus(orderId, payStatus) {
  const orders = getList(ORDER_KEY);
  const order = orders.find((o) => o._id === orderId);
  if (!order) return null;
  order.payStatus = payStatus;
  setList(ORDER_KEY, orders);
  return order;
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
  createOrder,
  updatePayStatus
};
