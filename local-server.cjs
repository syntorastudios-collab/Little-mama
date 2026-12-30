const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const PORT = Number(process.env.PORT || 4173);
const PROJECT_ROOT = __dirname;
const ROOT = path.join(__dirname, 'public');
const db = new DatabaseSync(path.join(PROJECT_ROOT, 'little-mama.sqlite'));
db.exec(`
  PRAGMA journal_mode=WAL;
  CREATE TABLE IF NOT EXISTS products(id INTEGER PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL, price REAL NOT NULL, description TEXT NOT NULL, emoji TEXT NOT NULL, popular INTEGER DEFAULT 0, available INTEGER DEFAULT 1);
  CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY AUTOINCREMENT, customer TEXT NOT NULL, phone TEXT NOT NULL, email TEXT DEFAULT '', type TEXT NOT NULL, address TEXT DEFAULT '', instructions TEXT DEFAULT '', items TEXT NOT NULL, subtotal REAL NOT NULL, fee REAL NOT NULL, total REAL NOT NULL, status TEXT NOT NULL DEFAULT 'Received', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
  CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS inventory(id INTEGER PRIMARY KEY, name TEXT NOT NULL, quantity REAL NOT NULL, unit TEXT NOT NULL, minimum REAL NOT NULL);
  CREATE TABLE IF NOT EXISTS promotions(id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL UNIQUE, kind TEXT NOT NULL, value REAL NOT NULL, active INTEGER NOT NULL DEFAULT 1, expires TEXT DEFAULT '');
`);

if (!db.prepare('SELECT COUNT(*) n FROM products').get().n) {
  const add = db.prepare('INSERT INTO products(name,category,price,description,emoji,popular) VALUES(?,?,?,?,?,?)');
  [
    ['Margherita','Pizza',13.5,'San Marzano tomato, fior di latte, basil','🍕',1],
    ['Mama’s Pepperoni','Pizza',16,'Cup-and-char pepperoni, mozzarella, tomato','🍕',1],
    ['Garden Party','Pizza',15,'Mushroom, olive, sweet pepper, red onion, basil','🍕',0],
    ['Hot Honey Soppressata','Pizza',18,'Soppressata, chili honey, whipped ricotta','🍕',1],
    ['Truffle Mushroom','Pizza',19,'Roasted mushroom, truffle cream, parmesan','🍕',0],
    ['Chicken Alfredo','Pasta',17,'Roast chicken, silky parmesan cream, parsley','🍝',1],
    ['Pesto Gemelli','Pasta',16,'Basil pesto, lemon, toasted pine nuts','🍝',0],
    ['Little Gem Salad','Salad',13,'Little gem, shaved fennel, green goddess','🥗',0],
    ['Crispy Chicken Milanese','Chicken',19,'Lemon, parmesan, peppery greens','🍗',1],
    ['Tiramisu','Dessert',9,'Espresso-soaked ladyfingers, mascarpone','🍰',1],
    ['Garlic Knots','Sides',7,'Wood-fired knots, roasted garlic butter','🥖',0],
    ['Blood Orange Soda','Drinks',5,'Sparkling Italian citrus soda','🥤',0]
  ].forEach(x => add.run(...x));
  db.prepare("INSERT INTO settings(key,value) VALUES('restaurant','Little Mama'),('delivery_fee','4'),('currency','MAD'),('open','true')").run();
  const stock = db.prepare('INSERT INTO inventory(name,quantity,unit,minimum) VALUES(?,?,?,?)');
  [['Pizza dough',48,'balls',18],['Fior di latte',12,'kg',4],['Tomato',15,'kg',5],['Pepperoni',6,'kg',2],['Basil',1.2,'kg',.4],['Pizza boxes',85,'each',25],['Pasta',10,'kg',3]].forEach(x => stock.run(...x));
}

const send = (res, code, data) => { res.writeHead(code, { 'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store', 'Access-Control-Allow-Origin':'*' }); res.end(JSON.stringify(data)); };
const body = req => new Promise((resolve,reject) => { let value=''; req.on('data', c => value += c); req.on('end', () => { try { resolve(value ? JSON.parse(value) : {}); } catch(e) { reject(e); } }); });
const snapshot = () => ({
  products: db.prepare('SELECT * FROM products ORDER BY category, popular DESC, name').all(),
  orders: db.prepare('SELECT * FROM orders ORDER BY id DESC').all().map(o => ({...o, items:JSON.parse(o.items)})),
  inventory: db.prepare('SELECT * FROM inventory ORDER BY name').all(),
  promotions: db.prepare('SELECT * FROM promotions ORDER BY id DESC').all(),
  settings: Object.fromEntries(db.prepare('SELECT key,value FROM settings').all().map(x => [x.key,x.value]))
});

http.createServer(async (req,res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (req.method === 'OPTIONS') { res.writeHead(204, {'Access-Control-Allow-Methods':'GET,POST,PATCH,OPTIONS','Access-Control-Allow-Headers':'Content-Type'}); return res.end(); }
  if (url.pathname === '/api/state' && req.method === 'GET') return send(res,200,snapshot());
  if (url.pathname === '/api/orders' && req.method === 'POST') {
    const b = await body(req);
    if (!b.customer || !b.phone || !Array.isArray(b.items) || !b.items.length) return send(res,400,{error:'Please add your contact details and at least one item.'});
    const subtotal = b.items.reduce((sum,item) => sum + Number(item.price) * Number(item.qty || 1),0);
    const fee = b.type === 'Delivery' ? Number(db.prepare("SELECT value FROM settings WHERE key='delivery_fee'").get()?.value || 0) : 0;
    const r = db.prepare('INSERT INTO orders(customer,phone,email,type,address,instructions,items,subtotal,fee,total,status) VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(b.customer,b.phone,b.email||'',b.type||'Pickup',b.address||'',b.instructions||'',JSON.stringify(b.items),subtotal,fee,subtotal+fee,'Received');
    return send(res,201,{id:Number(r.lastInsertRowid),total:subtotal+fee});
  }
  if (url.pathname === '/api/orders' && req.method === 'GET') {
    const phone=String(url.searchParams.get('phone')||'').replace(/\D/g,'');
    if(!phone)return send(res,400,{error:'Phone number is required.'});
    const orders=db.prepare('SELECT * FROM orders ORDER BY id DESC').all().filter(o=>String(o.phone).replace(/\D/g,'')===phone).map(o=>({...o,items:JSON.parse(o.items)}));
    return send(res,200,{orders});
  }
  const tracked=url.pathname.match(/^\/api\/orders\/(\d+)$/);
  if(tracked&&req.method==='GET'){
    const phone=String(url.searchParams.get('phone')||'').replace(/\D/g,'');
    if(!phone)return send(res,400,{error:'Phone number is required.'});
    const order=db.prepare('SELECT * FROM orders WHERE id=?').get(Number(tracked[1]));
    if(!order||String(order.phone).replace(/\D/g,'')!==phone)return send(res,404,{error:'Order not found.'});
    return send(res,200,{...order,items:JSON.parse(order.items)});
  }
  const match = url.pathname.match(/^\/api\/(orders|products|inventory)\/(\d+)$/);
  if (match && req.method === 'PATCH') {
    const [,kind,rawId] = match, id=Number(rawId), b=await body(req);
    if (kind === 'orders') { if (!['Received','Accepted','Preparing','In the Oven','Ready for Pickup','Out for Delivery','Delivered','Cancelled'].includes(b.status)) return send(res,400,{error:'Unknown order status.'}); db.prepare('UPDATE orders SET status=? WHERE id=?').run(b.status,id); }
    if (kind === 'products') { const p=db.prepare('SELECT * FROM products WHERE id=?').get(id); if(!p)return send(res,404,{error:'Product not found.'}); db.prepare('UPDATE products SET name=?,category=?,price=?,description=?,emoji=?,available=? WHERE id=?').run(b.name??p.name,b.category??p.category,Number(b.price??p.price),b.description??p.description,b.emoji??p.emoji,Number(b.available??p.available),id); }
    if (kind === 'inventory') { const i=db.prepare('SELECT * FROM inventory WHERE id=?').get(id); if(!i)return send(res,404,{error:'Ingredient not found.'}); db.prepare('UPDATE inventory SET quantity=? WHERE id=?').run(Math.max(0,Number(b.quantity)),id); }
    return send(res,200,{ok:true});
  }
  if (url.pathname === '/api/products' && req.method === 'POST') { const b=await body(req); if(!b.name || !b.category)return send(res,400,{error:'Name and category are required.'}); const r=db.prepare('INSERT INTO products(name,category,price,description,emoji,popular,available) VALUES(?,?,?,?,?,?,1)').run(b.name,b.category,Number(b.price||0),b.description||'',b.emoji||'🍽️',Number(b.popular||0));return send(res,201,{id:Number(r.lastInsertRowid)}); }
  if (url.pathname === '/api/settings' && req.method === 'PATCH') { const b=await body(req); for(const [key,value] of Object.entries(b)) db.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key,String(value)); return send(res,200,{ok:true}); }
  if (url.pathname === '/api/promotions' && req.method === 'POST') { const b=await body(req); if(!b.code || !b.kind)return send(res,400,{error:'Enter a code and discount type.'}); try { const r=db.prepare('INSERT INTO promotions(code,kind,value,expires) VALUES(?,?,?,?)').run(String(b.code).trim().toUpperCase(),b.kind,Number(b.value||0),b.expires||''); return send(res,201,{id:Number(r.lastInsertRowid)}); } catch(e) { return send(res,409,{error:'That promotion code already exists.'}); } }
  const promo=url.pathname.match(/^\/api\/promotions\/(\d+)$/); if(promo&&req.method==='PATCH'){const b=await body(req);db.prepare('UPDATE promotions SET active=? WHERE id=?').run(Number(b.active),Number(promo[1]));return send(res,200,{ok:true});}
  if (url.pathname.startsWith('/api/')) return send(res,404,{error:'Not found.'});
  const requested = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname.slice(1));
  const file = path.resolve(ROOT,requested);
  if (!file.startsWith(ROOT + path.sep) && file !== path.join(ROOT,'index.html')) return send(res,403,{error:'Forbidden'});
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) return send(res,404,{error:'Not found'});
  const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml'};
  res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream'}); fs.createReadStream(file).pipe(res);
}).listen(PORT,'127.0.0.1',() => console.log(`Little Mama is ready at http://localhost:${PORT}`));
