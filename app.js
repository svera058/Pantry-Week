'use strict';
const DAYS=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
const TAGS=['15 minute','One pot','Meal prep','Freezer friendly','Vegetarian','Breakfast','Lunch','Dinner','Snack','Dessert','Baking'];
const BAKING_TAGS=['Dessert','Baking'];
const isBakingRecipe=r=>r.tags.some(t=>BAKING_TAGS.includes(t));
const bakingTag=t=>{const v=String(t).trim().toLowerCase();return ['dessert','desserts'].includes(v)?'Dessert':['baking','baked goods','baked good'].includes(v)?'Baking':null};
const CUISINES=['American','Argentinian','Brazilian','Caribbean','Chinese','Colombian','Cuban','Ethiopian','French','Greek','Indian','Indonesian','Italian','Japanese','Jewish','Korean','Lebanese','Mediterranean','Mexican','Middle Eastern','Moroccan','Peruvian','Puerto Rican','Spanish','Thai','Turkish','Ukrainian','Vietnamese','Fusion'];
const cuisineTag=t=>CUISINES.find(c=>c.toLowerCase()===String(t).trim().toLowerCase());
const normalizeTags=tags=>[...new Set(tags.map(t=>cuisineTag(t)||bakingTag(t)||t))];
const $=s=>document.querySelector(s), esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const safeUrl=s=>{try{const u=new URL(s);return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password?u.href:''}catch{return ''}};
const qty=v=>Number.isFinite(+v)&&+v>=0?+v:0;
const uidText=()=>crypto.randomUUID();
const defaultPeople=()=>[{id:'me',name:'Me',targets:blankMacros()}];
const legacyPeople=()=>[{id:'sofia',name:'Sofia',targets:blankMacros()},{id:'lock',name:'Lock',targets:blankMacros()}];
let recipes=[],week={days:{},checked:[],extra:[],household:defaultPeople()},activePerson='me',tab='Recipes',recipeCollection='all',tagSel=[],cuisineSel='',q='',ready=false,db,assets,tokenForImport,urls={},chain=Promise.resolve(),saving=0,saveFailed=false;
let weeklyNutritionOpen=true,completedGroceriesOpen=false;
try{weeklyNutritionOpen=localStorage.getItem('pantry-week:nutrition-expanded')!=='false'}catch{}
const byId=id=>recipes.find(r=>r.id===id),people=()=>week.household,person=()=>people().find(p=>p.id===activePerson)||people()[0];
const say=t=>$('#note').textContent=t;
function normalizeRecipe(r){return {...r,name:String(r.name??''),servings:Math.max(0.01,qty(r.servings)||1),ingredients:String(r.ingredients??''),steps:String(r.steps??''),prep:String(r.prep??''),photos:Array.isArray(r.photos)?r.photos:[],tags:Array.isArray(r.tags)?normalizeTags(r.tags):[]}}
// Portable recipe copies: no account identifiers, private photo paths, plans, targets, or grocery data.
const SHARE_MAX=300000;
function shareableRecipe(value){
 const r=normalizeRecipe(value),text=(v,max)=>typeof v==='string'?v.slice(0,max):'';
 if(!r.name.trim())throw Error('This recipe has no name.');
 const result={name:text(r.name,300),servings:Math.min(10000,r.servings),ingredients:text(r.ingredients,40000),steps:text(r.steps,60000),prep:text(r.prep,10000),prepTime:text(r.prepTime,100),cookTime:text(r.cookTime,100),totalTime:text(r.totalTime,100),sourceUrl:safeUrl(r.sourceUrl),photos:[],tags:normalizeTags(r.tags.filter(t=>typeof t==='string').map(t=>t.slice(0,100)).slice(0,100)),nutrition:recipeNutrition(r),nutritionSource:'shared recipe'};
 return result;
}
function encodeShare(r){
 const bytes=new TextEncoder().encode(JSON.stringify(shareableRecipe(r)));if(bytes.length>SHARE_MAX)throw Error('This recipe is too large to share.');
 let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
 return 'PW1.'+btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
function decodeShare(input){
 let code=String(input||'').trim();if(code.length>SHARE_MAX*1.5+200)throw Error('This recipe is too large to import.');
 if(!code.startsWith('PW1.')){try{code=new URL(code).hash.slice(1);code=new URLSearchParams(code).get('recipe')||''}catch{throw Error('Paste a Pantry Week recipe link or code.')}}
 if(!/^PW1\.[A-Za-z0-9_-]+$/.test(code))throw Error('This is not a valid Pantry Week recipe.');
 try{const str=code.slice(4).replace(/-/g,'+').replace(/_/g,'/'),bytes=Uint8Array.from(atob(str),c=>c.charCodeAt(0));if(bytes.length>SHARE_MAX)throw Error();const data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));if(!data||typeof data!=='object'||Array.isArray(data)||typeof data.name!=='string'||!data.name.trim()||!Number.isFinite(Number(data.servings))||Number(data.servings)<=0)throw Error();return shareableRecipe(data)}catch{throw Error('Invalid or incomplete shared recipe.')}
}
function shareRecipe(id){
 const r=byId(id);if(!r)return;const d=$('#dlg');let code;
 try{code=encodeShare(r)}catch(err){say(err.message);return}
 const link=location.origin+location.pathname+'#recipe='+code;
 d.innerHTML='<form><div class="dialog-heading"><h2 id="dialog-title">Share recipe</h2><button type="button" id="share-close" aria-label="Close">×</button></div><p><b>'+esc(r.name)+'</b></p><p class="muted">Send this link to someone with a Pantry Week account. They can review and save a separate copy. Anyone with the link can read the recipe details; no private photos, meal plans, targets, or other recipes are included.</p><label>Recipe link<textarea id="share-link" rows="3" readonly>'+esc(link)+'</textarea></label><div class="row"><button type="button" class="go" id="copy-share">Copy link</button><button type="button" id="copy-code">Copy recipe code</button><button type="button" id="download-share">Download recipe code</button></div><p class="muted">For very long recipes, send the recipe code or downloaded text file instead of the link.</p><p class="message" id="share-msg" role="status"></p></form>';
 const copy=async value=>{try{await navigator.clipboard.writeText(value);$('#share-msg').textContent='Copied!'}catch{$('#share-link').value=value;$('#share-link').focus();$('#share-link').select();$('#share-msg').textContent='Select and copy the text above.'}};
 $('#copy-share').onclick=()=>copy(link);$('#copy-code').onclick=()=>copy(code);
 $('#download-share').onclick=()=>{const url=URL.createObjectURL(new Blob([code],{type:'text/plain'})),a=document.createElement('a');a.href=url;a.download='pantry-week-recipe.txt';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
 $('#share-close').onclick=()=>d.close();d.oncancel=null;d.showModal();
}
function receiveRecipe(){
 const d=$('#dlg');d.innerHTML='<form id="receive-form"><div class="dialog-heading"><h2 id="dialog-title">Receive a recipe</h2><button type="button" id="receive-close" aria-label="Close">×</button></div><p class="muted">Paste a Pantry Week recipe link or code, or upload the shared recipe code file. Review it before adding it to your own recipe box.</p><label>Recipe link or code<textarea id="receive-code" rows="4"></textarea></label><label>Or upload recipe code<input type="file" id="receive-file" accept=".txt,text/plain"></label><div class="message" id="receive-msg" role="status"></div><button class="go" type="submit">Review recipe</button></form>';
 $('#receive-close').onclick=()=>d.close();$('#receive-file').onchange=async e=>{const file=e.target.files[0];if(!file)return;if(file.size>SHARE_MAX*1.5+200){$('#receive-msg').textContent='File is too large.';return}$('#receive-code').value=await file.text()};
 $('#receive-form').onsubmit=e=>{e.preventDefault();try{const r=decodeShare($('#receive-code').value);d.close();edit('',false,r)}catch(err){$('#receive-msg').textContent=err.message}};d.oncancel=null;d.showModal();
}
function normalizeWeek(data){
 const w={days:{},checked:[],extra:[],...data};
 w.days=w.days&&typeof w.days==='object'?w.days:{};
 w.checked=Array.isArray(w.checked)?w.checked:[];w.extra=Array.isArray(w.extra)?w.extra:[];
 w.household=Array.isArray(w.household)&&w.household.length?w.household.map(p=>({...p,targets:{...blankMacros(),...p.targets}})):(data?legacyPeople():defaultPeople());
 // Existing plans keep their exact total portions, unassigned until explicitly allocated.
 for(const day of DAYS){w.days[day]=Array.isArray(w.days[day])?w.days[day].map(e=>{const assignments=e.assignments&&typeof e.assignments==='object'?{...e.assignments}:{};const assigned=Object.values(assignments).reduce((a,n)=>a+qty(n),0);return {...e,assignments,unassigned:known(e.unassigned)?qty(e.unassigned):Math.max(0,qty(e.servings)-assigned),servings:qty(e.servings)}}):[];}
 if(!w.household.some(p=>p.id===activePerson))activePerson=w.household[0].id;
 return w;
}
function totalServings(e){return round(qty(e.unassigned)+Object.values(e.assignments||{}).reduce((s,v)=>s+qty(v),0),4)}
function syncServings(e){e.servings=totalServings(e)}
function saveWeek(){render();const copy=JSON.parse(JSON.stringify(week));saving++;say('Saving changes…');chain=chain.then(async()=>{try{if(db)await db.set('week',copy);saveFailed=false}catch(err){saveFailed=true;say('Your changes are still on this page but could not be saved. Please try again.')}finally{saving--;if(!saving&&!saveFailed)say('')}})}
function parse(line){
 const m=line.trim().match(/^(\d+\s+\d+\/\d+|\d+\/\d+|\d*\.?\d+)?\s*(cups?|tbsp|tsp|oz|lbs?|g|kg|ml|l|cans?|cloves?|pinch(?:es)?)?\b\.?\s*(.*)$/i);
 if(!m)return {n:0,u:'',name:line.trim().toLowerCase()};
 const n=m[1]?m[1].split(/\s+/).reduce((a,p)=>{const[x,y]=p.split('/');return a+(y?x/y:+x)},0):0;
 return {n,u:(m[2]||'').toLowerCase().replace(/(ch)es$|s$/,'$1'),name:m[3].toLowerCase()}
}
function groceries(){const out=new Map();for(const e of DAYS.flatMap(d=>week.days[d]||[])){const r=byId(e.id),s=totalServings(e);if(!r||!s)continue;for(const line of r.ingredients.split('\n').filter(l=>l.trim())){const p=parse(line),k=p.name+'|'+p.u;if(!out.has(k))out.set(k,{...p,n:0});out.get(k).n+=p.n*s/r.servings}}return [...out.entries()].sort((a,b)=>a[0].localeCompare(b[0])).map(([k,v])=>[k,[v.n?round(v.n,2):'',v.u,v.name].filter(Boolean).join(' ')])}
function nutritionFor(entries,pid){const values=Object.fromEntries(MACROS.map(m=>[m.key,0])),missing=Object.fromEntries(MACROS.map(m=>[m.key,0]));let meals=0;for(const e of entries){const s=qty(e.assignments?.[pid]);if(!s)continue;meals++;const n=recipeNutrition(byId(e.id));for(const {key} of MACROS){if(known(n[key]))values[key]+=n[key]*s;else missing[key]++}}return {values,missing,meals}}
const unassignedCount=()=>DAYS.flatMap(d=>week.days[d]||[]).reduce((n,e)=>n+qty(e.unassigned),0);
function macroStrip(n,missing={},onlyKnown=false){return '<div class="macro-strip">'+MACROS.filter(m=>!onlyKnown||known(n[m.key])).map(({key,label,unit})=>'<span class="macro-chip"><b>'+(!known(n[key])?'—':(missing[key]?'≥ ':'')+round(n[key],key==='calories'?0:1))+'</b> '+esc(key==='calories'?unit:label+' '+unit)+'</span>').join('')+'</div>'}
function metricGrid(n,targets,days=1){return '<div class="summary-grid">'+MACROS.map(({key,label,unit})=>{const v=n.values[key],target=targets?.[key],has=known(target)&&Number(target)>0,goal=has?target*days:0,missing=n.missing[key],pct=has?Math.min(100,Math.max(0,v/goal*100)):0;return '<div class="metric"><small>'+label+'</small><div class="value">'+(missing?'≥ ':'')+round(v,key==='calories'?0:1)+' <small style="display:inline">'+unit+'</small></div><small>'+(has?'of '+round(goal,1)+' '+unit:'No target set')+'</small>'+(has?'<div class="track" role="progressbar" aria-label="'+label+' planned relative to target" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+Math.round(pct)+'"><i style="width:'+pct+'%"></i></div>':'')+'</div>'}).join('')+'</div>'}
function intro(title,subtitle,actions=''){return '<div class="page-intro"><div><h2>'+esc(title)+'</h2><p>'+esc(subtitle)+'</p></div><div class="actions">'+actions+'</div></div>'}
const empty=(title,desc)=>'<div class="empty-state" style="grid-column:1/-1"><strong>'+esc(title)+'</strong>'+esc(desc)+'</div>';
function picture(r){const src=safeUrl(urls[r.photos[0]])||safeUrl(r.imageUrl);return src?'<img src="'+esc(src)+'" alt="'+esc(r.name)+'" loading="lazy" referrerpolicy="no-referrer">':'<div class="recipe-placeholder" aria-hidden="true">✳</div>'}
function render(){if(!ready)return;hideNutritionTip();$('#nav').hidden=false;$('#nav').innerHTML=['Recipes','Week','Groceries','Settings'].map(t=>'<button data-tab="'+t+'" class="'+(t===tab?'on':'')+'" '+(t===tab?'aria-current="page"':'')+'>'+(t==='Week'?'My week':t)+'</button>').join('');const v=$('#view');
 if(tab==='Recipes'){
 const inBaking=recipeCollection==='baking',collectionRecipes=recipes.filter(r=>isBakingRecipe(r)===inBaking);
 const tags=[...new Set([...TAGS,...collectionRecipes.flatMap(r=>r.tags)])].filter(t=>!cuisineTag(t)&&(BAKING_TAGS.includes(t)?inBaking:true));
 v.innerHTML=intro(inBaking?'Desserts & Baking':'Recipe box',inBaking?'Sweet treats, breads, and all your favorite things to bake.':'Save your favorites, with nutrition per serving.',inBaking?'<button data-receive>Receive recipe</button><button data-import="">Import link</button><button class="go" data-edit="">+ Add recipe</button>':'<button data-receive>Receive recipe</button><button data-import="">Import link</button><button class="go" data-edit="">+ Add recipe</button>')+'<div class="collection-tabs" aria-label="Recipe collections"><button data-collection="all" aria-pressed="'+(!inBaking)+'" class="'+(!inBaking?'on':'')+'">Everyday Recipes</button><button data-collection="baking" aria-pressed="'+inBaking+'" class="'+(inBaking?'on':'')+'">Desserts &amp; Baking</button></div><div class="toolbar"><div class="searchbox"><input id="q" placeholder="Search recipes or ingredients" aria-label="Search recipes" value="'+esc(q)+'"></div><small>'+collectionRecipes.length+' saved recipes</small></div><label style="margin:0 0 12px">Cuisine <select id="cuisine-filter" aria-label="Filter by cuisine"><option value="">All cuisines</option>'+CUISINES.map(t=>'<option value="'+esc(t)+'" '+(cuisineSel===t?'selected':'')+'>'+esc(t)+'</option>').join('')+'</select></label><div class="filter-row">'+tags.map(t=>'<button data-tag="'+esc(t)+'" class="'+(tagSel.includes(t)?'on':'')+'">'+esc(t)+'</button>').join('')+'</div><div class="grid" id="list"></div>';list()
 }else if(tab==='Week'){
 const p=person(),all=DAYS.flatMap(d=>week.days[d]||[]),n=nutritionFor(all,p.id),un=unassignedCount(),prep=[...new Set(all.filter(e=>totalServings(e)>0).map(e=>e.id))].map(byId).filter(r=>r?.prep);
 v.innerHTML=intro('Your week','Plan meals together; see each person’s nutrition separately.')+'<section class="card summary-card"><div class="plan-top"><div class="row" style="margin:0"><h3 style="margin:0">Weekly nutrition</h3><button type="button" data-toggle-nutrition aria-controls="weekly-nutrition-body" aria-expanded="'+weeklyNutritionOpen+'">'+(weeklyNutritionOpen?'Hide totals ▴':'Show totals ▾')+'</button></div><div class="profile-tabs" aria-label="Nutrition profile">'+people().map(p=>'<button data-profile="'+esc(p.id)+'" class="'+(p.id===activePerson?'on':'')+'">'+esc(p.name)+'</button>').join('')+'</div></div><div id="weekly-nutrition-body" '+(weeklyNutritionOpen?'':'hidden')+'><strong>'+esc(p.name)+' · planned totals</strong>'+metricGrid(n,p.targets,7)+'<p class="muted">Daily average across 7 days: '+MACROS.map(({key,unit,label})=>esc(label)+' '+(n.missing[key]?'≥ ':'')+round(n.values[key]/7,key==='calories'?0:1)+' '+unit).join(' · ')+'</p>'+(Object.values(n.missing).some(Boolean)?'<div class="notice">Some planned meals have missing nutrition values. Totals with ≥ show known amounts only.</div>':'')+(un?'<div class="notice">'+round(un,2)+' unassigned servings remain in your plan and grocery list. Allocate them below to include them in individual nutrition.</div>':'')+'<p class="muted">Targets are editable in Settings. These are planned meals, not a record of food eaten.</p></div></section><div class="day-list">'+DAYS.map(d=>dayCard(d,p)).join('')+'</div><section class="card section-card"><h3>Prep ahead</h3>'+(prep.length?prep.map(r=>'<div class="prep-item"><b>'+esc(r.name)+':</b> '+esc(r.prep)+'</div>').join(''):'<p class="muted">Prep notes from planned recipes will appear here.</p>')+'</section><div class="row" style="justify-content:flex-end"><button class="danger" data-clear>Clear planned week</button></div>';
 }else if(tab==='Groceries'){
 const items=[...groceries().map(([k,t])=>({k,t})),...week.extra.map((t,i)=>({k:'x|'+t,t,i}))],checkedKeys=new Set(week.checked);
 const pending=items.filter(({k,t})=>!checkedKeys.has(k+'|'+t)),completed=items.filter(({k,t})=>checkedKeys.has(k+'|'+t));
 if(!completed.length)completedGroceriesOpen=false;
 const row=({k,t,i},done)=>'<div class="extra-row grocery-item"><label class="'+(done?'done':'')+'"><input type="checkbox" data-check="'+esc(k+'|'+t)+'" '+(done?'checked':'')+'><span>'+esc(t)+'</span></label>'+(i!==undefined?'<button data-remove-extra="'+i+'" aria-label="Remove '+esc(t)+'">×</button>':'')+'</div>';
 v.innerHTML=intro('Groceries','One shared list scaled to everyone’s portions.','<span class="day-count">'+completed.length+'/'+items.length+' checked</span>')+'<div class="grocery-layout"><div class="grocery-lists"><section class="card grocery-list" aria-label="Groceries to buy" id="groceries-pending">'+(pending.length?pending.map(item=>row(item,false)).join(''):items.length?'<div class="grocery-finished" role="status"><strong>All done!</strong><p>Everything on your grocery list is checked off.</p></div>':empty('Nothing on the list yet.','Add recipes to your week or add an extra item.'))+'</section>'+(completed.length?'<section class="card grocery-list grocery-completed"><button type="button" class="completed-toggle" data-toggle-completed aria-controls="groceries-completed-body" aria-expanded="'+completedGroceriesOpen+'"><span>Completed <span class="completed-count">'+completed.length+'</span></span><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button><div id="groceries-completed-body" '+(completedGroceriesOpen?'':'hidden')+'>'+completed.map(item=>row(item,true)).join('')+'</div></section>':'')+'</div><aside class="card grocery-side"><h3>Add an item</h3><form id="extra-form" class="grocery-add"><input id="extra" required placeholder="e.g. olive oil" aria-label="Extra item"><button class="go">Add</button></form></aside></div>';
 }else{
 v.innerHTML=intro('Household settings','Customize names and daily nutrition targets. Leave a target blank if you don’t want to track it.','<button class="go" data-add-person>+ Add household member</button>')+'<div class="settings-grid">'+people().map(p=>'<form class="card settings-card" data-settings="'+esc(p.id)+'"><label>Profile name<input name="name" required maxlength="60" value="'+esc(p.name)+'"></label><h3>Daily nutrition targets</h3><div class="goal-grid">'+MACROS.map(({key,label,unit})=>'<label>'+label+' ('+unit+')<input name="'+key+'" type="number" min="0" step="any" placeholder="Not set" value="'+esc(p.targets?.[key]??'')+'"></label>').join('')+'</div><div class="row"><button class="go" type="submit">Save targets</button>'+(people().length>1?'<button type="button" class="danger" data-remove-person="'+esc(p.id)+'">Remove profile</button>':'')+'</div></form>').join('')+'</div><p class="notice">Profiles share the current Supabase login and grocery list. No default nutrition targets are prescribed.</p>'+badgeSettings();
 }
}
// Optional descriptive recipe-card badges, evaluated per serving (not daily targets).
const defaultRecipeBadges={proteinMin:20,fatMax:5,fatNotice:30,saturatedFatNotice:10,sugarNotice:25,addedSugarNotice:15,sodiumNotice:800};
const NUTRIENT_FLAGS=[{key:'fat',pref:'fatNotice',label:'Higher fat',unit:'g'},{key:'saturatedFat',pref:'saturatedFatNotice',label:'Higher saturated fat',unit:'g'},{key:'sugar',pref:'sugarNotice',label:'Higher total sugar',unit:'g'},{key:'addedSugar',pref:'addedSugarNotice',label:'Higher added sugar',unit:'g'},{key:'sodium',pref:'sodiumNotice',label:'Higher sodium',unit:'mg'}];
function recipeBadgePrefs(){
 const p=week.recipeBadges||{};
 return Object.fromEntries(Object.entries(defaultRecipeBadges).map(([key,value])=>[key,Object.hasOwn(p,key)?numberOrNull(p[key]):value]));
}
const NUTRITION_ICONS=[
 {key:'protein',pref:'proteinMin',label:'High protein',unit:'g',path:'<path d="M7 7v10m10-10v10M7 12h10M4 9v6m16-6v6M2 12h2m16 0h2"/>'},
 {key:'fat',pref:'fatMax',label:'Low fat',unit:'g',low:true,path:'<path d="M12 2C9 6 5 10 5 14a7 7 0 0 0 14 0c0-4-4-8-7-12Z"/><path d="M12 10v7m-3-3 3 3 3-3"/>'},
 ...NUTRIENT_FLAGS.map((f,i)=>({...f,path:[
 '<path d="M12 2C9 6 5 10 5 14a7 7 0 0 0 14 0c0-4-4-8-7-12Z"/><path d="M12 17v-7m-3 3 3-3 3 3"/>',
 '<path d="M12 2C9 6 5 10 5 14a7 7 0 0 0 14 0c0-4-4-8-7-12Z"/><path d="M14 11h-2a2 2 0 0 0 0 4h1a2 2 0 0 1 0 4h-3"/>',
 '<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Zm0 9 8-4.5M12 12 4 7.5M12 12v9"/>',
 '<path d="m9 3 7 4-7 4-7-4 7-4Zm-7 4v8l7 4 7-4v-3M9 11v8"/><path d="M19 8v8m-4-4h8"/>',
 '<path d="M8 8h8l3 13H5L8 8Zm0 0V6a4 4 0 0 1 8 0v2M10 4h.01M14 4h.01M12 6h.01"/><path d="M8 15h8"/>'
 ][i]}))
];
function recipeIconMatches(r){
 const n=recipeNutrition(r),p=recipeBadgePrefs();
 return NUTRITION_ICONS.filter(f=>known(p[f.pref])&&known(n[f.key])&&(f.low?n[f.key]<=p[f.pref]:n[f.key]>=p[f.pref]));
}
function nutrientIcon(f,n){
 const label=f.label+' · '+round(n[f.key],f.unit==='mg'?0:1)+' '+f.unit+' per serving';
 return '<button type="button" class="nutrient-icon '+(f.low?'low':f.pref==='proteinMin'?'protein':'notice')+'" data-nutrition-tip="'+esc(label)+'" aria-label="'+esc(label)+'" aria-expanded="false"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" focusable="false" aria-hidden="true">'+f.path+'</svg></button>';
}
function recipeIconRow(r){
 const matches=recipeIconMatches(r),n=recipeNutrition(r);
 return matches.length?'<div class="recipe-icon-row">'+matches.map(f=>nutrientIcon(f,n)).join('')+'</div>':'';
}
// A single floating readout avoids clipping in recipe cards and at screen edges.
let nutritionTip=null,nutritionTipAnchor=null,nutritionTipPinned=false;
function hideNutritionTip(){
 if(nutritionTipAnchor)nutritionTipAnchor.setAttribute('aria-expanded','false');
 if(nutritionTip)nutritionTip.hidden=true;
 nutritionTipAnchor=null;nutritionTipPinned=false;
}
function showNutritionTip(b,pinned=false){
 if(nutritionTipAnchor&&nutritionTipAnchor!==b)hideNutritionTip();
 if(!nutritionTip){
  nutritionTip=document.createElement('div');nutritionTip.id='nutrition-tip';nutritionTip.className='nutrition-tip';nutritionTip.setAttribute('aria-hidden','true');document.body.append(nutritionTip);
 }
 nutritionTipAnchor=b;nutritionTipPinned=pinned;
 nutritionTip.textContent=b.dataset.nutritionTip;nutritionTip.hidden=false;
 b.setAttribute('aria-expanded','true');
 const r=b.getBoundingClientRect(),v=window.visualViewport,vw=v?.width||window.innerWidth,vh=v?.height||window.innerHeight,vx=v?.offsetLeft||0,vy=v?.offsetTop||0;
 const w=nutritionTip.offsetWidth,h=nutritionTip.offsetHeight;
 const left=Math.max(vx+8,Math.min(r.left+(r.width-w)/2,vx+vw-w-8));
 const above=r.top-h-8,below=r.bottom+8;
 nutritionTip.style.left=left+'px';nutritionTip.style.top=Math.max(vy+8,Math.min(above>=vy+8?above:below,vy+vh-h-8))+'px';
}
function toggleNutritionTip(b){
 if(nutritionTipAnchor===b&&nutritionTipPinned)hideNutritionTip();
 else showNutritionTip(b,true);
}
document.addEventListener('pointerover',e=>{
 const b=e.target.closest('[data-nutrition-tip]');
 if(b&&e.pointerType==='mouse'&&!nutritionTipPinned&&nutritionTipAnchor!==b)showNutritionTip(b);
});
document.addEventListener('pointerout',e=>{
 const b=e.target.closest('[data-nutrition-tip]');
 if(b===nutritionTipAnchor&&b&&!nutritionTipPinned&&!b.contains(e.relatedTarget)&&!b.matches(':focus-visible'))hideNutritionTip();
});
document.addEventListener('focusin',e=>{
 const b=e.target.closest('[data-nutrition-tip]');
 if(b&&b.matches(':focus-visible')&&nutritionTipAnchor!==b)showNutritionTip(b);
});
document.addEventListener('focusout',e=>{
 if(nutritionTipAnchor===e.target)hideNutritionTip();
});
document.addEventListener('pointerdown',e=>{
 if(nutritionTipAnchor&&!nutritionTipAnchor.contains(e.target))hideNutritionTip();
});
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&nutritionTipAnchor){hideNutritionTip();e.preventDefault();}
});
document.addEventListener('scroll',()=>{if(nutritionTipAnchor)hideNutritionTip()},true);
function recipeFlags(r){
 const n=recipeNutrition(r),p=recipeBadgePrefs();
 return NUTRIENT_FLAGS.filter(f=>known(p[f.pref])&&known(n[f.key])&&n[f.key]>=p[f.pref]).map(f=>({...f,value:n[f.key]}));
}
function nutritionNotes(r){
 const flags=recipeFlags(r);if(!flags.length)return '';
 return '<div class="recipe-nutrition-notes"><strong>Nutrition notes · per serving</strong><div class="nutrition-note-list">'+flags.map(f=>'<span class="nutrition-note">'+esc(f.label)+' <b>'+round(f.value,f.unit==='mg'?0:1)+' '+f.unit+'</b></span>').join('')+'</div></div>';
}
function recipeNutritionStrip(n){
 return '<div class="macro-strip">'+RECIPE_NUTRIENTS.filter(m=>known(n[m.key])).map(({key,label,unit})=>'<span class="macro-chip"><b>'+round(n[key],unit==='mg'||key==='calories'?0:1)+'</b> '+esc(key==='calories'?unit:label+' '+unit)+'</span>').join('')+'</div>';
}
function badgeSettings(){
 const p=recipeBadgePrefs();
 return '<form class="card settings-card recipe-badge-settings" id="recipe-badge-settings"><h3>Recipe highlights</h3><p class="muted">Show optional icons on recipes that match these per-serving amounts. These are display filters, not nutrition recommendations. Leave a field blank to hide its highlight.</p><div class="goal-grid"><label>High protein (at least g)<input name="proteinMin" type="number" min="0.1" step="any" placeholder="Off" value="'+esc(p.proteinMin??'')+'"></label><label>Low fat (at most g)<input name="fatMax" type="number" min="0" step="any" placeholder="Off" value="'+esc(p.fatMax??'')+'"></label></div><h3>Nutrition notes</h3><p class="muted">Show an informational icon when a known per-serving value meets or exceeds a threshold. Defaults are customizable display preferences, not nutrition goals or judgments of food.</p><div class="goal-grid">'+NUTRIENT_FLAGS.map(f=>'<label>'+esc(f.label.replace('Higher ','').replace(/^./,c=>c.toUpperCase()))+' (at least '+f.unit+')<input name="'+f.pref+'" type="number" min="0.1" step="any" placeholder="Off" value="'+esc(p[f.pref]??'')+'"></label>').join('')+'</div><div class="row"><button class="go" type="submit">Save highlights</button></div></form>';
}
function list(){hideNutritionTip();const found=recipes.filter(r=>(isBakingRecipe(r)===(recipeCollection==='baking'))&&tagSel.every(t=>r.tags.includes(t))&&(!cuisineSel||r.tags.includes(cuisineSel))&&(r.name+' '+r.ingredients+' '+r.tags.join(' ')).toLowerCase().includes(q.toLowerCase()));$('#list').innerHTML=found.map(r=>'<article class="card recipe-card">'+picture(r)+'<div class="recipe-info"><h3>'+esc(r.name)+'</h3><div class="recipe-meta">'+r.servings+' servings'+(r.tags.length?' · '+esc([...r.tags.filter(t=>cuisineTag(t)),...r.tags.filter(t=>!cuisineTag(t)).slice(0,3)].join(' · ')):'')+'</div>'+(MACROS.some(m=>known(recipeNutrition(r)[m.key]))?macroStrip(recipeNutrition(r)):RECIPE_NUTRIENTS.some(m=>known(recipeNutrition(r)[m.key]))?'<small>Additional nutrition available</small>':'<small>Nutrition not added</small>')+recipeIconRow(r)+'<button type="button" class="recipe-plan-add" data-plan-recipe="'+esc(r.id)+'" aria-label="'+esc('Add '+r.name+' to week')+'"><span aria-hidden="true">+</span> Add to week</button><button class="recipe-open" data-view-recipe="'+esc(r.id)+'" aria-label="View recipe: '+esc(r.name+(recipeIconMatches(r).length?' — '+recipeIconMatches(r).map(f=>f.label).join(', '):''))+'"></button></div></article>').join('')||(recipeCollection==='baking'&&!recipes.some(isBakingRecipe)?empty('No desserts or baking recipes yet.','Add a recipe here, or tag an existing recipe Dessert or Baking.'):empty(recipes.some(r=>isBakingRecipe(r)===(recipeCollection==='baking'))?'No matching recipes.':'No everyday recipes yet.',recipes.some(r=>isBakingRecipe(r)===(recipeCollection==='baking'))?'Adjust the search or filters.':'Add a recipe or import one using a link.'))}
function dayCard(d,p){const entries=week.days[d]||[],n=nutritionFor(entries,p.id);return '<section class="day"><div class="day-head"><h3>'+d+'</h3><span class="day-count">'+entries.length+' meals</span></div>'+entries.map((e,i)=>{const r=byId(e.id),nm=recipeNutrition(r),s=qty(e.assignments?.[p.id]),scaled=Object.fromEntries(MACROS.map(({key})=>[key,known(nm[key])?nm[key]*s:null]));return '<div class="meal-entry"><div class="row"><h4>'+esc(r?.name||'Deleted recipe')+'</h4><button data-rm="'+d+'|'+i+'" aria-label="Remove meal">Remove</button></div><small>'+round(totalServings(e),2)+' total servings'+(s?' · '+esc(p.name)+': '+s+' serving(s)':'')+'</small>'+(s?macroStrip(scaled):'')+'<div class="portions">'+people().map(p=>'<label>'+esc(p.name)+'<input data-portion="'+esc(d+'|'+i+'|'+p.id)+'" type="number" min="0" step="0.25" value="'+qty(e.assignments?.[p.id])+'" aria-label="'+esc(p.name+' servings of '+(r?.name||'recipe'))+'"></label>').join('')+'<label>Unassigned<input data-unassigned="'+d+'|'+i+'" type="number" min="0" step="0.25" value="'+qty(e.unassigned)+'" aria-label="Unassigned servings"></label></div></div>'}).join('')+'<div class="day-add"><button type="button" class="meal-add-trigger" data-open-meal-picker="'+d+'" aria-label="'+esc('Add meal for '+p.name+' on '+d)+'"><span aria-hidden="true">+</span> Add meal for '+esc(p.name)+'</button></div><div class="daily-details"><small><b>'+esc(p.name)+' · daily nutrition</b></small>'+macroStrip(n.values,n.missing)+'<small>'+MACROS.filter(m=>known(p.targets?.[m.key])&&p.targets[m.key]>0).map(m=>m.label+' '+(n.missing[m.key]?'≥ ':'')+round(n.values[m.key],1)+'/'+p.targets[m.key]+' '+m.unit).join(' · ')+'</small></div></section>'}

// Both planning shortcuts use the same entry structure and persistence as the weekly plan.
function addPlannedRecipe(day,id,personId){
 const r=byId(id),p=people().find(p=>p.id===personId);
 if(!DAYS.includes(day)||!r||!p)return false;
 const entry={id,assignments:{[personId]:1},unassigned:0,servings:1};
 (week.days[day]??=[]).push(entry);saveWeek();
 const message=r.name+' added to '+day+' for '+p.name+'.';
 chain.then(()=>{if(!saveFailed)showMealAdded(message)});
 return true;
}
let mealAddedTimer;
function showMealAdded(message){
 let note=$('#meal-added');
 if(!note){note=document.createElement('div');note.id='meal-added';note.className='meal-added';note.setAttribute('role','status');document.body.append(note);}
 note.textContent=message;note.hidden=false;
 clearTimeout(mealAddedTimer);mealAddedTimer=setTimeout(()=>{note.hidden=true},4000);
}
const MEAL_PICKER_FILTERS=[['all','All'],['Breakfast','Breakfast'],['Lunch','Lunch'],['Dinner','Dinner'],['Snack','Snacks'],['baking','Desserts & Baking']];
function mealPickerResults(items,query,filter){
 const words=query.trim().toLowerCase().split(/\s+/).filter(Boolean);
 return items.filter(r=>(filter==='all'||(filter==='baking'?isBakingRecipe(r):r.tags.includes(filter)))&&words.every(w=>(r.name+' '+r.tags.join(' ')+' '+r.ingredients).toLowerCase().includes(w)))
 .sort((a,b)=>{
  const rank=r=>!words.length?0:words.every(w=>r.name.toLowerCase().includes(w))?0:words.every(w=>(r.name+' '+r.tags.join(' ')).toLowerCase().includes(w))?1:2;
  return rank(a)-rank(b)||a.name.localeCompare(b.name);
 });
}
function pickerThumb(r){
 const src=safeUrl(urls[r.photos[0]])||safeUrl(r.imageUrl);
 return src?'<img class="picker-thumb" src="'+esc(src)+'" alt="" loading="lazy" referrerpolicy="no-referrer">':'<span class="picker-thumb picker-placeholder" aria-hidden="true">✳</span>';
}
function pickerNutrition(r){
 const n=recipeNutrition(r);
 const parts=MACROS.filter(m=>m.key!=='fiber'&&known(n[m.key])).map(m=>round(n[m.key],m.key==='calories'?0:1)+' '+(m.key==='calories'?'kcal':m.unit+' '+m.label.toLowerCase()));
 return parts.length?parts.join(' · '):'Nutrition not added';
}
function openMealPicker(day){
 if(!DAYS.includes(day))return;
 const d=$('#dlg'),p=person(),personId=p.id;let filter='all',limit=40;
 d.innerHTML='<section class="meal-picker"><div class="meal-picker-controls"><div class="dialog-heading"><h2 id="dialog-title">Add meal · '+day+'</h2><button id="picker-close" type="button" aria-label="Close recipe picker">×</button></div><p class="picker-context">For '+esc(p.name)+' · 1 serving</p><div class="picker-search"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m16 16 4 4"/></svg><input id="picker-query" type="search" placeholder="Search recipes, ingredients or tags" aria-label="Search recipes, ingredients or tags" autocomplete="off"></div><div class="picker-filters" aria-label="Filter recipes">'+MEAL_PICKER_FILTERS.map(([id,label])=>'<button type="button" data-picker-filter="'+id+'" aria-pressed="'+(filter===id)+'" class="'+(filter===id?'on':'')+'">'+label+'</button>').join('')+'</div><small class="picker-count" id="picker-count" role="status"></small></div><div id="picker-results" class="picker-results"></div></section>';
 const query=$('#picker-query'),results=$('#picker-results'),count=$('#picker-count'),filters=d.querySelector('.picker-filters');
 function draw(){
  const found=mealPickerResults(recipes,query.value,filter),visible=found.slice(0,limit);
  count.textContent=found.length+' recipe'+(found.length===1?'':'s');
  results.innerHTML=visible.map(r=>'<button class="picker-recipe" type="button" data-picker-add="'+esc(r.id)+'">'+pickerThumb(r)+'<span class="picker-recipe-info"><strong>'+esc(r.name)+'</strong>'+(r.tags.length?'<small>'+esc(r.tags.slice(0,3).join(' · '))+'</small>':'')+'<small>'+esc(pickerNutrition(r))+'</small></span><span class="picker-add" aria-hidden="true">+</span></button>').join('')+(found.length>limit?'<button class="picker-more" type="button" data-picker-more>Show more recipes ('+(found.length-limit)+' remaining)</button>':'')+(!found.length?'<p class="picker-empty">'+(recipes.length?'No matching recipes. Try another search or filter.':'Your recipe box is empty. Add a recipe first.')+'</p>':'');
 }
 function reset(){limit=40;draw();d.scrollTop=0}
 query.oninput=reset;
 filters.onclick=e=>{const b=e.target.closest('[data-picker-filter]');if(!b)return;filter=b.dataset.pickerFilter;for(const button of filters.querySelectorAll('button')){const on=button===b;button.classList.toggle('on',on);button.setAttribute('aria-pressed',String(on))}reset()};
 results.onclick=e=>{const b=e.target.closest('button');if(!b)return;if('pickerMore'in b.dataset){const before=limit;limit+=40;draw();results.querySelectorAll('[data-picker-add]')[before]?.focus({preventScroll:true});return}if(!b.dataset.pickerAdd)return;const id=b.dataset.pickerAdd;if(!byId(id)||!people().some(p=>p.id===personId))return;d.close();if(addPlannedRecipe(day,id,personId)){const trigger=document.querySelector('[data-open-meal-picker="'+day+'"]');trigger?.focus({preventScroll:true});trigger?.scrollIntoView({block:'nearest'})}};
 $('#picker-close').onclick=()=>d.close();d.oncancel=null;draw();d.showModal();d.scrollTop=0;
 if(window.matchMedia('(pointer:fine)').matches)query.focus();
 else $('#picker-close').focus({preventScroll:true});
}
function openRecipeDayPicker(id){
 const r=byId(id);if(!r)return;const d=$('#dlg');let selectedPerson=person().id;
 d.innerHTML='<section class="meal-day-picker"><div class="dialog-heading"><h2 id="dialog-title">Add to your week</h2><button id="day-picker-close" type="button" aria-label="Close day picker">×</button></div><div class="day-picker-recipe">'+pickerThumb(r)+'<div><strong>'+esc(r.name)+'</strong><small>'+esc(pickerNutrition(r))+' · per serving</small></div></div><h3>Who is it for?</h3><div class="day-picker-people" aria-label="Household member">'+people().map(p=>'<button type="button" data-picker-person="'+esc(p.id)+'" class="'+(p.id===selectedPerson?'on':'')+'" aria-pressed="'+(p.id===selectedPerson)+'">'+esc(p.name)+'</button>').join('')+'</div><h3>Choose a day</h3><div class="day-picker-days">'+DAYS.map(day=>'<button type="button" data-picker-day="'+day+'"><span>'+day+'</span><span aria-hidden="true">+</span></button>').join('')+'</div><p class="picker-context">Adds 1 serving. Edit portions for each person in My Week.</p></section>';
 const members=d.querySelector('.day-picker-people'),days=d.querySelector('.day-picker-days');
 members.onclick=e=>{const b=e.target.closest('[data-picker-person]');if(!b)return;selectedPerson=b.dataset.pickerPerson;for(const button of members.querySelectorAll('button')){const on=button===b;button.classList.toggle('on',on);button.setAttribute('aria-pressed',String(on))}};
 days.onclick=e=>{const b=e.target.closest('[data-picker-day]');if(!b)return;const day=b.dataset.pickerDay;if(!byId(id)||!people().some(p=>p.id===selectedPerson))return;d.close();if(addPlannedRecipe(day,id,selectedPerson))Array.from(document.querySelectorAll('[data-plan-recipe]')).find(b=>b.dataset.planRecipe===id)?.focus({preventScroll:true})};
 $('#day-picker-close').onclick=()=>d.close();d.oncancel=null;d.showModal();d.scrollTop=0;
}

function viewRecipe(id){
 const r=byId(id);if(!r)return;const d=$('#dlg'),n=recipeNutrition(r),src=safeUrl(r.sourceUrl),photos=[...new Set([...r.photos.map(p=>safeUrl(urls[p])),safeUrl(r.imageUrl)].filter(Boolean))];
 const times=[['Prep',r.prepTime],['Cook',r.cookTime],['Total',r.totalTime]].filter(([,v])=>v);
 const ingredients=r.ingredients.split('\n').map(t=>t.trim()).filter(Boolean);
 d.innerHTML='<article class="recipe-view"><div class="dialog-heading"><h2 id="dialog-title">'+esc(r.name)+'</h2><button type="button" id="view-close" aria-label="Close recipe" autofocus>×</button></div><div class="recipe-view-meta"><span>'+r.servings+' serving'+(r.servings===1?'':'s')+'</span>'+times.map(([label,t])=>'<span><b>'+label+':</b> '+esc(t)+'</span>').join('')+'</div>'+(r.tags.length?'<div class="recipe-view-tags">'+r.tags.map(t=>'<span>'+esc(t)+'</span>').join('')+'</div>':'')+(photos.length?'<div class="recipe-view-photos">'+photos.map((url,i)=>'<img src="'+esc(url)+'" alt="'+esc(r.name)+(photos.length>1?' — photo '+(i+1):'')+'" loading="lazy" referrerpolicy="no-referrer">').join('')+'</div>':'')+'<div class="recipe-view-actions"><button type="button" id="view-edit">Edit recipe</button><button type="button" id="view-share">Share recipe</button>'+(src?'<a href="'+esc(src)+'" target="_blank" rel="noopener noreferrer">Original recipe ↗</a>':'')+'</div><section class="recipe-view-section"><h3>Nutrition per serving</h3>'+(RECIPE_NUTRIENTS.some(m=>known(n[m.key]))?recipeNutritionStrip(n):'<p class="muted">Nutrition not added.</p>')+nutritionNotes(r)+'</section><section class="recipe-view-section"><h3>Ingredients</h3>'+(ingredients.length?'<ul class="recipe-ingredients">'+ingredients.map(t=>'<li>'+esc(t)+'</li>').join('')+'</ul>':'<p class="muted">No ingredients added.</p>')+'</section><section class="recipe-view-section"><h3>Instructions</h3>'+(r.steps.trim()?'<div class="recipe-view-text">'+esc(r.steps)+'</div>':'<p class="muted">No instructions added.</p>')+'</section>'+(r.prep.trim()?'<section class="recipe-view-section"><h3>Prep ahead</h3><div class="recipe-view-text">'+esc(r.prep)+'</div></section>':'')+'</article>';
 d.oncancel=null;$('#view-close').onclick=()=>d.close();$('#view-edit').onclick=()=>{d.close();edit(id)};$('#view-share').onclick=()=>{d.close();shareRecipe(id)};d.showModal();
}
function edit(id,importFirst=false,sharedRecipe=null,defaultTag=null,requireBakingTag=false){
 const original=byId(id),r=original||normalizeRecipe(sharedRecipe||{servings:4,tags:defaultTag?[defaultTag]:[]}),d=$('#dlg');
 let photos=[...r.photos],busy=0,armed=false,rows=Array.isArray(r.nutritionRows)?structuredClone(r.nutritionRows):[],mode='serving',importedImage=safeUrl(r.imageUrl),nutritionSource=r.nutritionSource||'manual';
 const initial=recipeNutrition(r);
 const area=(name,label,count,placeholder='')=>'<label>'+label+'<textarea name="'+name+'" rows="'+count+'" placeholder="'+esc(placeholder)+'">'+esc(r[name])+'</textarea></label>';
 d.innerHTML='<form id="recipe-form"><div class="dialog-heading"><h2 id="dialog-title">'+(id?'Edit recipe':sharedRecipe?'Review shared recipe':'Add recipe')+'</h2><button type="button" id="close" aria-label="Close">×</button></div><section class="import-panel"><h3>Import from a recipe link</h3><div class="row"><input id="recipe-url" name="sourceUrl" type="url" placeholder="https://…" value="'+esc(safeUrl(r.sourceUrl))+'" aria-label="Recipe source URL"><button type="button" id="import-url">Import</button></div><small id="import-status">We’ll read the recipe card when the site provides one. Review imported values before saving.</small></section><label>Recipe name<input name="name" required maxlength="300" value="'+esc(r.name)+'"></label><div class="form-grid"><label>Servings<input name="servings" type="number" min="0.25" step="any" required value="'+r.servings+'"></label><label>Prep time<input name="prepTime" placeholder="e.g. 15 min" value="'+esc(r.prepTime||'')+'"></label><label>Cook time<input name="cookTime" placeholder="e.g. 30 min" value="'+esc(r.cookTime||'')+'"></label><label>Total time<input name="totalTime" placeholder="e.g. 45 min" value="'+esc(r.totalTime||'')+'"></label></div><div class="row thumbs" id="th"></div><label>Add your own photos<input type="file" accept="image/*" multiple id="file"></label>'+area('ingredients','Ingredients (one per line)',6,'200 g chicken breast\n1 cup rice')+area('steps','Instructions',6)+area('prep','Prep ahead',2)+'<section class="nutrition-panel"><h3>Recipe nutrition</h3><p class="muted">Enter nutrition from a recipe card or label, divide whole-recipe totals by servings, or calculate from weighed ingredients.</p><label>Values entered are for <select id="nutrition-mode"><option value="serving">One serving</option><option value="total">The entire recipe</option></select></label><div class="goal-grid" id="nutrition-fields">'+RECIPE_NUTRIENTS.map(({key,label,unit})=>'<label>'+label+' ('+unit+')<input type="number" min="0" step="any" name="'+key+'" placeholder="Unknown" value="'+esc(initial[key]??'')+'"></label>').join('')+'</div><div id="nutrition-preview" class="muted"></div><details class="calc" id="calc"><summary><b>Calculate from ingredients</b></summary><p class="muted">Generate rows from the ingredient list. Add the weight in grams and nutrition per 100 g from a label, or choose an approximate common food. Unfilled values remain unknown.</p><button type="button" id="make-rows">Create ingredient rows</button> <button type="button" id="add-row">Add row</button><div id="calc-rows" class="calc-table"></div><button type="button" class="go" id="use-calc">Calculate & use per-serving values</button><div id="calc-msg" class="message" role="status"></div></details></section><h3>Cuisine</h3><p class="muted">Select one or more cuisines, or add your own under Other tags.</p><div class="row">'+CUISINES.map(t=>'<label style="margin:0"><input type="checkbox" name="tag" value="'+esc(t)+'" '+(r.tags.includes(t)?'checked':'')+'> '+esc(t)+'</label>').join('')+'</div><h3>Recipe tags</h3>'+(requireBakingTag?'<p class="muted">Choose Dessert or Baking to include this recipe in the collection.</p>':'')+'<div class="row">'+TAGS.map((t,i)=>'<label style="margin:0"><input type="checkbox" name="tag" value="'+esc(t)+'" '+(r.tags.includes(t)?'checked':'')+'> '+esc(t)+'</label>').join('')+'</div><label>Other tags, separated by commas<input name="custom" value="'+esc(r.tags.filter(t=>!TAGS.includes(t)&&!cuisineTag(t)).join(', '))+'"></label><div id="msg" class="message" role="status"></div><div class="row"><button class="go" type="submit" id="save-recipe">Save recipe</button><button type="button" id="cancel">Cancel</button>'+(id?'<button type="button" class="danger" id="del">Delete recipe</button>':'')+'</div></form>';
 const f=$('#recipe-form'),E=n=>f.elements.namedItem(n),status=$('#msg'),preview=$('#nutrition-preview');
 const getValues=()=>Object.fromEntries(RECIPE_NUTRIENTS.map(({key})=>[key,numberOrNull(E(key).value)]));
 const servingValues=()=>mode==='total'?fromRecipeTotal(getValues(),qty(E('servings').value)):getValues();
 const setValues=v=>RECIPE_NUTRIENTS.forEach(({key})=>E(key).value=v[key]??'');
 function updatePreview(){const n=servingValues();preview.innerHTML='<b>Per serving</b>'+recipeNutritionStrip(n);}
 function thumbs(){const html=photos.map((p,i)=>'<div><a target="_blank" rel="noopener" href="'+esc(safeUrl(urls[p]))+'"><img src="'+esc(safeUrl(urls[p]))+'" alt="Recipe photo"></a><button type="button" data-unphoto="'+i+'">Remove</button></div>').join('');$('#th').innerHTML=html+(importedImage?'<div><img class="photo-preview" src="'+esc(importedImage)+'" alt="Imported recipe photo" referrerpolicy="no-referrer"><button type="button" id="remove-image">Remove imported image</button></div>':'')}
 thumbs();$('#th').onclick=e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.unphoto!==undefined)photos.splice(+b.dataset.unphoto,1);else if(b.id==='remove-image')importedImage='';thumbs()};
 $('#file').onchange=async e=>{busy++;status.textContent='Uploading photos…';try{for(const file of e.target.files){const img=await createImageBitmap(file),scale=Math.min(1,1400/Math.max(img.width,img.height)),c=document.createElement('canvas');c.width=Math.max(1,Math.round(img.width*scale));c.height=Math.max(1,Math.round(img.height*scale));c.getContext('2d').drawImage(img,0,0,c.width,c.height);img.close();const blob=await new Promise(resolve=>c.toBlob(resolve,'image/jpeg',.82));if(!blob)throw Error('Image conversion failed');photos.push(await assets.upload(blob));thumbs()}status.textContent='Photos added. Save the recipe to keep them.'}catch{status.textContent='Photo upload failed. Try a JPG or PNG.'}finally{busy--;e.target.value=''}};
 function calculatorRows(){return rows.map(row=>({desc:String(row.desc??''),grams:numberOrNull(row.grams),values:{...blankRecipeNutrition(),...row.values},food:row.food??'',skip:!!row.skip}))}
 function drawRows(){rows=calculatorRows();$('#calc-rows').innerHTML=rows.map((row,i)=>'<div class="calc-row"><div class="calc-desc"><span>'+esc(row.desc||'Ingredient '+(i+1))+'</span><button type="button" data-calc-remove="'+i+'">Remove</button></div><label>Ingredient<input data-calc-desc="'+i+'" value="'+esc(row.desc)+'"></label><div class="goal-grid"><label>Food reference<select data-calc-food="'+i+'"><option value="">Custom / food label</option>'+FOODS.map((food,j)=>'<option value="'+j+'" '+(String(j)===String(row.food)?'selected':'')+'>'+esc(food[0])+'</option>').join('')+'</select></label><label>Weight (g)<input type="number" min="0" step="any" data-calc-grams="'+i+'" value="'+esc(row.grams??'')+'"></label>'+RECIPE_NUTRIENTS.map(({key,label,unit})=>'<label>'+label+' / 100 g ('+unit+')<input type="number" min="0" step="any" data-calc-value="'+i+'|'+key+'" value="'+esc(row.values[key]??'')+'"></label>').join('')+'</div><label><input type="checkbox" data-calc-skip="'+i+'" '+(row.skip?'checked':'')+'> Exclude from calculation (only if appropriate)</label></div>').join('')}
 drawRows();
 $('#make-rows').onclick=()=>{if(rows.length&&!confirm('Replace the existing ingredient calculator rows?'))return;rows=E('ingredients').value.split('\n').map(l=>l.trim()).filter(Boolean).map(desc=>({desc,grams:ingredientGrams(desc),values:blankRecipeNutrition()}));drawRows()};
 $('#add-row').onclick=()=>{rows.push({desc:'',grams:null,values:blankRecipeNutrition()});drawRows()};
 $('#calc-rows').addEventListener('input',e=>{const x=e.target.dataset,v=e.target.value;if(x.calcDesc!==undefined)rows[+x.calcDesc].desc=v;if(x.calcGrams!==undefined)rows[+x.calcGrams].grams=numberOrNull(v);if(x.calcValue){const[i,k]=x.calcValue.split('|');rows[+i].values[k]=numberOrNull(v)}});
 $('#calc-rows').addEventListener('change',e=>{const x=e.target.dataset;if(x.calcFood!==undefined){const row=rows[+x.calcFood],v=e.target.value;row.food=v;if(v!==''){row.values={...blankRecipeNutrition(),...Object.fromEntries(MACROS.map((m,j)=>[m.key,FOODS[+v][j+1]]))}}drawRows()}if(x.calcSkip!==undefined)rows[+x.calcSkip].skip=e.target.checked});
 $('#calc-rows').onclick=e=>{const b=e.target.closest('[data-calc-remove]');if(b){rows.splice(+b.dataset.calcRemove,1);drawRows()}};
 $('#use-calc').onclick=()=>{if(!rows.length){$('#calc-msg').textContent='Create ingredient rows first.';return}const result=sumIngredientRows(rows,qty(E('servings').value));if(!RECIPE_NUTRIENTS.some(m=>known(result.perServing[m.key]))){$('#calc-msg').textContent='No complete nutrient totals yet. Fill in each included ingredient’s weight and nutrition.';return}mode='serving';$('#nutrition-mode').value=mode;setValues(result.perServing);nutritionSource='ingredient estimate';updatePreview();const incomplete=RECIPE_NUTRIENTS.filter(m=>result.missing[m.key]>0).map(m=>m.label);$('#calc-msg').textContent=incomplete.length?'Calculated available totals. Still unknown: '+incomplete.join(', ')+'.':'Calculated per-serving estimates. Review before saving.'};
 $('#nutrition-mode').onchange=e=>{const n=servingValues();mode=e.target.value;const servings=qty(E('servings').value);setValues(mode==='total'?Object.fromEntries(RECIPE_NUTRIENTS.map(m=>[m.key,known(n[m.key])?round(n[m.key]*servings,4):null])):n);updatePreview()};
 f.addEventListener('input',e=>{if(RECIPE_NUTRIENTS.some(m=>m.key===e.target.name)){nutritionSource='manual';updatePreview()}if(e.target.name==='servings'){if(nutritionSource==='ingredient estimate'&&rows.length){const res=sumIngredientRows(rows,qty(E('servings').value));const n=mode==='serving'?res.perServing:res.total;setValues(n)}updatePreview()}});
 updatePreview();
 $('#import-url').onclick=async()=>{const url=safeUrl(E('sourceUrl').value),s=$('#import-status'),b=$('#import-url');if(!url){s.textContent='Enter a valid public http or https recipe URL.';return}if(E('name').value.trim()&&!confirm('Importing will replace available recipe details and nutrition. Continue?'))return;busy++;b.disabled=true;s.textContent='Reading the recipe card…';try{const response=await fetch('/api/recipe',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+await tokenForImport()},body:JSON.stringify({url})});const data=await response.json();if(!response.ok)throw Error(data.error||'Import failed');for(const key of ['name','ingredients','steps','prepTime','cookTime','totalTime'])if(data[key])E(key).value=data[key];if(data.servings)E('servings').value=data.servings;E('sourceUrl').value=data.sourceUrl||url;importedImage=safeUrl(data.imageUrl);thumbs();mode='serving';$('#nutrition-mode').value=mode;setValues(data.nutrition||blankRecipeNutrition());nutritionSource='recipe card (verify per serving)';rows=[];drawRows();updatePreview();s.textContent='Imported. '+(data.servings?'':'Confirm the serving count. ')+'Check ingredients, instructions, and whether the nutrition is per serving.'}catch(err){s.textContent='Could not import this page: '+err.message+' You can paste the ingredients and instructions manually.'}finally{busy--;b.disabled=false}};
 const close=()=>{if(!busy)d.close();else status.textContent='Please wait for the current operation.'};
 $('#close').onclick=close;$('#cancel').onclick=close;d.oncancel=e=>{if(busy)e.preventDefault()};
 if(id)$('#del').onclick=async e=>{if(!armed){armed=true;e.target.textContent='Confirm delete';return}try{busy++;await db.remove(id);recipes=recipes.filter(x=>x.id!==id);d.close();render()}catch{status.textContent='Could not delete recipe.'}finally{busy--}};
 f.onsubmit=async e=>{e.preventDefault();if(busy){status.textContent='Wait for the current operation to finish.';return}const name=E('name').value.trim();if(!name){status.textContent='Enter a recipe name.';return}const rec={...r,name,servings:qty(E('servings').value),ingredients:E('ingredients').value,steps:E('steps').value,prep:E('prep').value,prepTime:E('prepTime').value,cookTime:E('cookTime').value,totalTime:E('totalTime').value,sourceUrl:safeUrl(E('sourceUrl').value),imageUrl:importedImage,photos,tags:normalizeTags([...new FormData(f).getAll('tag'),...E('custom').value.split(',').map(t=>t.trim()).filter(Boolean)]),nutrition:servingValues(),nutritionSource,nutritionRows:calculatorRows()};
 if(requireBakingTag&&!rec.tags.some(t=>BAKING_TAGS.includes(t))){status.textContent='Select Dessert or Baking under Recipe tags to save this recipe in the collection.';return}const rid=id||'r'+uidText();delete rec.id;for(const {key} of RECIPE_NUTRIENTS)delete rec[key];busy++;$('#save-recipe').disabled=true;status.textContent='Saving…';try{await db.set(rid,rec);recipes=recipes.filter(x=>x.id!==rid).concat({...rec,id:rid}).sort((a,b)=>a.name.localeCompare(b.name));d.close();render()}catch{status.textContent='The recipe did not save. Please try again.'}finally{busy--;$('#save-recipe').disabled=false}};
 d.showModal();if(importFirst)E('sourceUrl').focus()
}
document.addEventListener('click',e=>{const b=e.target.closest('main button');if(!b||!ready)return;const x=b.dataset;
 if('nutritionTip'in x){toggleNutritionTip(b);return}
 else if(x.tab){if(tab!==x.tab)completedGroceriesOpen=false;tab=x.tab;render()}
 else if(x.viewRecipe)viewRecipe(x.viewRecipe);
 else if(x.openMealPicker)openMealPicker(x.openMealPicker);
 else if(x.planRecipe)openRecipeDayPicker(x.planRecipe);
 else if('edit'in x)edit(x.edit,false,null,x.defaultTag||null,!x.edit&&recipeCollection==='baking');
 else if('import'in x)edit('',true,null,null,recipeCollection==='baking');
 else if(x.collection){recipeCollection=x.collection==='baking'?'baking':'all';tagSel=[];cuisineSel='';q='';render()}
 else if('receive'in x)receiveRecipe();
 else if(x.share)shareRecipe(x.share);
 else if(x.tag){tagSel=tagSel.includes(x.tag)?tagSel.filter(t=>t!==x.tag):[...tagSel,x.tag];render()}
 else if('toggleCompleted'in x){completedGroceriesOpen=!completedGroceriesOpen;const body=$('#groceries-completed-body');if(body)body.hidden=!completedGroceriesOpen;b.setAttribute('aria-expanded',String(completedGroceriesOpen))}
 else if('toggleNutrition'in x){weeklyNutritionOpen=!weeklyNutritionOpen;try{localStorage.setItem('pantry-week:nutrition-expanded',String(weeklyNutritionOpen))}catch{}const body=$('#weekly-nutrition-body');if(body)body.hidden=!weeklyNutritionOpen;b.setAttribute('aria-expanded',String(weeklyNutritionOpen));b.textContent=weeklyNutritionOpen?'Hide totals ▴':'Show totals ▾'}
 else if(x.profile){activePerson=x.profile;render()}
 else if(x.rm){const[d,i]=x.rm.split('|');week.days[d].splice(+i,1);saveWeek()}
 else if('clear'in x&&confirm('Clear this week’s meals and grocery checklist? Household profiles and recipes will stay.')){week={...week,days:Object.fromEntries(DAYS.map(d=>[d,[]])),checked:[],extra:[]};saveWeek()}
 else if('removeExtra'in x){week.extra.splice(+x.removeExtra,1);saveWeek()}
 else if('addPerson'in x){week.household.push({id:uidText(),name:'New member',targets:blankMacros()});saveWeek()}
 else if(x.removePerson&&people().length>1&&confirm('Remove this profile? Their existing servings will move to Unassigned, so the grocery list will not change.')){for(const entry of DAYS.flatMap(d=>week.days[d]||[])){entry.unassigned=qty(entry.unassigned)+qty(entry.assignments?.[x.removePerson]);delete entry.assignments[x.removePerson];syncServings(entry)}week.household=people().filter(p=>p.id!==x.removePerson);if(activePerson===x.removePerson)activePerson=people()[0].id;saveWeek()}
});
document.addEventListener('input',e=>{if(e.target.id==='q'){q=e.target.value;list()}});
document.addEventListener('change',e=>{if(!ready)return;const x=e.target.dataset,v=e.target.value;
 if(e.target.id==='cuisine-filter'){cuisineSel=v;list()}
 else if(x.portion){const[d,i,p]=x.portion.split('|'),entry=week.days[d][+i],old=qty(entry.assignments[p]),val=qty(v);
 // Allocate existing unassigned portions first when increasing a person's portion.
 if(val>old)entry.unassigned=Math.max(0,qty(entry.unassigned)-(val-old));entry.assignments[p]=val;syncServings(entry);saveWeek()}
 else if(x.unassigned){const[d,i]=x.unassigned.split('|'),entry=week.days[d][+i];entry.unassigned=qty(v);syncServings(entry);saveWeek()}
 else if(x.check){const marking=e.target.checked;if(marking)completedGroceriesOpen=false;week.checked=marking?[...new Set([...week.checked,x.check])]:week.checked.filter(k=>k!==x.check);saveWeek()}
});
document.addEventListener('submit',e=>{if(!ready)return;const f=e.target;if(f.id==='extra-form'){e.preventDefault();const item=$('#extra').value.trim();if(item){week.extra.push(item);saveWeek()}}else if(f.id==='recipe-badge-settings'){e.preventDefault();const fd=new FormData(f),p=numberOrNull(fd.get('proteinMin')),fat=numberOrNull(fd.get('fatMax'));week.recipeBadges={proteinMin:p!==null&&p>0?p:null,fatMax:fat,...Object.fromEntries(NUTRIENT_FLAGS.map(f=>{const v=numberOrNull(fd.get(f.pref));return [f.pref,v!==null&&v>0?v:null]}))};saveWeek()}else if(f.dataset.settings){e.preventDefault();const p=people().find(p=>p.id===f.dataset.settings),fd=new FormData(f),name=String(fd.get('name')).trim();if(!p||!name)return;p.name=name;p.targets=Object.fromEntries(MACROS.map(m=>[m.key,numberOrNull(fd.get(m.key))]));saveWeek()}});
(async()=>{
 if(!window.supabase){say('Could not load Supabase. Check your connection and reload.');return}
 const authLink=new URLSearchParams(location.hash.slice(1));
 let pendingShare='';if(authLink.has('recipe')){pendingShare=authLink.get('recipe')||'';history.replaceState(null,'',location.pathname+location.search);}
 const passwordLink=['invite','recovery'].includes(authLink.get('type'))&&authLink.has('access_token');
 const linkError=authLink.get('error_description');
 const sb=window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY);tokenForImport=async()=>{const {data,error}=await sb.auth.getSession();if(error||!data.session?.access_token)throw Error('Please sign in again.');return data.session.access_token};const ok=r=>{if(r.error)throw r.error;return r.data};let uid,loading=false;
 async function sign(paths){const unique=[...new Set(paths.filter(Boolean))];if(!unique.length)return;try{const items=ok(await sb.storage.from('photos').createSignedUrls(unique,86400));for(const s of items||[])if(s.signedUrl)urls[s.path]=s.signedUrl}catch{ /* Recipe content remains usable even if a photo is unavailable. */}}
 async function load(){if(loading||saving||saveFailed)return;loading=true;try{await chain;const rows=ok(await sb.from('pantry').select('id,data').eq('user_id',uid));if(saving||saveFailed)return;recipes=rows.filter(x=>x.id!=='week'&&x.data&&typeof x.data.name==='string').map(x=>normalizeRecipe({...x.data,id:x.id})).sort((a,b)=>a.name.localeCompare(b.name));week=normalizeWeek(rows.find(x=>x.id==='week')?.data);await sign(recipes.flatMap(r=>r.photos));ready=true;say('');render()}catch(err){say('Could not load your data. Check your Supabase project and reload.')}finally{loading=false}}
 db={set:async(id,data)=>ok(await sb.from('pantry').upsert({user_id:uid,id,data})),remove:async id=>ok(await sb.from('pantry').delete().eq('user_id',uid).eq('id',id))};
 assets={upload:async blob=>{const path=uid+'/'+uidText()+'.jpg';ok(await sb.storage.from('photos').upload(path,blob,{contentType:'image/jpeg'}));await sign([path]);return path}};
 async function start(user){uid=user.id;$('#out').hidden=false;say('Loading your recipes…');await load();if(ready&&pendingShare){const code=pendingShare;pendingShare='';try{edit('',false,decodeShare(code))}catch(err){say(err.message)}}document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!$('#dlg').open)load()})}
 $('#out').onclick=async()=>{await chain;if(saveFailed&&!confirm('Some changes were not saved. Sign out anyway?'))return;await sb.auth.signOut();location.reload()};
 function passwordSetup(session){
  $('#out').hidden=false;$('#nav').hidden=true;
  say('');$('#view').innerHTML='<form id="login" class="card"><h2>Set your password</h2><p class="muted">Create a password for your Pantry Week account ('+esc(session.user.email||'')+').</p><label>New password<input name="password" type="password" autocomplete="new-password" minlength="8" required></label><label>Confirm password<input name="confirm" type="password" autocomplete="new-password" minlength="8" required></label><button class="go" type="submit">Set password</button></form>';
  $('#login').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target),password=String(f.get('password'));if(password!==f.get('confirm')){say('Passwords do not match.');return}const button=e.target.querySelector('button');button.disabled=true;say('Saving password…');try{const {data,error}=await sb.auth.updateUser({password});if(error)throw error;history.replaceState(null,'',location.pathname+location.search);await start(data.user)}catch(err){say('Could not set your password: '+err.message);button.disabled=false}};
 }
 function loginScreen(message=''){
  say(message);$('#view').innerHTML='<form id="login" class="card"><label>Email<input name="email" type="email" autocomplete="username" required></label><label>Password<input name="password" type="password" autocomplete="current-password" required></label><button class="go" type="submit">Sign in</button><button type="button" id="forgot-password">Forgot or need to set your password?</button></form>';
  $('#login').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);say('Signing in…');const {data,error}=await sb.auth.signInWithPassword({email:f.get('email'),password:f.get('password')});if(error)say('Sign-in failed: '+error.message);else{$('#view').innerHTML='';start(data.user)}};
  $('#forgot-password').onclick=async e=>{const field=$('#login').elements.namedItem('email');if(!field.reportValidity())return;const button=e.target;button.disabled=true;try{const {error}=await sb.auth.resetPasswordForEmail(field.value.trim(),{redirectTo:location.origin+'/'});if(error)throw error;say('If this email has an account, a password setup link will arrive shortly. Check your spam folder too.')}catch(err){say('Could not request a password link. Please try again later.')}finally{button.disabled=false}};
 }
 try{const {data:{session},error}=await sb.auth.getSession();if(error)throw error;if(passwordLink&&session&&session.access_token===authLink.get('access_token'))return passwordSetup(session);if(session)return start(session.user);loginScreen(linkError?'The invitation or password link is invalid or expired. Request a new one.':'')}catch{loginScreen('Could not verify your sign-in link. Request a new password link or sign in.')}
})();
