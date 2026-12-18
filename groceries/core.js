(function(root){
'use strict';
const STORES=['Перекрёсток','Лента','Дикси','Пятёрочка'];
const CATEGORIES=['Овощи','Фрукты','Молоко','Йогурты','Молочные продукты','Творог','Сливки','Сыр','Яйца','Сливочное масло','Растительное масло','Курица','Говядина','Индейка','Свинина','Мясные продукты','Колбасы и сосиски','Рыба и морепродукты','Замороженные продукты','Мороженое','Хлеб и выпечка','Крупы и макароны','Напитки','Десерты','Сладости','Бакалея','Для животных','Гигиена','Прочее'];
function compareCategories(a,b){const ai=CATEGORIES.indexOf(a),bi=CATEGORIES.indexOf(b);return (ai<0?CATEGORIES.length:ai)-(bi<0?CATEGORIES.length:bi)||a.localeCompare(b,'ru');}
const norm=s=>String(s||'').toLowerCase().replace(/ё/g,'е').replace(/\s+/g,' ').trim();
const day=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Moscow'}).format(new Date());
function storeApplies(store, product) {
 if (!/^(?:четыре|4)[ -]*лапы$|^four-paws$/.test(norm(store))) return true;
 const name = norm([product?.name, product?.title, product?.productKey, product?.product_key].filter(Boolean).join(' '));
 if (/собак|щенк/.test(name)) return false;
 const cat = /кошач|кошк|кошек|кота(?:м|ми)?(?:$|[^а-я])|котов|котят|котен/.test(name);
 const food = /корм|пауч|консерв|паштет|лакомств|еда|питание/.test(name);
 const litter = /наполнител|лоток|лотк|туалет/.test(name);
 return (cat && (food || litter)) || /шеба|sheba|whiskas|вискас/.test(name) ||
  (/наполнител/.test(name) && /комкующ|силикагел|для лотка/.test(name));
}
function unitPrice(o){return Number(o.price)>0&&Number(o.quantity)>0?Number(o.price)/Number(o.quantity):null;}
function state(o,today=day(),days=14){if(o.deleted)return 'deleted';if(o.validUntil&&o.validUntil<today)return 'expired';if(!o.observedOn)return 'undated';const age=(Date.parse(today)-Date.parse(o.observedOn))/864e5;return age<0?'future':age>days?'stale':'fresh';}
function validate(o){if(!o||typeof o!=='object'||typeof o.store!=='string'||!o.store.trim()||o.store.length>80||/[\p{Cc}\p{Cf}]/u.test(o.store))return false;return typeof o.id==='string'&&o.id.length<150&&typeof o.name==='string'&&o.name.length>0&&o.name.length<400&&typeof o.productKey==='string'&&o.productKey.length<400&&['кг','л','шт'].includes(o.unit)&&(o.price===null||Number.isFinite(o.price)&&o.price>0&&o.price<1e7)&&(o.quantity===null||Number.isFinite(o.quantity)&&o.quantity>0&&o.quantity<1e5)&&(!o.observedOn||/^\d{4}-\d{2}-\d{2}$/.test(o.observedOn))&&(!o.validUntil||/^\d{4}-\d{2}-\d{2}$/.test(o.validUntil));}
// Canonical names affect the view only: source names, IDs and price history stay intact.
function confirmedProductTitle(o){
 const n=norm(o.productKey||o.name).replace(/\s*·\s*(кг|л|шт)$/u,'').replace(/\s+\d+(?:[.,]\d+)?\s*(?:кг|г)\s*$/u,'').trim();
 // These aliases were explicitly confirmed as duplicates by the owner.
 if(o.unit==='кг' && /^мандарины? с (?:листом|листочком|листочками|листьями)$/.test(n))return 'Мандарины с листочками';
 if(/^бананы? (?:на )?вес$/.test(n))return 'Бананы';
 if(/^творог село зеленое (?:5%|обезжиренный 0[.,]5%)$/.test(n))return 'Творог Село Зелёное';
 if(/^бедро цб (?:петелинка|петелино охл[.]?)$/.test(n))return 'Бедро цыплёнка Петелинка';
 return '';
}
function productName(o){
 let s=norm(confirmedProductTitle(o)||o.productKey||o.name).replace(/\s*·\s*(кг|л|шт)$/u,'').replace(/(\d),(\d)/g,'$1.$2')
  .replace(/(?<![\p{L}\d])[cс]\s*([012])(?=$|[^\p{L}\d])/gu,'с$1')
  .replace(/с\s+листочк(?:ом|ами)/gu,'с листом').replace(/с\s+листьями/gu,'с листом')
  .replace(/мандарин(?:ы|а|ов)?(?=$|[^\p{L}])/gu,'мандарин')
  .replace(/яйц(?:о|а|ы)(?=$|[^\p{L}])/gu,'яйца')
  .replace(/деревенск(?:ое|ие|ий|ая)(?=$|[^\p{L}])/gu,'деревенское');
 const eggs=/яйц|(?:^|\s)с[012](?:$|\s)/u.test(s);
 if(eggs){s=s.replace(/(?:^|\s)(?:яйца|куриное|куриные|белое|белые)(?=$|\s)/gu,' ');s='яйца '+s;}
 return s.replace(/\d+(?:\.\d+)?\s*(?:кг|мл|литр(?:а|ов)?|л|гр|г|шт)(?![\p{L}])/gu,' ')
  .replace(/[«»"'(),:;–—-]/g,' ').replace(/\.(?!\d)|(?<!\d)\./g,' ').replace(/\s+/g,' ').trim();
}
function productIdentity(o){return productName(o).split(' ').sort().join(' ')+'|'+o.unit;}
function category(o){
 const n=norm((o.productKey||o.title||'')+' '+(o.name||'')),raw=norm(o.shoppingGroup||o.category);
 if(/(?:^|\s)(?:корм|корма)(?:$|\s)|(?:кошач|кошек|кошк|котят|туалет).*(?:корм|наполнитель|лоток)|наполнитель.*(?:туалет|кош|лоток)/u.test(n))return 'Для животных';
 if(/коктейль молочный|молочный коктейль|коктейль чудо/.test(n))return 'Молочные продукты';
 // Dairy desserts belong with yogurts; fruit names here describe the flavor.
 if(/туалетн.*бумаг|бумаг.*туалетн|бумажн.*полотен|салфетк|зубн.*паст|зубн.*щет|шампун|мыло|гель.*душ|дезодорант|прокладк|тампон|подгуз|бритв|ватн.*(?:диск|палоч)|гигиен/.test(n))return 'Гигиена';
 if(/панн?а[\s–—-]*котт?а|panna[\s-]*cotta/.test(n))return 'Йогурты';
 if(/тирамису|пудинг|десерт|чизкейк|торт|пирожн|эклер/.test(n)&&!/йогурт|actimel|актимель|морожен|пломбир|эскимо/.test(n))return 'Десерты';
 if(o.shoppingGroup&&!/^(овощи и фрукты|молочные продукты|масло|мясо и птица|мясо)$/.test(raw)){const custom=category({productKey:o.shoppingGroup,category:o.shoppingGroup,unit:o.unit});return custom==='Прочее'?o.shoppingGroup.trim():custom;}
 // Recognize products before inconsistent OCR/import categories.
 if(/яйц|(?:^|\s)[сc]\s*[012](?:$|\s|[.,])/u.test(n))return 'Яйца';
 if(/пельмен|наггетс|вареник/.test(n))return 'Замороженные продукты';
 if(/масло/.test(n))return o.unit==='л'||/подсолнеч|оливк|рафинир|олейна|альтеро|златое|золотая семечка/.test(n)?'Растительное масло':'Сливочное масло';
 if(/морожен|пломбир|эскимо/.test(n))return 'Мороженое';
 if(/молоко/.test(n)&&!/коктейль/.test(n))return 'Молоко';
 if(/йогурт|actimel|актимель/.test(n))return 'Йогурты';
 if(/кефир|ряженк|сметан|коктейль|простокваш[аи]\b/.test(n))return 'Молочные продукты';
 if(/творожн.*сыр|сыр.*творожн/.test(n))return 'Сыр';
 if(/творог|творож/.test(n))return 'Творог';
 if(/сливки/.test(n))return 'Сливки';
 if(/сыр/.test(n)&&!/сосиск|колбас|наггетс/.test(n))return 'Сыр';
 if(/пельмен|наггетс|вареник|заморож/.test(n))return 'Замороженные продукты';
 if(/колбас|сосиск|сардельк|молокуш|ветчин/.test(n))return 'Колбасы и сосиски';
 if(/кошка|кошки|корм|паучи|sheba|p[.]?fit/.test(n))return 'Для животных';
 if(/рыба|минтай|тилапи|треск|лосос|форель|семга|краб|кревет|селед|сельд/.test(n))return 'Рыба и морепродукты';
 if(/говяд|говяж/.test(n)&&/свинин|свино|свиная|свиной|курин|индей/.test(n))return 'Мясные продукты';
 if(/говяд|говяж|primebeef|топ[ -]?бл[еэ]йд/.test(n))return 'Говядина';
 if(/индей|индюш/.test(n))return 'Индейка';
 if(/свинин|свино|свиная|свиной/.test(n))return 'Свинина';
 if(/куриц|курин|цыплен|петел|троекур|голень|бедро|грудк|(?:^|\s)цб(?:$|\s)/u.test(n))return 'Курица';
 if(/стейк/.test(n))return 'Говядина';
 if(/фарш|мяс|бургер|чевап/.test(n))return 'Мясные продукты';
 if(/хлеб|батон|булоч|лаваш/.test(n))return 'Хлеб и выпечка';
 if(/сок|нектар|напиток|вода|лимонад/.test(n))return 'Напитки';
 if(/банан|мандарин|апельсин|яблок|груш|виноград|лимон|киви|персик|нектарин|слив[аы]|ягод|клубник|малин|арбуз|дыня|хурма|манго|гранат/.test(n))return 'Фрукты';
 if(/огур|помидор|томат|картоф|морковь|морков|капуст|кабач|баклаж|свекл|редис|лук|чеснок|зелень|салат|перец|броккол|авокадо/.test(n))return 'Овощи';
 if(/макарон|спагетт|греч|рис(?:\s|$)|крупа|овсян|булгур/.test(n))return 'Крупы и макароны';
 const aliases=[[/овощ|зелень/,'Овощи'],[/фрукт|ягод/,'Фрукты'],[/^молоко$/,'Молоко'],[/йогурт|actimel|актимель/,'Йогурты'],[/молоч|кефир|сметан/,'Молочные продукты'],[/яйц/,'Яйца'],[/творог/,'Творог'],[/сливки/,'Сливки'],[/сыр/,'Сыр'],[/растительн|подсолнеч/,'Растительное масло'],[/масло/,'Сливочное масло'],[/морожен/,'Мороженое'],[/замороз|пельмен/,'Замороженные продукты'],[/колбас|сосиск/,'Колбасы и сосиски'],[/говяд|говяж/,'Говядина'],[/куриц|курин/,'Курица'],[/индей|индюш/,'Индейка'],[/свин/,'Свинина'],[/мяс|птиц/,'Мясные продукты'],[/рыб|морепрод/,'Рыба и морепродукты'],[/хлеб|выпеч/,'Хлеб и выпечка'],[/круп|макарон|греч|^рис$/,'Крупы и макароны'],[/напит|сок/,'Напитки'],[/гигиен|туалетн|бумажн|салфет|космет/,'Гигиена'],[/десерт|тирамису|пудинг/,'Десерты'],[/кондитер|сладост/,'Сладости'],[/бакале/,'Бакалея'],[/кошк|животн|корм/,'Для животных']];
 return aliases.find(([re])=>re.test(raw))?.[1]||'Прочее';
}
function cheapest(offers){if(offers.length<2)return [];const min=Math.min(...offers.map(unitPrice));return offers.filter(o=>Math.abs(unitPrice(o)-min)<0.005);}
const newerObservation=(a,b)=>(b.observedOn||'').localeCompare(a.observedOn||'')||(b.createdAt||'').localeCompare(a.createdAt||'');
function groups(rows,opts={}){
 const map=new Map();for(const o of rows){if(o.deleted||!storeApplies(o.store,o))continue;const k=productIdentity(o);if(!map.has(k))map.set(k,{key:k,title:confirmedProductTitle(o)||o.productKey.replace(/ · (кг|л|шт)$/,''),category:category(o),unit:o.unit,all:[],byStore:Object.create(null)});map.get(k).all.push(o);}
 return [...map.values()].map(g=>{for(const store of new Set([...STORES,...g.all.map(o=>o.store)])){const arr=g.all.filter(o=>o.store===store).sort(newerObservation);g.byStore[store]=arr[0]||null;}
 const eligible=Object.values(g.byStore).filter(o=>o&&unitPrice(o)!==null&&state(o,opts.today)==='fresh'&&!o.conditionsUnclear);
 const historical=Object.values(g.byStore).filter(o=>o&&unitPrice(o)!==null&&['fresh','stale'].includes(state(o,opts.today))&&!o.conditionsUnclear);
 g.archiveWinners=cheapest(historical);g.archiveBest=g.archiveWinners[0]||null;
 g.winners=cheapest(eligible);const comparable=eligible.length>=2;g.best=g.winners[0]||null;
 g.delta=comparable?Math.max(...eligible.map(unitPrice))-Math.min(...eligible.map(unitPrice)):null;
 return g;}).sort((a,b)=>a.title.localeCompare(b.title,'ru'));
}
function catalogGroups(comparisonGroups){
 const milkTitle='Молоко Село Зелёное 3,2%';
 const sourceKeys=new Set([
  norm(milkTitle+' · л'),
  norm('Молоко «Село Зелёное» пастеризованное 3,2%, 2000 г · кг')
 ]);
 const variants=comparisonGroups.filter(g=>g.all.some(o=>sourceKeys.has(norm(o.productKey))));
 if(variants.length<2)return comparisonGroups;
 const main=variants.find(g=>g.unit==='л')||variants[0];
 const byStore=Object.create(null);
 for(const variant of variants){
  for(const [store,observation] of Object.entries(variant.byStore)){
   const current=byStore[store];
   if(!current||observation&&newerObservation(observation,current)<0)byStore[store]=observation;
  }
 }
 // The card shares history across units. Price comparisons still use the original groups.
 const card={...main,title:milkTitle,variants:variants.map(g=>g.key),all:variants.flatMap(g=>g.all).sort(newerObservation),
  byStore,winners:[],best:null,archiveWinners:[],archiveBest:null,delta:null};
 return [...comparisonGroups.filter(g=>!variants.includes(g)),card].sort((a,b)=>a.title.localeCompare(b.title,'ru'));
}
function shoppingPlan(gs,opts={}){
 const names=new Set([...STORES,...(opts.stores||[]),...gs.flatMap(g=>Object.keys(g.byStore))]);
 const stores=Object.fromEntries([...names].map(s=>[s,{fresh:[],history:[]}])),uncompared=[];
 for(const g of gs){const fresh=g.winners.length>0,winners=fresh?g.winners:opts.archive===false?[]:g.archiveWinners;
  if(!winners.length){uncompared.push(g);continue;}
  const offers=Object.values(g.byStore).filter(o=>o&&unitPrice(o)!==null&&!o.conditionsUnclear&&(fresh?state(o,opts.today)==='fresh':['fresh','stale'].includes(state(o,opts.today))));
  const runnerUp=offers.filter(o=>!winners.includes(o));const difference=runnerUp.length?Math.min(...runnerUp.map(unitPrice))-unitPrice(winners[0]):0;
  for(const offer of winners)stores[offer.store][fresh?'fresh':'history'].push({group:g,offer,tied:winners.length>1,difference,compared:offers});
 }
 return {stores,uncompared};
}
function merge(a,b){return [...new Map([...a,...b].map(o=>[o.id,o])).values()];}

function cashbackFor(price, storeId, category, rules, today = day()){
 if(!Array.isArray(rules)||!storeId||!Number.isFinite(price)||price<=0)return {main:null,alternatives:[]};
 const month=today.slice(0,7);
 const matching=rules.filter(rule=>rule.store_id===storeId&&(!rule.category||rule.category===category)&&(rule.month==='*'||rule.month===month));
 const base=Math.round((price+Number.EPSILON)*100);
 const priced=matching.map(rule=>{
  const benefit=rule.ruble_equivalent_known?Math.round(base*Number(rule.pct)/100):null;
  return {...rule,benefit,net:benefit===null?null:base-benefit};
 });
 const main=priced.filter(rule=>!rule.conditional&&rule.benefit!==null).sort((a,b)=>b.benefit-a.benefit||Number(b.pct)-Number(a.pct))[0]||null;
 return {main,alternatives:priced.filter(rule=>rule.conditional||rule.benefit===null)};
}

function purchasePrice(observation,today=day()){
 if(!observation||state(observation,today)!=='fresh'||observation.conditionsUnclear||observation.conditions||
    !Number.isFinite(observation.price)||observation.price<=0)return null;
 const price=isWeighed(observation)?unitPrice(observation):observation.price;
 return price>0?price:null;
}

function isWeighed(o){return /на вес|подл[.] вес|весов|(?:^|[^\p{L}])вес(?:$|[^\p{L}])/iu.test(o.name||'');}

const api={storeApplies,cashbackFor,purchasePrice,isWeighed,STORES,CATEGORIES,compareCategories,norm,day,unitPrice,state,validate,productName,productIdentity,category,groups,catalogGroups,shoppingPlan,merge};if(typeof module==='object'&&module.exports)module.exports=api;else root.GroceryCore=api;
})(typeof window==='undefined'?globalThis:window);
