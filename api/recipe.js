// Vercel Node serverless API: fetch a public webpage and extract schema.org Recipe JSON-LD.
// It never returns the raw page, forwards credentials to recipe sites, or follows unvalidated redirects.
const http=require('node:http'),https=require('node:https'),dns=require('node:dns').promises;
const {isIPv4}=require('node:net');
const {SUPABASE_URL,SUPABASE_KEY}=require('../config.js');

const LIMIT=3*1024*1024;
function validPublicIPv4(ip){
 if(!isIPv4(ip))return false;
 const [a,b,c]=ip.split('.').map(Number);
 return !(a===0||a===10||a===127||a>=224||a===169&&b===254||a===172&&b>=16&&b<=31||a===192&&b===168||a===100&&b>=64&&b<=127||a===198&&(b===18||b===19)||a===192&&b===0||a===192&&b===88&&c===99||a===198&&b===51&&c===100||a===203&&b===0&&c===113);
}
function validatedUrl(raw){
 const u=new URL(raw);
 if(!['http:','https:'].includes(u.protocol)||u.username||u.password||(u.port&&u.port!==(u.protocol==='https:'?'443':'80'))||u.hostname.length>253||u.hostname.endsWith('.'))throw Error('Only ordinary public recipe URLs are supported.');
 if(u.hostname==='localhost'||u.hostname.endsWith('.localhost')||u.hostname.endsWith('.local')||u.hostname.endsWith('.internal')||u.hostname.includes(':'))throw Error('Private or local addresses are not supported.');
 return u;
}
async function fetchPublic(raw,deadline,redirects=0){
 if(redirects>4||Date.now()>=deadline)throw Error('Too many redirects or page took too long.');
 const u=validatedUrl(raw);
 const records=isIPv4(u.hostname)?[u.hostname]:await Promise.race([dns.resolve4(u.hostname),new Promise((_,reject)=>{const t=setTimeout(()=>reject(Error('DNS lookup timed out.')),Math.max(1,deadline-Date.now()));t.unref()})]);
 if(!records.length||records.some(ip=>!validPublicIPv4(ip)))throw Error('This address is not a public recipe website.');
 const ip=records[0]; // Pin the connection to the already validated IP to prevent DNS rebinding.
 const response=await new Promise((resolve,reject)=>{
  const request=(u.protocol==='https:'?https:http).request(u,{method:'GET',family:4,autoSelectFamily:false,lookup:(hostname,opts,cb)=>opts?.all?cb(null,[{address:ip,family:4}]):cb(null,ip,4),headers:{'User-Agent':'PantryWeek/2.0 (recipe card importer)','Accept':'text/html,application/xhtml+xml','Accept-Encoding':'identity'}},res=>{
   if([301,302,303,307,308].includes(res.statusCode)&&res.headers.location){res.destroy();resolve({redirect:new URL(res.headers.location,u).href});return}
   if(res.statusCode<200||res.statusCode>=300){res.destroy();reject(Error('The website returned HTTP '+res.statusCode+'.'));return}
   if(res.headers['content-type']&&!/html/i.test(res.headers['content-type'])){res.destroy();reject(Error('The URL did not return a recipe webpage.'));return}
   if(res.headers['content-encoding']&&res.headers['content-encoding']!=='identity'){res.destroy();reject(Error('The website returned an unsupported encoding.'));return}
   let size=0;const chunks=[];res.on('data',chunk=>{size+=chunk.length;if(size>LIMIT){request.destroy(Error('The page is too large to import.'));return}chunks.push(chunk)});res.on('end',()=>resolve({html:Buffer.concat(chunks).toString('utf8'),url:u.href}));res.on('error',reject)
  });
  const timer=setTimeout(()=>request.destroy(Error('The recipe website took too long to respond.')),Math.max(1,deadline-Date.now()));timer.unref();request.on('close',()=>clearTimeout(timer));request.on('error',reject);request.end()
 });
 if(response.redirect)return fetchPublic(response.redirect,deadline,redirects+1);
 return response;
}
function decode(v){return String(v??'').replace(/&#(x[0-9a-f]+|\d+);/gi,(_,n)=>{try{return String.fromCodePoint(n[0].toLowerCase()==='x'?parseInt(n.slice(1),16):Number(n))}catch{return ''}}).replace(/&(amp|quot|apos|lt|gt|nbsp|ndash|mdash|frac12|frac14|frac34);/gi,(_,n)=>({amp:'&',quot:'"',apos:"'",lt:'<',gt:'>',nbsp:' ',ndash:'–',mdash:'—',frac12:'½',frac14:'¼',frac34:'¾'}[n.toLowerCase()]||''))}
function plain(v){return decode(String(v??'').replace(/<br\s*\/?\s*>/gi,'\n').replace(/<[^>]*>/g,'')).trim()}
function identify(x){if(!x||typeof x!=='object')return null;if(Array.isArray(x)){for(const item of x){const result=identify(item);if(result)return result}return null}if([x['@type']].flat().some(t=>typeof t==='string'&&(t==='Recipe'||t.endsWith('/Recipe'))))return x;for(const v of Object.values(x)){if(typeof v==='object'){const found=identify(v);if(found)return found}}return null}
function instructions(x){if(typeof x==='string')return [plain(x)];if(Array.isArray(x))return x.flatMap(instructions);if(x&&typeof x==='object'){if(x.itemListElement){const title=x.name?[plain(x.name)]:[];return [...title,...instructions(x.itemListElement)]}return [plain(x.text||x.name||'')]}return []}
function duration(v){const m=String(v||'').match(/^P(?:\d+D)?T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);if(!m)return plain(v).slice(0,100);return [m[1]?m[1]+' hr':'',m[2]?m[2]+' min':'',m[3]?m[3]+' sec':''].filter(Boolean).join(' ')}
function scalar(v){if(Array.isArray(v))v=v[0];return typeof v==='object'&&v!==null?v.value??v.name??'':v}
function nutritionValue(v,target='g'){const m=String(scalar(v)??'').trim().match(/^([\d,]+(?:\.\d+)?)\s*(.*)$/);if(!m)return null;const n=Number(m[1].replace(/,/g,'')),unit=m[2].toLowerCase().trim();if(!Number.isFinite(n)||n<0)return null;if(target==='mg'){if(unit==='g'||unit==='gram'||unit==='grams')return n*1000;if(unit===''||unit==='mg'||unit.startsWith('milligram'))return n;if(unit==='mcg'||unit==='µg'||unit==='μg'||unit.startsWith('microgram'))return n/1000;return null}if(unit==='mg'||unit.startsWith('milligram'))return n/1000;if(unit==='kj'||unit.startsWith('kilojoule'))return n/4.184;return n}
function extract(html,url){
 const scripts=html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi);let r;
 for(const [,attrs,body] of scripts){if(!/\btype\s*=\s*["']?application\/ld\+json\b/i.test(attrs))continue;for(const text of [body.trim(),decode(body.trim())]){try{r=identify(JSON.parse(text.replace(/^<!--|-->$/g,'')));if(r)break}catch{}}if(r)break}
 if(!r)throw Error('No structured Recipe card was found on this webpage.');
 const yieldText=String(scalar(r.recipeYield)||'');const m=yieldText.match(/^\s*(\d+(?:\.\d+)?)(?:\s*(?:-|–|to)\s*\d+)?/i),servings=m&&Number(m[1])>0?Number(m[1]):null;
 let image=Array.isArray(r.image)?r.image[0]:r.image;if(image&&typeof image==='object')image=image.url||image.contentUrl;let imageUrl='';try{const u=new URL(image,url);if(image&&['https:','http:'].includes(u.protocol)&&!u.username&&!u.password)imageUrl=u.href}catch{}
 const n=r.nutrition||{};
 return {sourceUrl:url,name:plain(r.name).slice(0,300),servings,ingredients:[r.recipeIngredient||r.ingredients||[]].flat().map(plain).filter(Boolean).join('\n').slice(0,40000),steps:instructions(r.recipeInstructions).filter(Boolean).join('\n').slice(0,60000),prepTime:duration(r.prepTime),cookTime:duration(r.cookTime),totalTime:duration(r.totalTime),imageUrl,nutrition:{calories:nutritionValue(n.calories),protein:nutritionValue(n.proteinContent),carbs:nutritionValue(n.carbohydrateContent),fat:nutritionValue(n.fatContent),fiber:nutritionValue(n.fiberContent),saturatedFat:nutritionValue(n.saturatedFatContent),sugar:nutritionValue(n.sugarContent),addedSugar:nutritionValue(n.addedSugarContent),sodium:nutritionValue(n.sodiumContent,'mg')}};
}
async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='POST'){res.setHeader('Allow','POST');return res.status(405).json({error:'Use POST.'})}
 const token=String(req.headers.authorization||'');if(!/^Bearer [^\s]+$/.test(token)||token.length>8192)return res.status(401).json({error:'Sign in to import recipes.'});
 try{const auth=await fetch(SUPABASE_URL+'/auth/v1/user',{headers:{apikey:SUPABASE_KEY,Authorization:token},signal:AbortSignal.timeout(4000)});if(!auth.ok)return res.status(401).json({error:'Please sign in again.'})}catch{return res.status(503).json({error:'Could not verify your session.'})}
 try{const body=typeof req.body==='string'?JSON.parse(req.body):req.body;const url=String(body?.url||'');if(!url||url.length>2048)throw Error('Enter a valid recipe URL.');const page=await fetchPublic(url,Date.now()+9500);return res.status(200).json(extract(page.html,page.url))}catch(err){return res.status(422).json({error:err.message?.slice(0,180)||'Recipe import failed.'})}
}
module.exports=handler;
module.exports.extract=extract;
module.exports.validPublicIPv4=validPublicIPv4;
module.exports.validatedUrl=validatedUrl;
