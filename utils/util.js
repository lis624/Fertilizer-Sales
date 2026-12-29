function pad(n) {
  return n < 10 ? '0' + n : '' + n;
}

// 时间戳 -> "2026-12-29 14:30"
function formatTime(ts) {
  const d = new Date(ts);
  return (
    d.getFullYear() +
    '-' +
    pad(d.getMonth() + 1) +
    '-' +
    pad(d.getDate()) +
    ' ' +
    pad(d.getHours()) +
    ':' +
    pad(d.getMinutes())
  );
}

// 今天 0 点的时间戳
function getTodayStart() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

// 金额保留两位小数
function roundMoney(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

module.exports = {
  formatTime,
  getTodayStart,
  roundMoney
};
