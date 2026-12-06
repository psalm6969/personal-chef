import { readFileSync } from 'node:fs';
import { eligibleRecipe, matchesProduct, normalize, splitList } from './src/planner.mjs';

const units = { g: 'г', kg: 'кг', ml: 'мл', l: 'л', piece: 'шт.', tsp: 'ч. л.', tbsp: 'ст. л.', pinch: 'щепотка',
  clove: 'зубчик', bunch: 'пучок', slice: 'ломтик', cup: 'стакан', toTaste: '' };
const cuisineLabels = { italian: 'Итальянская', mexican: 'Мексиканская', brazilian: 'Бразильская', colombian: 'Колумбийская',
  peruvian: 'Перуанская', american: 'Американская', canadian: 'Канадская', argentine: 'Аргентинская',
  venezuelan: 'Венесуэльская', greek: 'Греческая', mediterranean: 'Средиземноморская', french: 'Французская',
  japanese: 'Японская', chinese: 'Китайская', indian: 'Индийская', spanish: 'Испанская', international: 'Международная' };
const sharedMeals = ['lunch', 'dinner'];
const source = (name, url, license, language = 'ru') => ({
  name, url, license, language, adapted: true, licenseUrl: 'https://creativecommons.org/licenses/' + (license.includes('SA') ? 'by-sa' : 'by') + '/4.0/',
});

function getJson(name, empty) {
  try {
    return JSON.parse(readFileSync(new URL('./data/catalog-sources/' + name, import.meta.url), 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return empty;
    throw error;
  }
}

function equipmentFor(steps, hot) {
  const text = steps.join(' ');
  const types = [
    ['Духовка', /духов|противен|запека|запеч|\boven\b|\bbake[ds]?\b|\bbroil/i],
    ['Микроволновка', /микроволн|microwave/i],
    ['Электрогриль', /электрогрил|\bgrill\b|(?<!аэро)грил[ье]/i],
    ['Аэрогриль', /аэрогрил|air fryer/i],
    ['Мультиварка', /мультиварк|slow cooker|instant pot/i],
    ['Блендер', /блендер|кухонн\S* комбайн|blender|food processor|blend until|blend all/i],
    ['Плита', /сковород|кастрюл|кипен|\bskillet\b|\bsaucepan\b|\bsimmer\b|\bboil\b|на (слабом |среднем |сильном )?огне|\bfry\b/i],
  ].filter(([, pattern]) => pattern.test(text)).map(([name]) => name);
  if (hot && !types.some((name) => name !== 'Блендер')) types.push('Плита');
  return types;
}

function mealTypes(category) {
  if (category === 'breakfast') return ['breakfast'];
  if (['main', 'soup', 'salad', 'lunch', 'dinner'].includes(category)) return sharedMeals;
  return [];
}

function loadUniTools() {
  const data = getJson('unitools.json', { recipes: [], countries: [] });
  const cuisine = new Map(data.countries.map((item) => [item.code, item.cuisine?.ru]));
  return data.recipes.map((item) => {
    const steps = item.steps.map((step) => step.text.ru);
    return {
      id: 'uni:' + item.slug, name: item.name.ru, cuisine: cuisine.get(item.country) ?? '',
      minutes: item.prepMinutes + item.cookMinutes, servings: item.baseServings, meals: mealTypes(item.category),
      equipment: equipmentFor(steps, item.cookMinutes > 0), steps,
      ingredients: item.ingredients.map((ingredient) => ({
        name: ingredient.name.ru, aliases: [ingredient.name.en], amount: ingredient.quantity,
        unit: units[ingredient.unit] ?? ingredient.unit ?? '', scaling: ingredient.scaling,
      })),
      source: source('UniTools', 'https://theunitools.com/ru/data', 'CC BY-SA 4.0'),
    };
  });
}

const focusUnits = [
  [/^(?:g|grams?)\b/i, 'г', 1], [/^(?:kg|kilograms?)\b/i, 'г', 1000],
  [/^(?:ml|milliliters?)\b/i, 'мл', 1], [/^(?:l|liters?)\b/i, 'мл', 1000],
  [/^(?:tablespoons?|tbsp)\b/i, 'ст. л.', 1], [/^(?:teaspoons?|tsp)\b/i, 'ч. л.', 1],
  [/^cups?\b/i, 'стакан', 1], [/^(?:oz|ounces?)\b/i, 'г', 28.35],
  [/^(?:lb|pounds?)\b/i, 'г', 453.59], [/^pinch(?:es)?\b/i, 'щепотка', 1],
  [/^cloves?\b/i, 'зубчик', 1], [/^slices?\b/i, 'ломтик', 1],
  [/^scoops?\b/i, 'мерная ложка', 1], [/^(?:packs?|packets?|cans?)\b/i, 'уп.', 1],
];

function focusIngredient(line) {
  const colon = line.indexOf(':');
  if (colon === -1) return { name: line, amount: null, unit: '' };
  const name = line.slice(0, colon).trim();
  const measure = line.slice(colon + 1).trim();
  if (/to taste|as needed/i.test(measure)) return { name, amount: null, unit: '' };
  const match = /^(?:(\d+)\s+)?(\d+\/\d+|\d+(?:[.,]\d+)?)(?=\s|[a-z]|$)\s*(.*)$/i.exec(measure);
  if (!match) return { name, amount: null, unit: measure };
  const parts = match[2].replace(',', '.').split('/').map(Number);
  const amount = Number(match[1] ?? 0) + parts[0] / (parts[1] ?? 1);
  const suffix = match[3];
  const known = focusUnits.find(([pattern]) => pattern.test(suffix));
  if (!Number.isFinite(amount) || amount <= 0) return { name, amount: null, unit: measure };
  return { name, amount: known ? amount * known[2] : amount, unit: known?.[1] ?? (suffix.split(',')[0].trim() || 'шт.') };
}

function loadFocus() {
  const data = getJson('focus.json', []);
  const rows = Array.isArray(data) ? data : data.recipes ?? [];
  return rows.map((item, index) => {
    const categories = item.categories ?? [];
    const steps = item.steps_en ?? [];
    const id = item.id ?? item.slug ?? index;
    return {
      id: 'focus:' + id, name: item.title_en ?? item.name_en, cuisine: cuisineLabels[item.cuisine] ?? item.cuisine ?? '',
      minutes: item.prep_minutes + item.cook_minutes, servings: item.servings,
      meals: categories.includes('breakfast') ? ['breakfast'] : categories.some((name) => ['lunch', 'dinner', 'main'].includes(name)) ? sharedMeals : [],
      equipment: equipmentFor(steps, item.cook_minutes > 0), steps,
      ingredients: (item.ingredients_en ?? []).map(focusIngredient),
      source: source('Focus Recipes', item.url_en ?? 'https://focusathletics.app/en/recipes/dataset', 'CC BY 4.0', 'en'),
    };
  });
}

function loadWiki() {
  return getJson('wikibooks-recipes.json', []).map((item) => ({
    ...item, meals: mealTypes(item.category),
    equipment: equipmentFor(item.steps, item.cook), source: source('Викиучебник', item.url, 'CC BY-SA 4.0'),
  }));
}

export function loadRecipeCatalog() {
  return [...loadUniTools(), ...loadFocus(), ...loadWiki()].filter((recipe) =>
    typeof recipe.name === 'string' && recipe.meals.length && recipe.minutes > 0 && recipe.servings > 0
    && recipe.steps.length && recipe.steps.every((step) => typeof step === 'string' && step.trim())
    && recipe.ingredients.length);
}

export function scaleRecipe(recipe, servings) {
  const ratio = servings / recipe.servings;
  return { ...recipe, servings, ingredients: recipe.ingredients.map(({ amount, scaling, ...ingredient }) => ({
    ...ingredient, amount: amount === null ? null : Math.round(amount * (scaling === 'fixed' ? 1
      : scaling === 'sublinear' || scaling === 'damped' ? Math.pow(ratio, 0.75) : ratio) * 1000) / 1000,
  })) };
}

const commonTranslation = [
  ['курица', 'chicken'], ['говядина', 'beef'], ['свинина', 'pork'], ['рыба', 'fish'], ['яйца', 'eggs'],
  ['сыр', 'cheese'], ['молоко', 'milk'], ['орехи', 'nuts'], ['арахис', 'peanut'], ['грибы', 'mushroom'],
  ['лук', 'onion'], ['чеснок', 'garlic'], ['томаты', 'tomato'], ['помидоры', 'tomato'], ['рис', 'rice'],
  ['авокадо', 'avocado'], ['банан', 'banana'], ['пшеница', 'wheat'], ['креветки', 'shrimp'], ['мёд', 'honey'],
  ['йогурт', 'yogurt'], ['творог', 'cottage cheese'], ['куриная грудка', 'chicken breast'], ['картофель', 'potato'],
];
const translation = new Map(commonTranslation.map(([ru, en]) => [normalize(ru), en]));
const matchEnglish = (name, word) => matchesProduct(name, word) || matchesProduct(name, word + 's');
const matchFood = (ingredient, term) => matchesProduct(ingredient.name, term) || (!!translation.get(normalize(term))
  && [ingredient.name, ...(ingredient.aliases ?? [])].some((name) => matchEnglish(name, translation.get(normalize(term)))));

export function buildCandidatePools(catalog, request) {
  const { targets, settings, blocked, recent, replacing } = request;
  const recentCount = new Map();
  for (const name of recent.map(normalize)) recentCount.set(name, (recentCount.get(name) ?? 0) + 1);
  const favorites = splitList(settings.favoriteDishes ?? '').map(normalize);
  const favoredProducts = splitList(settings.favorites);
  const favoredCuisines = splitList(settings.cuisines).map((item) => normalize(item).replace(/ кухня$/, ''));
  const exclusions = [...splitList(settings.excluded), ...splitList(settings.dislikedProducts ?? '')];
  const personal = (request.personalRecipes ?? []).map((recipe, index) => ({
    ...recipe, id: 'personal:' + index, meals: recipe.meals?.length ? recipe.meals : Object.keys(settings.limits),
  }));
  return new Map(targets.map((target) => {
    const candidates = [...personal, ...catalog].filter((recipe) => recipe.meals.includes(target.meal)
      && !(recipe.source?.language === 'en' && exclusions.some((term) => !translation.has(normalize(term))))
      && !recipe.ingredients.some((ingredient) => exclusions.some((term) => matchFood(ingredient, term))))
      .map((recipe) => scaleRecipe(recipe, settings.servings))
      .filter((recipe) => eligibleRecipe(recipe, settings, target.meal, [...blocked, replacing, target.previous ?? '']))
      .map((recipe) => {
        const name = normalize(recipe.name);
        const score = (favorites.includes(name) ? 12 : 0) + (recipe.id.startsWith('personal:') ? 5 : 0)
          + (favoredCuisines.includes(normalize(recipe.cuisine ?? '').replace(/ кухня$/, '')) ? 4 : 0)
          + Math.min(6, favoredProducts.filter((term) => recipe.ingredients.some((ingredient) => matchFood(ingredient, term))).length * 2)
          - (recentCount.get(name) ?? 0) * 4 + (recipe.source?.language === 'ru' ? 2 : 0)
          + ((Number(target.date.slice(-2)) * 17 + recipe.id.split('').reduce((hash, value) => ((hash * 31 + value.charCodeAt(0)) >>> 0), 7)) % 101) / 101;
        return { recipe, score };
      }).sort((a, b) => b.score - a.score);
    const seen = new Set();
    return [target.key, candidates.map(({ recipe }) => recipe).filter((recipe) => {
      const name = normalize(recipe.name);
      if (seen.has(name)) return false;
      seen.add(name);
      return true;
    }).slice(0, 12)];
  }));
}
