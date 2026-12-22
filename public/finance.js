// The API sends rubles. Convert once and aggregate only integer kopecks.
const feeTypes = [
  ['commission','Комиссии','#315efb'],
  ['logistics','Логистика','#21b7b1'],
  ['ads','Реклама','#ffae50']
];
const feeKeys = feeTypes.map(([key]) => key);
const financialColumns = [
  ['revenue','Выручка'],['cost','FIFO'],...feeTypes,['profit','Прибыль']
];
const financialFields = financialColumns.map(([key]) => key);
const financialLabels = financialColumns.map(([,label]) => label);
const number = value => value.toLocaleString('ru-RU',{maximumFractionDigits:2});
const money = cents => number(cents / 100) + ' ₽';
const sum = (rows,key) => rows.reduce((total,row) => total + row[key], 0);

function margin(value, base) {
  if (!base) return '—';
  // Exact hundredths of a percent. Round ties away from zero, including losses.
  const scaled = BigInt(Math.abs(value)) * 10000n;
  const divisor = BigInt(base);
  const rounded = (scaled + divisor / 2n) / divisor;
  return number(Math.sign(value) * Number(rounded) / 100 || 0) + '%';
}

function reportInKopecks(report) {
  function convert(row, fields) {
    for (const field of fields) row[field] = Math.round(row[field] * 100);
  }
  convert(report.totals, Object.keys(report.totals));
  for (const lot of [...report.inventory, ...report.receipts]) convert(lot, ['price']);
  for (const sale of report.sales) {
    convert(sale, ['price', ...financialFields]);
    sale.expenses = feeKeys.reduce((total,key) => total + sale[key], 0);
    for (const part of sale.allocations) convert(part, ['price']);
  }
  return report;
}

function groupSales(sales, field) {
  const groups = new Map();
  const keys = ['qty', ...financialFields, 'expenses'];
  for (const sale of sales) {
    const name = sale[field];
    if (!groups.has(name)) {
      groups.set(name, {name, ...Object.fromEntries(keys.map(key => [key, 0]))});
    }
    const group = groups.get(name);
    for (const key of keys) group[key] += sale[key];
  }
  return [...groups.values()];
}
