import { eligibleRecipe, normalize } from './planner.mjs';

const demoRecipes = [
  ['breakfast', 'Овсянка с яблоком', 15, ['Плита'], [['Овсяные хлопья', 50, 'г'], ['Молоко', 200, 'мл'], ['Яблоко', 1, 'шт.']], ['Доведите молоко до слабого кипения и всыпьте хлопья.', 'Варите до мягкости, помешивая. Нарежьте яблоко и добавьте при подаче.']],
  ['breakfast', 'Творог с бананом', 8, [], [['Творог', 150, 'г'], ['Банан', 1, 'шт.'], ['Йогурт', 40, 'г']], ['Нарежьте банан кружочками.', 'Смешайте творог с йогуртом и выложите сверху банан.']],
  ['breakfast', 'Омлет с помидорами', 15, ['Плита'], [['Яйцо', 2, 'шт.'], ['Помидор', 1, 'шт.'], ['Растительное масло', 5, 'мл']], ['Нарежьте помидор и прогрейте в масле на сковороде.', 'Взбейте яйца, влейте в сковороду и готовьте под крышкой до схватывания.']],
  ['lunch', 'Красная чечевица с морковью', 30, ['Плита'], [['Красная чечевица', 70, 'г'], ['Морковь', 1, 'шт.'], ['Вода', 220, 'мл']], ['Промойте чечевицу, мелко нарежьте морковь.', 'Залейте водой и варите на слабом огне до мягкости.']],
  ['lunch', 'Салат с нутом и огурцом', 12, [], [['Нут консервированный', 120, 'г'], ['Огурец', 1, 'шт.'], ['Помидор', 1, 'шт.'], ['Оливковое масло', 10, 'мл']], ['Промойте нут и дайте воде стечь.', 'Нарежьте овощи, смешайте с нутом и заправьте маслом.']],
  ['lunch', 'Паста с томатами и фасолью', 25, ['Плита'], [['Макароны', 80, 'г'], ['Томаты протёртые', 120, 'г'], ['Фасоль консервированная', 80, 'г']], ['Сварите макароны по инструкции на упаковке.', 'Прогрейте томаты с промытой фасолью и перемешайте с горячими макаронами.']],
  ['dinner', 'Гречка с кабачком', 30, ['Плита'], [['Гречка', 75, 'г'], ['Кабачок', 150, 'г'], ['Растительное масло', 10, 'мл'], ['Вода', 150, 'мл']], ['Промойте гречку и сварите в воде до мягкости.', 'Обжарьте нарезанный кабачок в масле, затем смешайте с гречкой.']],
  ['dinner', 'Пита с хумусом и овощами', 10, [], [['Пита', 1, 'шт.'], ['Хумус', 60, 'г'], ['Огурец', 1, 'шт.'], ['Сладкий перец', 1, 'шт.']], ['Нарежьте овощи тонкими полосками.', 'Раскройте питу и наполните хумусом и овощами.']],
  ['dinner', 'Картофель с брокколи', 35, ['Духовка'], [['Картофель', 240, 'г'], ['Брокколи', 130, 'г'], ['Оливковое масло', 10, 'мл']], ['Нарежьте картофель дольками, перемешайте с маслом и запекайте при 200 °C 20 минут.', 'Добавьте брокколи и запекайте ещё примерно 10 минут, до мягкости овощей.']],
];

export async function requestRecipes(request, signal) {
  const baseUrl = process.env.EXPO_PUBLIC_CHEF_API_URL?.replace(/\/$/, '');
  if (!baseUrl) throw new Error('Адрес сервера ИИ не задан. Можно попробовать деморежим.');
  let response;
  try {
    response = await fetch(baseUrl + '/generate', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request), signal,
    });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new Error('Связь с сервером потеряна. Проверьте соединение и попробуйте снова.');
  }
  const payload = await response.json().catch(() => null);
  if (!response.ok || !Array.isArray(payload?.results)) throw new Error(payload?.error || 'Сервер генерации вернул ошибку.');
  return payload.results;
}

export function demoGenerate({ targets, settings, blocked, recent, replacing }) {
  const seen = [...recent];
  return targets.map(({ key, meal, previous = '' }) => {
    const candidates = demoRecipes.filter(([type]) => type === meal).map(([, name, minutes, equipment, items, steps]) => ({
      name, minutes, equipment, servings: settings.servings, steps,
      ingredients: items.map(([name, amount, unit]) => ({ name, amount: amount * settings.servings, unit })),
    })).filter((recipe) => eligibleRecipe(recipe, settings, meal, [...blocked, replacing, previous]));
    const recipe = candidates.sort((a, b) => seen.filter((name) => normalize(name) === normalize(a.name)).length
      - seen.filter((name) => normalize(name) === normalize(b.name)).length)[0];
    if (!recipe) return { key, kind: 'unavailable' };
    seen.push(recipe.name);
    return { key, kind: 'recipe', recipe };
  });
}
