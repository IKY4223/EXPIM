// Optional client regression checks. Run with Node.js, no npm packages.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(__dirname, '../public/finance.js'), 'utf8');
const {reportInKopecks, groupSales, margin, money} = vm.runInNewContext(
  source + '\n({reportInKopecks, groupSales, margin, money})'
);

function sale(price, profit, commission=0) {
  return {product:'Товар Б',market:'Ozon',date:'2026-12-08',qty:1,price,revenue:price,
          cost:600,profit,commission,ads:0,logistics:0,allocations:[{price:600,qty:1}]};
}
function groups(sales, key) {
  const report = reportInKopecks({sales, inventory:[], receipts:[], totals:{}});
  return groupSales(report.sales, key);
}

for (const field of ['market','product','date']) {
  const [row] = groups([sale(800,200),sale(1000,398.59,1.41)],field);
  assert.equal(row.expenses,141);
  assert.equal(row.profit,59859);
  assert.equal(row.revenue,180000);
  assert.equal(margin(row.profit,row.revenue),'33,26%');
  assert.equal(margin(-row.profit,row.revenue),'-33,26%');
}
const [zero] = groups([sale(599.90,-0.10),sale(599.80,-0.20),sale(600.30,0.30)],'market');
assert.equal(money(zero.profit),'0 ₽');
assert.equal(margin(zero.profit,zero.revenue),'0%');
assert.equal(margin(0,0),'—');
console.log('OK: grouping, kopecks, margin and zero revenue');
