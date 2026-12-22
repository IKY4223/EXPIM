const $ = selector => document.querySelector(selector);
const dateText = s => s.split('-').reverse().join('.');
const svg = d => '<svg width="19" height="19" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.7" fill="none" stroke-linejoin="round" stroke-linecap="round"><path d="'+d+'"/></svg>';
const pages = {
  overview:['Обзор','M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z'],
  analytics:['Аналитика','M4 20V11m8 9V4m8 16V8'],
  receipts:['Поступления','M12 3v12m-5-5 5 5 5-5M3 15v6h18v-6'],
  sales:['Продажи','M2 4h3l3 12h11l3-9H6M9 20h1m8 0h1'],
  stock:['Склад','M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5m-9 5v10M8 4l9 5'],
  finance:['Финансы','M5 2h10l5 5v15H5zM14 2v6h6M9 12h7m-7 5h5']
};
$('nav').innerHTML=Object.entries(pages).map(([id,[name,path]])=>
  (id==='receipts'?'<small>ОПЕРАЦИИ</small>':id==='finance'?'<small>ОТЧЁТЫ</small>':'')+
  '<button data-go="'+id+'">'+svg(path)+name+'</button>').join('');
function pageFromUrl(){
  const name=location.pathname.slice(1);
  return Object.hasOwn(pages,name)?name:'overview';
}
let page=pageFromUrl(), data, filters={}, requestId=0;
const escapeLabel = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const amountCells = row => financialFields.map(key => money(row[key]));
function table(title,columns,rows) {
  return '<section class="sheet"><h2>'+title+'</h2>'+(rows.length?
    '<div class="scroll"><table><thead><tr>'+columns.map(c=>'<th>'+c+'</th>').join('')+
    '</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(cell=>'<td>'+cell+'</td>').join('')+'</tr>').join('')+
    '</tbody></table></div>':'<p>Нет данных за выбранный период</p>')+'</section>';
}
function breakdown(key,title) {
  const rows = groupSales(data.sales,key).map(row => [
    escapeLabel(row.name),row.qty,...amountCells(row),margin(row.profit,row.revenue)
  ]);
  return table(title,['Группа','Шт.',...financialLabels,'Маржа'],rows);
}
function content(){
  const {sales,inventory,receipts,totals:t}=data;
  if(page==='overview')return renderOverview(data);
  if(page==='analytics')return breakdown('market','По площадкам')+breakdown('product','По товарам');
  if(page==='stock'||page==='receipts'){
    const stock=page==='stock',items=stock?inventory:receipts;
    const total=stock?t.stock:items.reduce((a,r)=>a+r.price*r.qty,0);
    return table((stock?'Остатки на '+(filters.to?dateText(filters.to):'конец учёта'):'Закупки')+' · '+sum(items,'qty')+' шт. · '+money(total),
      ['№ партии','Дата партии','Товар','Кол-во, шт.','Закупка за шт.','Стоимость'],items.map(r=>[r.id,dateText(r.date),escapeLabel(r.product),r.qty,money(r.price),money(r.qty*r.price)]));
  }
  if(page==='sales')return table('Продажи · раскройте сумму FIFO для просмотра партий',
    ['№ продажи','Дата','Площадка','Товар','Шт.','Цена','Выручка','FIFO','Расходы','Прибыль'],
    sales.map(s=>[s.id,dateText(s.date),escapeLabel(s.market),escapeLabel(s.product),s.qty,money(s.price),money(s.revenue),
      '<details><summary>'+money(s.cost)+'</summary>'+s.allocations.map(a=>'<div>№ '+a.receipt_id+' · '+dateText(a.date)+' · '+a.qty+' × '+money(a.price)+'</div>').join('')+'</details>',
      money(s.expenses),money(s.profit)]));
  return table('Финансовый результат',['Показатель','Расчёт','Значение'],[
    ['Выручка','Количество × цена реализации',money(t.revenue)],
    ['Себестоимость','Списание партий по FIFO',money(t.cost)],
    ['Расходы','Комиссии + логистика + реклама',money(t.expenses)],
    ['<b>Прибыль</b>','Выручка − себестоимость − расходы','<b>'+money(t.profit)+'</b>'],
    ['Маржинальность','Прибыль / выручка × 100%',margin(t.profit,t.revenue)]
  ])+table('Детализация по операциям',['№ продажи','Дата','Площадка','Товар',...financialLabels],
    sales.map(s=>[s.id,dateText(s.date),escapeLabel(s.market),escapeLabel(s.product),...amountCells(s)]));
}
function render(){
  $('h1').textContent=pages[page][0];
  document.title='EXPIM · '+pages[page][0];
  document.querySelectorAll('nav button').forEach(b=>{
    b.classList.toggle('active',b.dataset.go===page);
    if(b.dataset.go===page)b.setAttribute('aria-current','page');
    else b.removeAttribute('aria-current');
  });
  $('#period').innerHTML=svg('M3 5h18v16H3zM3 10h18M8 3v4m8-4v4')+
    (filters.from||filters.to? (filters.from?dateText(filters.from):'…')+' — '+(filters.to?dateText(filters.to):'…'):'Всё время')+' ⌄';
  if(data)$('#view').innerHTML=content();
}
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-go]');
  if(!b || b.dataset.go===page || !Object.hasOwn(pages,b.dataset.go))return;
  page=b.dataset.go;
  history.pushState(null,'',page==='overview'?'/':'/'+page);
  render();
  window.scrollTo(0,0);
});
window.addEventListener('popstate',()=>{
  page=pageFromUrl();
  render();
});
async function api(url,options){
  const response = await fetch('/api/'+url,{signal:AbortSignal.timeout(20000),...options});
  const result = await response.json();
  if(!response.ok){
    const err = new Error(result.error || 'Ошибка загрузки');
    err.rejected = response.status === 400;
    throw err;
  }
  return result;
}

let clearSaved;
async function refresh(nextFilters=filters){
  const id=++requestId;
  const view=$('#view');
  // Navigation must never render an old snapshot under a new period.
  data=null;
  filters=nextFilters;
  $('#add').disabled=true;
  $('#notice').textContent='';
  view.setAttribute('aria-busy','true');
  view.textContent='Загрузка данных…';
  render();
  try{
    const result=await api('report?'+new URLSearchParams(filters));
    if(id!==requestId)return;
    data=reportInKopecks(result);
    render();
    $('#add').disabled=false;
    clearTimeout(clearSaved);
    clearSaved=setTimeout(()=>$('#saved').textContent='',5000);
  }catch(err){
    if(id!==requestId)return;
    data=null;
    $('#notice').textContent=err.rejected ? err.message : 'Не удалось обновить отчёт. Повторите загрузку данных.';
    view.innerHTML='<button>Повторить загрузку</button>';
    view.querySelector('button').onclick=()=>refresh();
  }finally{
    if(id===requestId)view.setAttribute('aria-busy','false');
  }
}
document.querySelectorAll('input[type=date]').forEach(field=>{
  field.min='0001-01-01';field.max='9999-12-31';
});
const range=$('#range'), dates=$('#range form'), entry=$('#entry'), form=$('#entry form');
$('#period').onclick=()=>{
  dates.elements.from.value=filters.from||'';dates.elements.to.value=filters.to||'';
  range.showModal();
};
dates.onsubmit=e=>{
  e.preventDefault();
  const {from,to}=Object.fromEntries(new FormData(dates));
  if(from&&to&&from>to){alert('Начало периода позже окончания');return}
  const next={};
  if(from)next.from=from;
  if(to)next.to=to;
  range.close();
  refresh(next);
};
$('#clear').onclick=()=>{dates.reset();dates.requestSubmit()};
function toggleFields(){
  form.querySelectorAll('.sale').forEach(el=>{
    el.hidden=form.elements.kind.value==='receipts';
    el.querySelectorAll('input,select').forEach(i=>i.disabled=el.hidden);
  });
}
form.elements.kind.onchange=toggleFields;
let saving=false;
let pending=null;
const submit=$('#entry .primary'), cancel=$('#cancel'), errorBox=$('#entry [role=alert]');

function updateFormState(){
  entry.setAttribute('aria-busy',String(saving));
  for(const input of form.querySelectorAll('input,select'))input.disabled=saving || !!pending;
  if(!saving && !pending)toggleFields();
  submit.disabled=cancel.disabled=saving;
  submit.textContent=saving?'Сохранение…':pending?'Повторить запрос':'Сохранить';
}

$('#add').onclick=()=>{
  if(!data || saving)return;
  if(!pending){
    form.reset();
    form.elements.product.replaceChildren(...data.products.map(name=>new Option(name,name)));
    form.elements.market.replaceChildren(...data.markets.map(name=>new Option(name,name)));
    form.elements.kind.value=['stock','receipts'].includes(page)?'receipts':'sales';
    form.elements.date.value=filters.to || (filters.from>'2026-12-08'?filters.from:'2026-12-08');
    errorBox.textContent='';
  }
  updateFormState();
  entry.showModal();
};
entry.oncancel=e=>{if(saving)e.preventDefault()};
cancel.onclick=()=>entry.close();
entry.onclose=()=>{
  if(pending){
    $('#notice').textContent='Сохранение не подтверждено. Откройте «Добавить операцию», чтобы повторить запрос без дублирования.';
  }
};
form.onsubmit=async e=>{
  e.preventDefault();
  if(saving)return;
  if(!pending){
    const {kind,...body}=Object.fromEntries(new FormData(form));
    body.qty=Number(body.qty);
    body.request_id=crypto.randomUUID();
    pending={kind,body};
  }
  const {kind,body}=pending;
  saving=true;
  errorBox.textContent='';
  updateFormState();
  let result;
  try{
    result=await api(kind,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  }catch(err){
    if(err.rejected)pending=null;
    errorBox.textContent=err.rejected?err.message:'Нет подтверждения от сервера. Повторите запрос с тем же номером — операция не задвоится.';
    return;
  }finally{
    saving=false;
    updateFormState();
  }
  pending=null;
  entry.close();
  const outside=(filters.from && body.date<filters.from)||(filters.to && body.date>filters.to);
  clearTimeout(clearSaved);
  $('#saved').textContent=(kind==='receipts'?'Поступление добавлено':'Продажа добавлена')+
    ' · № '+result.id+(outside?'. Выбран период «Всё время»':'');
  refresh(outside?{}:filters);
};
refresh();
