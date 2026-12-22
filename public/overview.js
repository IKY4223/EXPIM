function renderOverview({sales, inventory, totals}) {
  const {revenue, profit, stock, expenses} = totals;
  const link = (where,title) => '<button class="ov-link" type="button" data-go="'+where+'">'+title+' →</button>';
  const icon = path => '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+path+'"/></svg>';
  const metrics = [
    ['Выручка',money(revenue),'Продано '+sum(sales,'qty')+' шт.','sales','M3 17l6-6 4 4 8-9m-6 0h6v6'],
    ['Прибыль',money(profit),'Маржинальность '+margin(profit,revenue),'finance','M20 9V6H5a2 2 0 0 1 0-4h12v4M3 4v14a2 2 0 0 0 2 2h15v-5m1-6h-5a3 3 0 0 0 0 6h5zM16 12h.1'],
    ['Расходы',money(expenses),revenue?margin(expenses,revenue)+' от выручки':'Без себестоимости','finance','M5 21V3l3 2 4-2 4 2 3-2v18l-3-2-4 2-4-2zM9 10h6M9 14h4'],
    ['В остатках',money(stock),'На складе '+sum(inventory,'qty')+' шт.','stock','M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5m-9 5v10M8 4.2l9 5']
  ];
  const cards = metrics.map(([title,value,info,go,path]) =>
    `<button type="button" class="ov-box ov-card" data-go="${go}"><span><i>${icon(path)}</i>${title}</span>
       <strong class="${title==='Прибыль'&&profit<0?'ov-loss':''}">${value}</strong><small>${info}</small></button>`).join('');
  const empty = '<div class="ov-empty">Нет продаж за период</div>';
  function chart(){
    const days = groupSales(sales, 'date').sort((a,b)=>a.name.localeCompare(b.name));
    if(!days.length) return empty;
    const max = Math.max(100,...days.map(d=>d.revenue));
    const min = Math.min(0,...days.map(d=>d.profit));
    const stepBase = 10**Math.floor(Math.log10((max-min)/4));
    const step = [1,1.5,2,2.5,3,4,5,6,8,10].map(k=>k*stepBase).find(k=>k*4>=max-min);
    const bottom = Math.floor(min/step);
    const top = Math.ceil(max/step);
    const y = n => 100*(top-n/step)/(top-bottom);
    const x = i => days.length===1 ? 50 : 100*i/(days.length-1);
    const date = s=>s.slice(8)+'.'+s.slice(5,7)+(days[0].name.slice(0,4)!==days.at(-1).name.slice(0,4)?'.'+s.slice(2,4):'');
    const line = key => days.map((d,i)=>{
      const mid=(x(i-1)+x(i))/2;
      return i===0 ? 'M0 '+y(d[key]) : `C${mid} ${y(days[i-1][key])} ${mid} ${y(d[key])} ${x(i)} ${y(d[key])}`;
    }).join(' ');
    const skip = Math.ceil(days.length/5);
    const gaps = days.some((d,i) => i && Date.parse(d.name)-Date.parse(days[i-1].name) > 86400000);
    return `${gaps ? '<small>Показаны только дни с продажами</small>' : ''}<div class="ov-chart">
      ${Array.from({length:top-bottom+1},(_,i)=>`<div class="ov-gridline" style="top:${100*i/(top-bottom)}%"><span>${number((top-i)*step/100)}</span></div>`).join('')}
      ${days.length>1?`<svg aria-hidden="true" width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 100 100">
        <defs><linearGradient id="ov-fill" x2="0" y2="1"><stop stop-color="#315efb" stop-opacity=".21"/><stop offset="1" stop-color="#315efb" stop-opacity=".015"/></linearGradient></defs>
        <path d="${line('revenue')} L100 ${y(0)} H0 Z" fill="url(#ov-fill)"/>
        ${['revenue','profit'].map(k=>`<path vector-effect="non-scaling-stroke" d="${line(k)}" fill="none" stroke="${k==='profit'?'#079b80':'#315efb'}" stroke-width="3"/>`).join('')}</svg>`:''}
      ${days.map((d,i)=>`<div class="ov-point" tabindex="0" style="left:${x(i)}%;width:${Math.min(12,95/days.length)}%">
        <i style="top:${y(d.revenue)}%"></i><i style="top:${y(d.profit)}%"></i>
        ${i%skip===0||i===days.length-1&&i%skip>=skip*.65?`<span>${date(d.name)}</span>`:''}
        <div class="ov-tip" style="${x(i)>60?'right:0':x(i)<40?'left:0':'left:50%;transform:translateX(-50%)'}">${date(d.name)}<br>Выручка ${money(d.revenue)}<br>Прибыль ${money(d.profit)}</div>
      </div>`).join('')}
    </div>`;
  }
  let offset=0;
  const slices = feeTypes.map(([key,,color])=>{
    const part=expenses?100*sum(sales,key)/expenses:0;
    const arc=`<circle cx="60" cy="60" r="51" fill="none" stroke="${color}" stroke-width="14" pathLength="100" stroke-dasharray="${Math.max(0,part-Math.min(part*.15,.65))} 100" stroke-dashoffset="-${offset}"/>`;
    offset+=part; return arc;
  }).join('');
  function table(field,label){
    const rows=groupSales(sales, field).sort((a,b)=>b.profit-a.profit);
    return `<section class="ov-box"><div class="ov-head"><h3>${label}</h3>${link('analytics','Подробнее')}</div>
      ${rows.length?`<div class="ov-scroll"><table><thead><tr><th>${field==='market'?'Площадка':'Товар'}</th><th>Выручка</th><th>Расходы</th><th>Прибыль</th><th>Маржа</th></tr></thead>
      <tbody>${rows.map(r=>`<tr><td>${field==='market'&&r.name==='WB'?'Wildberries':escapeLabel(r.name)}</td><td>${money(r.revenue)}</td><td>${money(r.expenses)}</td><td class="${r.profit<0?'ov-loss':'ov-gain'}">${money(r.profit)}</td><td>${margin(r.profit,r.revenue)}</td></tr>`).join('')}</tbody></table></div>`:empty}</section>`;
  }
  return `<div class="ov-root">
    <div class="ov-metrics">${cards}</div>
    <div class="ov-charts">
      <section class="ov-box"><div class="ov-head"><h3>Динамика продаж, ₽</h3>${link('sales','К продажам')}</div>
        <div class="ov-key"><span><i></i>Выручка</span><span><i></i>Прибыль</span></div>${chart()}
      </section>
      <section class="ov-box"><div class="ov-head"><h3>Структура расходов</h3>${link('finance','Детали')}</div>
        <div class="ov-ring"><svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="51" stroke="#edf1f7" stroke-width="14" fill="none"/>${slices}</svg>
        <div><small>Всего</small><b>${money(expenses)}</b></div></div>
        ${feeTypes.map(([key,label,color])=>`<div class="ov-cost"><i style="background:${color}"></i>${label}<b>${money(sum(sales,key))}</b><span>${margin(sum(sales,key),expenses)}</span></div>`).join('')}
      </section>
    </div>
    <div class="ov-tables">${table('market','Маркетплейсы')}${table('product','Прибыльность товаров')}</div>
  </div>`;
}
