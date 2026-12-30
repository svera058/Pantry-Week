// Values entered in the app are estimates, not personalized recommendations.
// Reference examples are approximate generic-food values per 100 g; verify package labels.
const MACROS = [
 {key:'calories',label:'Calories',unit:'kcal'},
 {key:'protein',label:'Protein',unit:'g'},
 {key:'carbs',label:'Carbs',unit:'g'},
 {key:'fat',label:'Fat',unit:'g'},
 {key:'fiber',label:'Fiber',unit:'g'}
];
const RECIPE_NUTRIENTS=[...MACROS,{key:'saturatedFat',label:'Saturated fat',unit:'g'},{key:'sugar',label:'Total sugar',unit:'g'},{key:'addedSugar',label:'Added sugar',unit:'g'},{key:'sodium',label:'Sodium',unit:'mg'}];
const FOODS = [
 ['Chicken breast, cooked',165,31,0,3.6,0], ['Chicken breast, raw',120,22.5,0,2.6,0],
 ['Ground beef, 90% lean, raw',176,20,0,10,0], ['Salmon, raw',208,20,0,13,0],
 ['Egg, whole',143,12.6,0.7,9.5,0], ['Greek yogurt, plain nonfat',59,10.2,3.6,0.4,0],
 ['Milk, whole',61,3.2,4.8,3.3,0], ['Cheddar cheese',403,24.9,1.3,33.1,0],
 ['Rice, white, cooked',130,2.7,28.2,0.3,0.4], ['Rice, white, dry',365,7.1,80,0.7,1.3],
 ['Pasta, dry',371,13,75,1.5,3.2], ['Pasta, cooked',158,5.8,30.9,0.9,1.8],
 ['Oats, dry',389,16.9,66.3,6.9,10.6], ['All-purpose flour',364,10.3,76.3,1,2.7],
 ['Black beans, cooked',132,8.9,23.7,0.5,8.7], ['Chickpeas, cooked',164,8.9,27.4,2.6,7.6],
 ['Tofu, firm',144,17.3,2.8,8.7,2.3], ['Olive oil',884,0,0,100,0],
 ['Butter',717,0.9,0.1,81.1,0], ['Avocado',160,2,8.5,14.7,6.7],
 ['Broccoli, raw',34,2.8,6.6,0.4,2.6], ['Spinach, raw',23,2.9,3.6,0.4,2.2],
 ['Tomato, raw',18,0.9,3.9,0.2,1.2], ['Onion, raw',40,1.1,9.3,0.1,1.7],
 ['Potato, raw',77,2,17.5,0.1,2.1], ['Sweet potato, raw',86,1.6,20.1,0.1,3],
 ['Banana',89,1.1,22.8,0.3,2.6], ['Apple',52,0.3,13.8,0.2,2.4],
 ['Almonds',579,21.2,21.6,49.9,12.5], ['Peanut butter',588,25,20,50,6],
 ['Granulated sugar',387,0,100,0,0], ['Honey',304,0.3,82.4,0,0.2],
 ['Salt',0,0,0,0,0], ['Water',0,0,0,0,0]
];
const blankMacros=()=>Object.fromEntries(MACROS.map(m=>[m.key,null]));
const blankRecipeNutrition=()=>Object.fromEntries(RECIPE_NUTRIENTS.map(m=>[m.key,null]));
const known=v=>v!==null&&v!==undefined&&v!==''&&Number.isFinite(Number(v))&&Number(v)>=0;
const numberOrNull=v=>known(v)?Number(v):null;
const round=(n,dp=1)=>Math.round((Number(n)+Number.EPSILON)*10**dp)/10**dp;
function recipeNutrition(r){return Object.fromEntries(RECIPE_NUTRIENTS.map(m=>[m.key,numberOrNull(r?.nutrition?.[m.key]??r?.[m.key])]))}
function fromRecipeTotal(values,servings){return Object.fromEntries(RECIPE_NUTRIENTS.map(({key})=>[key,known(values[key])&&servings>0?round(Number(values[key])/servings,2):null]))}
function sumIngredientRows(rows,servings){const total=blankRecipeNutrition(),missing=blankRecipeNutrition();for(const {key} of RECIPE_NUTRIENTS){let sum=0,absent=0;for(const row of rows){if(row.skip)continue;if(!known(row.grams)||!known(row.values[key]))absent++;else sum+=Number(row.grams)/100*Number(row.values[key]);}total[key]=absent||!rows.some(r=>!r.skip)?null:round(sum,3);missing[key]=absent}return {total,perServing:fromRecipeTotal(total,servings),missing}}
function ingredientGrams(line){const m=line.trim().match(/^(\d+(?:\.\d+)?(?:\s+\d+\/\d+)?|\d+\/\d+)\s*(kg|g|grams?|oz|ounces?|lb|lbs|pounds?)\b/i);if(!m)return null;const amount=m[1].split(/\s+/).reduce((a,p)=>{const [x,y]=p.split('/');return a+(y?Number(x)/Number(y):Number(x))},0),u=m[2].toLowerCase();return round(amount*(u==='kg'?1000:/^(oz|ounce)/.test(u)?28.3495:/^(lb|pound)/.test(u)?453.592:1),2)}
if(typeof module!=='undefined')module.exports={MACROS,RECIPE_NUTRIENTS,FOODS,blankMacros,blankRecipeNutrition,known,numberOrNull,round,recipeNutrition,fromRecipeTotal,sumIngredientRows,ingredientGrams};
