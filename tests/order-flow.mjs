import assert from 'node:assert/strict';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import {createHmac} from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const source = fs.readFileSync('public/_worker.js', 'utf8')
  .replace('./subscriber-cache.mjs', pathToFileURL('public/subscriber-cache.mjs').href)
  .replace('./scooter-game.mjs', pathToFileURL('public/scooter-game.mjs').href)
  .replace('./product-broadcast.mjs', pathToFileURL('public/product-broadcast.mjs').href)
  .replaceAll('./order-fulfillment.mjs', pathToFileURL('public/order-fulfillment.mjs').href)
  .replace('let d1Initialized = false;', 'let d1Initialized = true;')
  + '\nexport {handleShopOrder};';
const { handleShopOrder, default: worker } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));

const sqlite = new DatabaseSync(':memory:');
sqlite.exec(`CREATE TABLE app_settings(key TEXT PRIMARY KEY,value TEXT);
  INSERT INTO app_settings VALUES('maintenance_mode','0');
  CREATE TABLE products(id TEXT PRIMARY KEY,details TEXT,hidden INTEGER DEFAULT 0);
  CREATE TABLE product_variants(product_id TEXT,id TEXT,position INTEGER,details TEXT,PRIMARY KEY(product_id,id));
  CREATE TABLE shop_order_customers(id INTEGER PRIMARY KEY AUTOINCREMENT,browser_key TEXT UNIQUE,created_at TEXT);
  CREATE TABLE shop_orders(id INTEGER PRIMARY KEY AUTOINCREMENT,customer_id INTEGER,submission_key TEXT,
    provided_username TEXT,order_details TEXT,telegram_id TEXT,receipt_data BLOB,receipt_metadata TEXT,
    created_at TEXT,ip_hash TEXT,previous_orders INTEGER,delivery_status TEXT DEFAULT 'pending',
    telegram_message_id INTEGER,telegram_chat_id TEXT,telegram_file_id TEXT,
    UNIQUE(customer_id,submission_key));
  INSERT INTO products VALUES('alexov-gta-keychain',
    '{"id":"alexov-gta-keychain","titleUk":"Брелок","price":70,"buttonAction":"order","statusType":"in_stock"}',0);
  INSERT INTO product_variants VALUES('alexov-gta-keychain','white',0,
    '{"id":"white","nameUk":"Білий","nameEn":"White","image":"/white.png"}');`);
sqlite.exec(fs.readFileSync('migrations/0024_keychain_photos_and_price.sql','utf8'));
sqlite.exec(fs.readFileSync('migrations/0025_keychain_price_100.sql','utf8'));
sqlite.exec(fs.readFileSync('migrations/0026_order_admission_indexes.sql','utf8'));
sqlite.exec(fs.readFileSync('migrations/0029_fardriver_keychain.sql','utf8'));
sqlite.exec(fs.readFileSync('migrations/0030_fardriver_clean_gallery.sql','utf8'));
sqlite.exec(fs.readFileSync('migrations/0031_storm2500_owner_preview.sql','utf8'));
sqlite.exec(fs.readFileSync('migrations/0032_wish02pro_owner_preview.sql','utf8'));
sqlite.exec(fs.readFileSync('migrations/0033_publish_wish_and_storm.sql','utf8'));
sqlite.exec(fs.readFileSync('migrations/0034_wish02pro_display_case.sql','utf8'));
sqlite.exec(fs.readFileSync('migrations/0035_wish02pro_display_case_correction.sql','utf8'));

const db = {
  prepare(query) {
    const use = (...args) => {
      const statement = sqlite.prepare(query);
      return {
        run: async () => statement.run(...args),
        first: async () => statement.get(...args),
        all: async () => ({ results: statement.all(...args) }),
      };
    };
    return { ...use(), bind: (...args) => use(...args) };
  },
  async batch(statements) {
    const results = [];
    for (const statement of statements) results.push(await statement.all());
    return results;
  },
};
const env = { DB: db, BOT_TOKEN: 'test-token' };
const receiptBytes = new Uint8Array([137,80,78,71,13,10,26,10,1,2,3]);
const request = (overrides = {}, receipt = new File([receiptBytes], 'receipt.png', {type:'image/png'})) => {
  const fields = new FormData();
  for (const [key, value] of Object.entries({
    browserKey:'a'.repeat(32), submissionKey:'b'.repeat(32), productId:'alexov-gta-keychain',
    colorId:'white',totalAmount:'100',fullName:'Шевчук Нікіта',
    phone:'+380991234567',npBranch:'Вінниця, поштомат 12',...overrides,
  })) fields.set(key, value);
  if (receipt) fields.set('receipt', receipt);
  return new Request('https://shop.test/api/order', {method:'POST',body:fields});
};

const originalFetch = globalThis.fetch;
const sent = [];
globalThis.fetch = async (_url, options) => {
  const body = options.body;
  sent.push(body);
  assert.equal(body.get('chat_id'),'-1004321813879');
  if(body.get('document')?.name.endsWith('.3mf')){
    const {unzipSync,strFromU8}=await import('three/addons/libs/fflate.module.js');
    const entries=unzipSync(new Uint8Array(await body.get('document').arrayBuffer()));
    const xml=strFromU8(entries['3D/3dmodel.model']);
    const relief=xml.split('name="Raised artwork"')[1].split('</object>')[0];
    if (body.get('caption').includes('Щиток Storm')) {
      assert.ok(relief.includes('z="0.62"') && relief.includes('z="-0.8"'));
      assert.doesNotMatch(xml, /name="Raised lattice"/);
    } else {
      assert.ok(relief.includes('z="1.924"') && relief.includes('z="1.38"'));
    }
    const edges=new Map();
    for(const match of relief.matchAll(/<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)"\/>/g)){
      const ids=match.slice(1).map(Number);
      for(let i=0;i<3;i++){
        const a=ids[i],b=ids[(i+1)%3],key=Math.min(a,b)+','+Math.max(a,b);
        const edge=edges.get(key)||[0,0];edge[0]++;edge[1]+=a<b?1:-1;edges.set(key,edge);
      }
    }
    assert.ok(edges.size>0);
    for(const [count,winding] of edges.values()){assert.equal(count,2);assert.equal(winding,0);}

    for(const value of ['Шевчук Нікіта','+380991234567','Вінниця, поштомат 12'])assert.ok(body.get('caption').includes(value));
    return Response.json({ok:true,result:{message_id:51}});
  }
  assert.equal(body.get('photo').size,receiptBytes.length);
  const caption = body.get('caption');
  assert.match(caption, /❌ СТАТУС: НЕ ВІДПРАВЛЕНО/);
  const button = JSON.parse(body.get('reply_markup')).inline_keyboard[0][0];
  assert.match(button.callback_data, /^order-ship:\d+$/);
  for (const value of ['Шевчук Нікіта','+380991234567','Вінниця, поштомат 12'])
    assert.ok(caption.includes(value),`Missing ${value} in group message`);
  if (caption.includes('Кастомний щиток Storm')) {
    assert.ok(caption.includes('Щиток Corso Storm 2500 / Білий · 300 ₴'));
    assert.ok(caption.includes('Кріплення дисплея Wish 02 Pro / Чорний · 400 ₴'));
    assert.match(caption, /Кастомний щиток Storm.*500 ₴/);
  }
  else if (caption.includes('TEST PLATE')) assert.ok(caption.includes('500'));
  else if (caption.includes('FarDriver')) assert.ok(caption.includes('130'));
  else if (caption.includes('Захисний чохол-бокс для екрана Wish 02 Pro')) {
    assert.ok(caption.includes('200'));
    assert.match(caption, /Білий|Чорний/);
  }
  else {
    assert.ok(caption.includes('Білий'));
    assert.ok(caption.includes('100'));
  }
  return Response.json({ok:true,result:{message_id:50,chat:{id:-1004321813879},photo:[{file_id:'photo-id'}]}});
};
try {
  const assets = { ASSETS: { fetch: async () => new Response('web asset') } };
  assert.equal((await worker.fetch(new Request('https://shop.test/assets/example.3mf'),assets)).status,404);
  const model = await worker.fetch(new Request('https://shop.test/models/street-team-keychain-v1.glb.gz'),assets);
  assert.match(model.headers.get('Cache-Control'), /immutable/);
  assert.equal(model.headers.get('Cross-Origin-Resource-Policy'),'same-origin');
  assert.equal((await handleShopOrder(request({fullName:'1444'}),env,env.BOT_TOKEN)).status,400);
  assert.equal((await handleShopOrder(request({phone:'123'}),env,env.BOT_TOKEN)).status,400);
  assert.equal((await handleShopOrder(request({colorId:'unknown'}),env,env.BOT_TOKEN)).status,409);
  assert.equal((await handleShopOrder(request({totalAmount:'80'}),env,env.BOT_TOKEN)).status,409);
  for (const qty of ['0', '-1', '1.5', '1e2', '9007199254740991']) {
    const rejected = await handleShopOrder(request({qty}),env,env.BOT_TOKEN);
    assert.equal(rejected.status,400);
    assert.equal((await rejected.json()).error,'invalid-quantity');
  }
  assert.equal((await handleShopOrder(request({},null),env,env.BOT_TOKEN)).status,400);
  const hugeReceipt = new File([new Uint8Array(1_900_001)],'large.png',{type:'image/png'});
  assert.equal((await handleShopOrder(request({},hugeReceipt),env,env.BOT_TOKEN)).status,413);
  const wrongType = new File(['not a receipt image'],'receipt.png',{type:'image/png'});
  assert.equal((await handleShopOrder(request({},wrongType),env,env.BOT_TOKEN)).status,415);
  assert.equal(sqlite.prepare('SELECT count(*) AS n FROM shop_orders').get().n,0);

  const created = await handleShopOrder(request(),env,env.BOT_TOKEN);
  assert.equal(created.status,200);
  assert.deepEqual(await created.json(),{ok:true,orderNumber:'1',deliveredToTelegram:true});
  assert.equal(sent.length,1);
  const row = sqlite.prepare('SELECT order_details,receipt_data,telegram_chat_id,delivery_status FROM shop_orders').get();
  assert.equal(JSON.parse(row.order_details).color,'Білий');
  assert.equal(row.receipt_data.length,receiptBytes.length);
  assert.equal(row.telegram_chat_id,'-1004321813879');
  assert.equal(row.delivery_status,'sent');

  assert.equal((await handleShopOrder(request(),env,env.BOT_TOKEN)).status,200);
  assert.equal(sent.length,1);
  for (const suffix of ['c','d','e']) {
    sqlite.prepare(`INSERT INTO shop_orders(customer_id, submission_key, created_at)
      VALUES(1, ?, ?)`).run(suffix.repeat(32), new Date().toISOString());
  }
  const limited = await handleShopOrder(request({submissionKey:'f'.repeat(32)}),env,env.BOT_TOKEN);
  assert.equal(limited.status,429);
  assert.equal((await handleShopOrder(request(),env,env.BOT_TOKEN)).status,200);
  assert.equal(sent.length,1);
  sqlite.prepare("UPDATE app_settings SET value='1' WHERE key='maintenance_mode'").run();
  assert.equal((await handleShopOrder(request({submissionKey:'c'.repeat(32)}),env,env.BOT_TOKEN)).status,503);
  assert.equal(sqlite.prepare('SELECT count(*) AS n FROM shop_orders').get().n,4);

  sqlite.prepare("UPDATE app_settings SET value='0' WHERE key='maintenance_mode'").run();
  const fardriver = { productId:'fardriver-keychain', browserKey:'8'.repeat(32), totalAmount:'130' };
  const previewProduct = JSON.parse(fs.readFileSync('assets/catalog/fardriver-keychain.json','utf8'));
  for (const variant of previewProduct.colorVariants) {
    const record = sqlite.prepare('SELECT details FROM product_variants WHERE product_id = ? AND id = ?').get(fardriver.productId, variant.id);
    assert.deepEqual(JSON.parse(record.details).photos, variant.photos);
    for (const photo of variant.photos) assert.ok(fs.existsSync('public' + photo));
  }
  assert.equal((await handleShopOrder(request({ ...fardriver, totalAmount:'100' }),env,env.BOT_TOKEN)).status,409);
  assert.equal((await handleShopOrder(request({ ...fardriver, colorId:'unknown' }),env,env.BOT_TOKEN)).status,409);
  for (const [colorId, label] of [['white','Білий'],['black','Чорний']]) {
    const submissionKey = (colorId === 'white' ? '1' : '2').repeat(32);
    const result = await handleShopOrder(request({ ...fardriver, colorId, submissionKey }),env,env.BOT_TOKEN);
    assert.equal(result.status,200);
    assert.equal((await result.json()).deliveredToTelegram,true);
    const caption = sent.at(-1).get('caption');
    assert.ok(caption.includes('Брелок «FarDriver»'));
    assert.ok(caption.includes(label));
    assert.ok(caption.includes('130'));
  }
  assert.equal(sent.length,3);
  if (fs.existsSync('dist-owner-preview/_worker.js')) {
    const {default: preview} = await import('../dist-owner-preview/_worker.js');
    const key = '__Host-alexov_owner_preview';
    const session = '5905168657.' + (Math.floor(Date.now()/1000) + 3600);
    const signature = createHmac('sha256','alexov-profile-session:owner-preview:' + env.BOT_TOKEN).update(session).digest('hex');
    const previewCatalog = async () => {
      const response = await preview.fetch(new Request('https://shop.test/api/catalog', {
        headers: { Cookie: key+'='+session+'.'+signature },
      }), env);
      assert.equal(response.status, 200);
      return (await response.json()).products.map(product => product.id);
    };
    assert.deepEqual((await previewCatalog()).slice(0, 3), ['wish02pro-display-case', 'wish02pro-mount-preview', 'storm2500-preview']);
    sqlite.exec(`INSERT INTO products VALUES ('newer-accessory', '{"id":"newer-accessory"}', 0);`);
    assert.deepEqual((await previewCatalog()).slice(0, 4), ['newer-accessory', 'wish02pro-display-case', 'wish02pro-mount-preview', 'storm2500-preview']);
    assert.equal(sqlite.prepare("SELECT hidden FROM products WHERE id='wish02pro-mount-preview'").get().hidden,0);
    const variants = sqlite.prepare("SELECT details FROM product_variants WHERE product_id='wish02pro-mount-preview' ORDER BY position").all().map(row=>JSON.parse(row.details));
    assert.deepEqual(variants.map(v=>[v.id,v.photos.length]),[['black',3],['white',3]]);
    for (const variant of variants) for (const photo of variant.photos) assert.ok(fs.existsSync('dist-owner-preview'+photo));
    const pose = {x:50,y:50,width:100,height:100,angle:0};
    const config = {printRows:Array.from({length:1000},(_,y)=>y>=430&&y<470?[320,370,420,475]:[]),version:3,number:'095',nick:'TEST PLATE',base:'black',ink:'white',font:'Road Rage',nickFont:'Creepster',mark:'Specter',
      layout:{number:pose,nick:pose,mark:{...pose,y:70,width:400}}};
    const payload = {productId:'premium-cart',browserKey:'9'.repeat(32),submissionKey:'0'.repeat(32),
      cart:JSON.stringify([{id:'custom-plate',qty:1,config}])};
    const submitPlate=async totalAmount=>{
      const body=await request({...payload,totalAmount}).formData();
      return preview.fetch(new Request('https://shop.test/api/order',{method:'POST',headers:{Cookie:key+'='+session+'.'+signature},body}),env);
    };
    assert.equal((await submitPlate('503')).status,409);
    const result=await submitPlate('500');
    assert.equal(result.status,200);
    assert.equal((await result.json()).deliveredToTelegram,true);
    assert.ok(sent.at(-1).get('document').name.endsWith('.3mf'));
    assert.match(sent.at(-2).get('caption'),/500 ₴/);
    const row=sqlite.prepare('SELECT order_details FROM shop_orders ORDER BY id DESC LIMIT 1').get();
    assert.deepEqual(JSON.parse(row.order_details).items[0].config.layout,config.layout);
    const stormBody=await request({
      ...payload, browserKey:'6'.repeat(32), submissionKey:'5'.repeat(32), totalAmount:'1200',
      cart:JSON.stringify([
        {id:'storm2500-preview',color:'white',qty:1},
        {id:'wish02pro-mount-preview',color:'black',qty:1},
        {id:'storm-custom-plate',qty:1,config:{...config,font:'Anton',nickFont:'Audiowide',mark:'Chrome Star',
          printRows:config.printRows.map((row,y)=>y>=799&&y<=818?[406,418,429,441,463,475,510,522,556,568,575,594]:row)}},
      ]),
    }).formData();
    const stormOrder=await preview.fetch(new Request('https://shop.test/api/order',{
      method:'POST',headers:{Cookie:key+'='+session+'.'+signature},body:stormBody,
    }),env);
    assert.equal(stormOrder.status,200);
    assert.equal((await stormOrder.json()).deliveredToTelegram,true);
    assert.match(sent.at(-1).get('caption'),/Щиток Storm/);
    if(process.env.TEST_HOLIDAY_RELEASE==='1'){
      const {default: holiday}=await import('../dist/_worker.js');
      const catalog = await holiday.fetch(new Request('https://shop.test/api/catalog'), env);
      assert.equal(catalog.status, 200);
      const products = (await catalog.json()).products;
      assert.deepEqual(products.slice(0,4).map(product => product.id),
        ['newer-accessory','wish02pro-display-case','wish02pro-mount-preview','storm2500-preview']);
      const displayCase = products[1];
      assert.equal(displayCase.titleUk, 'Захисний чохол-бокс для екрана Wish 02 Pro');
      assert.equal(displayCase.price, 200);
      for (const description of [displayCase.descriptionUk, displayCase.descriptionEn]) {
        assert.match(description, /Corso Storm 3000.*Corso Storm 2500/);
      }
      assert.deepEqual(displayCase.colorVariants.map(v => [v.id, v.photos.length]), [['black', 3], ['white', 3]]);
      for (const variant of displayCase.colorVariants) {
        for (const photo of variant.photos) assert.ok(fs.existsSync('dist'+photo));
        const qty = variant.id === 'black' ? 10 : 1;
        const order = await holiday.fetch(request({ productId: displayCase.id, colorId: variant.id,
          browserKey: '3'.repeat(32), submissionKey: (variant.id === 'black' ? '4' : 'd').repeat(32),
          qty:String(qty), totalAmount:String(200 * qty) }), env);
        assert.equal(order.status, 200);
        assert.equal((await order.json()).deliveredToTelegram, true);
        assert.ok(sent.at(-1).get('caption').includes(variant.nameUk));
        assert.ok(sent.at(-1).get('caption').includes(`Кількість: ${qty} | Сума: ${200 * qty} грн`));
      }
      const guestOrder=request({...payload,browserKey:'7'.repeat(32),submissionKey:'8'.repeat(32),totalAmount:'15700',
        cart:JSON.stringify([{id:'storm2500-preview',color:'white',qty:1},
          {id:'wish02pro-mount-preview',color:'black',qty:1},{id:'storm-custom-plate',qty:30,config}])});
      const response=await holiday.fetch(guestOrder,env);
      assert.equal(response.status,200);
      assert.equal((await response.json()).deliveredToTelegram,true);
      assert.ok(sent.at(-1).get('document').name.endsWith('.3mf'));
      assert.match(sent.at(-1).get('caption'), /30 шт\./);
      assert.match(sent.at(-2).get('caption'), /Кількість: 32 \| Сума: 15700 грн/);
    }
  }
} finally { globalThis.fetch=originalFetch; sqlite.close(); }
console.log('PASS: validated order with receipt, color, correct group, deduplication and maintenance lock');
