// Read-only catalog discovery. Never changes products or prices.
const key=process.env.LEMON_API_KEY, store=process.env.LEMON_STORE_ID;
if(!key||!/^\d+$/.test(store||'')){console.error('Set LEMON_API_KEY and LEMON_STORE_ID in your local environment.');process.exit(1);}
async function list(path,filters){
 const out=[];let page=1;
 for(;;){
  const url=new URL('https://api.lemonsqueezy.com/v1/'+path);
  for(const [k,v] of Object.entries(filters))url.searchParams.set('filter['+k+']',v);
  url.searchParams.set('page[number]',String(page));url.searchParams.set('page[size]','100');
  const r=await fetch(url,{headers:{Authorization:'Bearer '+key,Accept:'application/vnd.api+json'},redirect:'error',signal:AbortSignal.timeout(30000)});
  if(!r.ok)throw Error('Lemon catalog request failed: HTTP '+r.status);
  const body=await r.json();if(!Array.isArray(body.data))throw Error('Invalid catalog response');
  out.push(...body.data);if(!body.links?.next)return out;page++;
 }
}
try{
 const products=(await list('products',{store_id:store})).filter(p=>p.attributes.status==='published'&&p.attributes.test_mode===false&&String(p.attributes.store_id)===store);
 const choices=[];
 for(const p of products){
  const variants=await list('variants',{product_id:p.id});
  for(const v of variants){
   const a=v.attributes;if(a.test_mode!==false||!(a.status==='published'||(variants.length===1&&a.status==='pending'))||a.is_subscription!==true||a.interval!=='month'||a.interval_count!==1||a.pay_what_you_want||!Number.isSafeInteger(a.price)||a.price<=0)continue;
   choices.push({product:p.attributes.name,productId:p.id,variant:a.name,variantId:v.id,priceUsdCents:a.price});
  }
 }
 choices.sort((a,b)=>b.priceUsdCents-a.priceUsdCents||a.variantId.localeCompare(b.variantId));
 if(!choices.length)throw Error('No matching published monthly subscriptions found.');
 console.log(JSON.stringify({highest:choices[0],candidates:choices},null,2));
 console.log('Verify the selected variant is fixed-price (not metered), and copy its actual share checkout URL from Lemon dashboard. No product was changed.');
}catch(e){console.error(e.message);process.exitCode=1;}
