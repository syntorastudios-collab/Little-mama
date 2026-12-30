const assert = require('node:assert/strict');
const handler = require('../api/[...path].js');

process.env.SUPABASE_URL = 'https://example.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key';
const tables = { products: [], settings: [{key:'restaurant',value:'Little Mama'}], orders:[{id:812,customer:'Test Guest',phone:'+212 600 000 001',items:[{name:'Margherita',qty:1,price:39}],total:39,status:'Received'}] };
let productSeedCount = 0;
global.fetch = async (url, options = {}) => {
  const parsed = new URL(url);
  const table = parsed.pathname.split('/').pop();
  let payload;
  try { payload = options.body ? JSON.parse(options.body) : undefined; } catch { payload = undefined; }
  if (options.method === 'POST' && table === 'products') {
    tables.products.push(...payload.map((row, i) => ({id:i + 1, ...row})));
    productSeedCount += 1;
    return new Response(null, {status:204});
  }
  if (options.method === 'POST' && table === 'settings') {
    const inserted = [];
    for (const row of payload) {
      const current = tables.settings.find(item => item.key === row.key);
      if (current) current.value = row.value;
      else { tables.settings.push(row); inserted.push(row); }
    }
    if (options.headers?.Prefer?.includes('return=representation')) return Response.json(inserted,{status:201});
    return new Response(null, {status:204});
  }
  if (table === 'products') return Response.json(tables.products);
  if (table === 'settings') return Response.json(tables.settings);
  if (table === 'orders') {
    const id=parsed.searchParams.get('id')?.replace('eq.','');
    return Response.json(tables.orders.filter(order=>String(order.id)===String(id)));
  }
  throw new Error('Unexpected database route: ' + table);
};

function invoke() {
  const req = {method:'GET',url:'/api/state',headers:{},query:{}};
  const res = {headers:{},setHeader(k,v){this.headers[k]=v},end(body){this.body=body}};
  return handler(req,res).then(()=>({res,data:JSON.parse(res.body)}));
}
function invokeOrder(id,phone){
  const req={method:'GET',url:`/api/orders/${id}?phone=${encodeURIComponent(phone)}`,headers:{},query:{path:['orders',String(id)],phone}};
  const res={headers:{},setHeader(k,v){this.headers[k]=v},end(body){this.body=body}};
  return handler(req,res).then(()=>({res,data:JSON.parse(res.body)}));
}

(async()=>{
  const first = await invoke();
  assert.equal(first.res.statusCode,200);
  assert.match(first.res.headers['Content-Type'],/application\/json/);
  assert.equal(first.data.products.length,70);
  assert.equal(first.data.settings.menu_ready,'true');
  assert.equal(first.data.settings.currency,'MAD');
  tables.products.push(...tables.products.map(item=>({...item,id:item.id+70})));
  const duplicateCheck = await invoke();
  assert.equal(duplicateCheck.data.products.length,70);
  await invoke();
  assert.equal(productSeedCount,1);
  const tracked=await invokeOrder(812,'+212 600 000 001');
  assert.equal(tracked.res.statusCode,200);
  assert.equal(tracked.data.customer,'Test Guest');
  const wrongPhone=await invokeOrder(812,'+212 699 999 999');
  assert.equal(wrongPhone.res.statusCode,404);
  assert.equal(wrongPhone.data.error,'Order not found.');
  console.log('API smoke check passed: 70 items, MAD, seeded once, and phone-verified tracking.');
})().catch(error=>{console.error(error);process.exitCode=1});
