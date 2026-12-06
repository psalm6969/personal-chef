export const meals = { breakfast: 'Завтрак', lunch: 'Обед', dinner: 'Ужин' };
export const equipment = ['Плита', 'Духовка', 'Микроволновка', 'Электрогриль', 'Аэрогриль', 'Мультиварка', 'Блендер'];

export const normalize = (value) => value.trim().toLowerCase().replaceAll('ё', 'е').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export const splitList = (value) => value.split(/[,;\n]+/).map((text) => text.trim()).filter(Boolean);

export function dateKey(date = new Date()) {
  const two = (n) => String(n).padStart(2, '0');
  return [date.getFullYear(), two(date.getMonth() + 1), two(date.getDate())].join('-');
}

export function datesFrom(start, count) {
  const date = new Date(start + 'T12:00:00');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !Number.isFinite(+date) || dateKey(date) !== start) return [];
  return Array.from({ length: count }, (_, offset) => {
    const day = new Date(date);
    day.setDate(day.getDate() + offset);
    return dateKey(day);
  });
}

export const maxCustomDays = 366;

export function datesInRange(first, second) {
  const [start, end] = [first, second].sort();
  if (!datesFrom(start, 1).length || !datesFrom(end, 1).length) return [];
  const count = Math.round((Date.parse(end) - Date.parse(start)) / 86400000) + 1;
  return count <= maxCustomDays ? datesFrom(start, count) : [];
}

export function addDateRange(selected, first, last) {
  return [...new Set([...selected, ...datesInRange(first, last)])].sort();
}

export function calendarCellAt(x, y, width, rowHeight, count) {
  const rows = Math.ceil(count / 7);
  if (x < 0 || x >= width || y < 0 || y >= rows * rowHeight || !Number.isFinite(x + y)) return -1;
  const index = Math.floor(y / rowHeight) * 7 + Math.floor(x * 7 / width);
  return index < count ? index : -1;
}

export function selectedDays(state) {
  return state.length === 'custom' ? state.customDays : datesFrom(state.start, state.length);
}

export const formatDay = (date, long = false) => new Date(date + 'T12:00:00').toLocaleDateString('ru-RU', long
  ? { weekday: 'long', day: 'numeric', month: 'long' }
  : { weekday: 'short', day: 'numeric', month: 'short' });

export const slotKey = (date, meal) => date + '/' + meal;
export const describeSlot = (key) => {
  const [date, meal] = key.split('/');
  return formatDay(date) + ' · ' + meals[meal];
};

export function initialState() {
  return {
    profileReady: false,
    settings: { servings: 2, favorites: '', cuisines: '', excluded: '', dislikedProducts: '', favoriteDishes: '', dislikedDishes: '', dislikedCuisines: '',
      equipment: ['Плита'], limits: { breakfast: 25, lunch: 45, dinner: 45 } },
    start: dateKey(), length: 7, customDays: [], wishes: {}, slots: {}, favorites: [], blocked: [], checked: {},
  };
}

export function dislikesDish(recipe, settings, blocked = []) {
  const name = normalize(recipe.name);
  const cuisine = normalize(recipe.cuisine ?? '');
  return [...blocked, ...splitList(settings.dislikedDishes ?? '')].some((item) => normalize(item) === name)
    || (!!cuisine && splitList(settings.dislikedCuisines ?? '').some((item) => normalize(item).replace(/ кухня$/, '') === cuisine.replace(/ кухня$/, '')));
}

export function matchesProduct(name, product) {
  return (' ' + normalize(name) + ' ').includes(' ' + normalize(product) + ' ');
}

export function eligibleRecipe(recipe, settings, meal, blocked) {
  if (!recipe || typeof recipe.name !== 'string' || recipe.name.length > 200 || !normalize(recipe.name)
    || !Number.isInteger(recipe.servings) || recipe.servings !== settings.servings
    || !Number.isInteger(recipe.minutes) || recipe.minutes < 1
    || (settings.limits[meal] && recipe.minutes > settings.limits[meal])
    || !Array.isArray(recipe.equipment) || recipe.equipment.some((item) => !settings.equipment.includes(item))
    || !Array.isArray(recipe.steps) || !recipe.steps.length || recipe.steps.some((step) => typeof step !== 'string' || !step.trim())
    || !Array.isArray(recipe.ingredients) || !recipe.ingredients.length || recipe.ingredients.some((item) =>
      !item || typeof item.name !== 'string' || !normalize(item.name) || typeof item.unit !== 'string'
      || (item.amount !== null && (!Number.isFinite(item.amount) || item.amount <= 0)))) return false;
  if (dislikesDish(recipe, settings, blocked)) return false;
  const terms = [recipe.name, ...recipe.ingredients.map((item) => item.name)];
  return ![...splitList(settings.excluded), ...splitList(settings.dislikedProducts ?? '')].filter(normalize)
    .some((excluded) => terms.some((term) => matchesProduct(term, excluded)));
}

export function generationTargets(state, dates, replace) {
  return dates.flatMap((date) => Object.keys(meals).flatMap((meal) => {
    const key = slotKey(date, meal);
    const slot = state.slots[key];
    const hasPlan = ['recipe', 'leftover', 'skipped'].includes(slot?.kind);
    const previous = replace && slot?.recipe ? { previous: slot.recipe.originalName ?? slot.recipe.name } : {};
    return !slot?.locked && (replace || !hasPlan) ? [{ key, date, meal, ...previous }] : [];
  }));
}

export function applyGenerated(slots, targets, results) {
  const byKey = new Map(results.map((result) => [result.key, result]));
  const next = { ...slots };
  for (const target of targets) {
    if (next[target.key]?.locked) continue;
    const result = byKey.get(target.key);
    if (result?.kind === 'recipe') {
      next[target.key] = { kind: 'recipe', recipe: result.recipe };
    } else if (result?.kind === 'skipped') {
      next[target.key] = { kind: 'skipped' };
    } else if (!next[target.key] || next[target.key].kind === 'unavailable') {
      next[target.key] = { kind: 'unavailable' };
    }
  }
  return next;
}

export function linkedSlots(slots, source) {
  return Object.entries(slots).filter(([, slot]) => slot.kind === 'leftover' && slot.source === source);
}

const units = {
  'г': ['г', 1], 'кг': ['г', 1000], 'мл': ['мл', 1], 'л': ['мл', 1000],
  'шт': ['шт.', 1], 'ч л': ['ч. л.', 1], 'ст л': ['ст. л.', 1],
};
export function shoppingList(slots, dates, mealTypes = Object.keys(meals)) {
  const items = new Map();
  const incomplete = [];
  for (const date of dates) {
    for (const meal of mealTypes) {
      const key = slotKey(date, meal);
      const slot = slots[key];
      if (slot?.kind === 'leftover' && (slot.invalid || slots[slot.source]?.kind !== 'recipe')) incomplete.push(key);
      if (slot?.kind !== 'recipe') continue;
      if (!slot.recipe.ingredients.length) incomplete.push(key);
      for (const [index, item] of slot.recipe.ingredients.entries()) {
        const [unit, multiplier] = units[normalize(item.unit)] ?? [item.unit.trim(), 1];
        const amount = item.amount === null ? null : item.amount * multiplier;
        const id = amount === null ? JSON.stringify([key, index, normalize(item.name), unit])
          : JSON.stringify([normalize(item.name), normalize(unit)]);
        const previous = items.get(id);
        items.set(id, { id, name: previous?.name ?? item.name, amount: amount === null ? null : (previous?.amount ?? 0) + amount, unit });
      }
    }
  }
  return { items: [...items.values()].sort((a, b) => a.name.localeCompare(b.name, 'ru')), incomplete };
}

export function shoppingDay(slots, date) {
  return Object.entries(meals).map(([meal, label]) => {
    const key = slotKey(date, meal);
    return { key, label, slot: slots[key], ...shoppingList(slots, [date], [meal]) };
  });
}

export function itemChecked(item, marked) {
  return marked === true || (item.amount !== null && typeof marked === 'number' && marked >= item.amount - 1e-8);
}

export function shoppingDayDone(groups, checked) {
  return groups.some(({ items }) => items.length > 0) && groups.every(({ key, items }) =>
    items.every((item) => itemChecked(item, checked[key]?.[item.id])));
}

export function migrateShoppingMarks(state) {
  const checked = {};
  for (const [key, marks] of Object.entries(state.checked)) {
    const [date, length] = key.split('/');
    if (Object.hasOwn(meals, length)) {
      checked[key] = marks;
      continue;
    }
    if (length !== '7' && length !== '30') continue;
    const remaining = { ...marks };
    for (const day of datesFrom(date, Number(length))) {
      for (const group of shoppingDay(state.slots, day)) {
        for (const item of group.items) {
          const mark = remaining[item.id];
          if (!mark) continue;
          const applied = mark === true ? true : Math.min(mark, item.amount);
          if (applied !== true) remaining[item.id] -= applied;
          checked[group.key] ??= {};
          const previous = checked[group.key][item.id];
          checked[group.key][item.id] = applied === true || previous === true ? true : Math.max(previous ?? 0, applied);
        }
      }
    }
  }
  return checked;
}
