const fs = require('node:fs');
const vm = require('node:vm');

const context = { window: {} };
vm.runInNewContext(fs.readFileSync('public/menu-data.js', 'utf8'), context);
fs.writeFileSync('public/menu-data.json', JSON.stringify({sourceDate:context.window.LITTLE_MAMA_MENU_SOURCE_DATE,items:context.window.LITTLE_MAMA_MENU}, null, 2) + '\n');
const q = value => `'${String(value).replaceAll("'", "''")}'`;
const rows = context.window.LITTLE_MAMA_MENU.map(item =>
  `(${[q(item[0]), q(item[1]), Number(item[2]), q(item[3]), q(item[4]), Number(item[5]), 1].join(', ')})`
).join(',\n');
const builderPrices = JSON.stringify({small:39,medium:39,large:39,xl:39,stuffed:0,gluten:0,extraCheese:0}).replaceAll("'", "''");
const sql = `-- Transcribed from the user-provided Little Mamma Instagram menu highlight (2024-11-22).
-- Prices are DH. Existing product rows with matching names are preserved.
insert into public.products(name,category,price,description,emoji,popular,available)
select v.name,v.category,v.price,v.description,v.emoji,v.popular,v.available from (values
${rows}
) as v(name,category,price,description,emoji,popular,available)
where not exists (select 1 from public.products p where lower(p.name)=lower(v.name));
insert into public.settings(key,value) values
('currency','MAD'),('menu_source_date','2024-11-22'),('menu_ready','true'),('delivery_fee','0'),('builder_prices','${builderPrices}')
on conflict(key) do update set value=excluded.value;
`;
fs.writeFileSync('supabase/seed_menu_2024-11-22.sql', sql);
console.log(`Wrote ${context.window.LITTLE_MAMA_MENU.length} menu items.`);
