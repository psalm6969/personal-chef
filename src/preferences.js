import React, { useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { meals, normalize, splitList } from './planner.mjs';
import { Button, Card, Field, Gear, s } from './ui';
import { catalogMatches, prepareCatalog } from './catalog.mjs';
import { cuisineNames } from './cuisines.mjs';
import ingredientNames from './ingredients-ru.json';
import dishNames from './dish-names.json';

const commonProducts = [
  'Авокадо', 'Апельсин', 'Арахис', 'Баклажан', 'Банан', 'Брокколи', 'Булгур', 'Виноград', 'Говядина',
  'Горох', 'Гречка', 'Грибы', 'Груша', 'Дрожжи', 'Зелёный горошек', 'Изюм', 'Имбирь', 'Индейка', 'Йогурт',
  'Кабачок', 'Капуста', 'Картофель', 'Кефир', 'Киноа', 'Клубника', 'Креветки', 'Курица', 'Куриная грудка',
  'Куриные бёдра', 'Кукуруза', 'Лимон', 'Лосось', 'Лук', 'Макароны', 'Малина', 'Мёд', 'Миндаль', 'Молоко',
  'Морковь', 'Моцарелла', 'Мука', 'Мясо', 'Нут', 'Овсяные хлопья', 'Огурец', 'Оливковое масло', 'Орехи',
  'Перец', 'Помидоры', 'Пряности', 'Рис', 'Руккола', 'Рыба', 'Свёкла', 'Свинина', 'Сельдерей', 'Сливки',
  'Сливочное масло', 'Сметана', 'Соевый соус', 'Соя', 'Сыр', 'Творог', 'Томаты', 'Тофу', 'Треска', 'Тунец',
  'Тыква', 'Фасоль', 'Фета', 'Хлеб', 'Цветная капуста', 'Чечевица', 'Чеснок', 'Шампиньоны', 'Шоколад',
  'Шпинат', 'Яблоко', 'Яйца',
  'Абрикос', 'Айва', 'Алыча', 'Ананас', 'Арбуз', 'Брусника', 'Вишня', 'Голубика', 'Гранат', 'Грейпфрут',
  'Гуава', 'Джекфрут', 'Дуриан', 'Дыня', 'Ежевика', 'Инжир', 'Кизил', 'Киви', 'Клюква', 'Кокос', 'Крыжовник',
  'Кумкват', 'Лайм', 'Личи', 'Лонган', 'Манго', 'Мандарин', 'Мангостин', 'Маракуйя', 'Морошка', 'Облепиха',
  'Папайя', 'Персик', 'Питайя', 'Помело', 'Рамбутан', 'Слива', 'Смородина', 'Тамаринд', 'Фейхоа', 'Финики',
  'Хурма', 'Черешня', 'Черника', 'Черноплодная рябина', 'Юдзу', 'Артишок', 'Бамия', 'Батат', 'Бок-чой',
  'Брюква', 'Брюссельская капуста', 'Дайкон', 'Кольраби', 'Кейл', 'Кресс-салат', 'Лук-порей', 'Лук-шалот',
  'Мангольд', 'Мускатная тыква', 'Пастернак', 'Пекинская капуста', 'Радиккьо', 'Ревень', 'Редис', 'Редька',
  'Репа', 'Романеско', 'Савойская капуста', 'Салат айсберг', 'Салат ромэн', 'Спаржа', 'Топинамбур', 'Фенхель', 'Щавель',
  'Амарант', 'Камут', 'Кускус', 'Маш', 'Перловка', 'Полба', 'Просо', 'Пшено', 'Рожь', 'Сорго', 'Тефф',
  'Чёрный рис', 'Красный рис', 'Дикий рис', 'Рис басмати', 'Рис жасмин', 'Лапша удон', 'Лапша соба', 'Рисовая лапша',
  'Кедровые орехи', 'Кешью', 'Макадамия', 'Пекан', 'Фисташки', 'Фундук', 'Семена льна', 'Тыквенные семечки', 'Чиа',
  'Белые грибы', 'Вешенки', 'Лисички', 'Майтаке', 'Маслята', 'Опята', 'Подберёзовики', 'Подосиновики',
  'Портобелло', 'Сморчки', 'Шиитаке', 'Эноки', 'Баранина', 'Козлятина', 'Крольчатина', 'Конина', 'Оленина',
  'Гусь', 'Утка', 'Перепёлка', 'Куриная печень', 'Говяжий язык', 'Говяжья печень', 'Костный мозг', 'Ветчина',
  'Кальмар', 'Каракатица', 'Краб', 'Лангустин', 'Мидии', 'Морской гребешок', 'Омар', 'Осьминог', 'Раки',
  'Устрицы', 'Анчоусы', 'Горбуша', 'Дорада', 'Камбала', 'Карп', 'Кета', 'Мойва', 'Минтай', 'Нерка', 'Окунь',
  'Палтус', 'Пикша', 'Сазан', 'Сардина', 'Сельдь', 'Сибас', 'Скумбрия', 'Сом', 'Судак', 'Тилапия', 'Угорь',
  'Форель', 'Хек', 'Щука', 'Нори', 'Вакаме', 'Комбу', 'Брынза', 'Гауда', 'Горгонзола', 'Грюйер', 'Камамбер',
  'Манчего', 'Маскарпоне', 'Панир', 'Пармезан', 'Рикотта', 'Рокфор', 'Сулугуни', 'Халлуми', 'Чеддер',
  'Анис', 'Бадьян', 'Базилик', 'Ваниль', 'Гвоздика', 'Горчица', 'Душица', 'Зира', 'Кардамон', 'Кервель',
  'Кинза', 'Кориандр', 'Корица', 'Куркума', 'Лавровый лист', 'Лемонграсс', 'Любисток', 'Майоран', 'Мускатный орех',
  'Мята', 'Пажитник', 'Паприка', 'Петрушка', 'Розмарин', 'Сумах', 'Тимьян', 'Тмин', 'Укроп', 'Хрен', 'Шалфей', 'Шафран', 'Эстрагон',
];
const products = prepareCatalog([...commonProducts, ...ingredientNames]);
const cuisines = prepareCatalog(cuisineNames);
const dishes = prepareCatalog(dishNames);
const preferenceGroups = [
  { name: 'Продукты', catalog: products, fields: [['favorites', 'Любимые продукты'], ['dislikedProducts', 'Нелюбимые продукты']] },
  { name: 'Блюда', catalog: dishes, fields: [['favoriteDishes', 'Любимые блюда'], ['dislikedDishes', 'Нелюбимые блюда']] },
  { name: 'Кухни', catalog: cuisines, fields: [['cuisines', 'Любимые кухни'], ['dislikedCuisines', 'Нелюбимые кухни']] },
];

export function PreferencePicker({ label, placeholder, catalog, value, onChange }) {
  const [query, setQuery] = useState('');
  const [focused, setFocused] = useState(false);
  const selected = splitList(value);
  const existing = new Set(selected.map(normalize));
  const term = normalize(query);
  const options = catalogMatches(catalog, query, selected);
  const custom = query.trim().replace(/[,;]+/g, ' ').trim();
  const customAvailable = !!term && !existing.has(term) && !catalog.some((item) => item.term === term || item.aliases.includes(term));

  function add(item) {
    const next = [...selected, item].join(', ');
    if (next.length > 1500 || existing.has(normalize(item))) return;
    onChange(next);
    setQuery('');
  }

  return <View style={s.stack}>
    <View>
      <Field label={label} placeholder={placeholder} maxLength={100} value={query}
        onChangeText={(text) => { setQuery(text); setFocused(true); }}
        onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
        returnKeyType="done" onSubmitEditing={() => {
          const item = options[0] ?? (customAvailable ? custom : null);
          if (item) add(item);
        }} />
      {focused && !!term && (!!options.length || customAvailable) && <View style={styles.options}>
        {options.map((item) => <Pressable accessibilityRole="button" key={item} style={styles.option} onPress={() => add(item)}>
          <Text style={s.text}>{item}</Text>
        </Pressable>)}
        {customAvailable && <Button title={'Добавить «' + custom + '»'} onPress={() => add(custom)} />}
      </View>}
    </View>
    {!!selected.length && <View style={s.row}>
      {selected.map((item, index) => <View key={item + index} style={styles.tag}>
        <Text style={s.label}>{item}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={'Убрать ' + item} hitSlop={4} style={styles.remove}
          onPress={() => onChange(selected.filter((_, current) => current !== index).join(', '))}>
          <Text style={styles.cross}>×</Text>
        </Pressable>
      </View>)}
    </View>}
  </View>;
}

const styles = StyleSheet.create({
  tag: { flexDirection: 'row', alignItems: 'center', paddingLeft: 10, backgroundColor: '#e8efd6', borderRadius: 16, maxWidth: '100%' },
  remove: { width: 33, minHeight: 34, alignItems: 'center', justifyContent: 'center' },
  cross: { color: '#254832', fontSize: 21, lineHeight: 25 },
  options: { borderColor: '#cbd6c5', borderWidth: 1, borderRadius: 12, padding: 6, backgroundColor: '#fffdf6', marginTop: 4 },
  option: { minHeight: 44, paddingHorizontal: 8, justifyContent: 'center' },
});

function PreferenceGroup({ group, draft, field }) {
  return <Card>
    <Text style={s.section}>{group.name}</Text>
    {group.fields.map(([key, label]) => <PreferencePicker key={key} label={label} catalog={group.catalog}
      placeholder="Найди или добавь свой вариант" value={draft[key]} onChange={field(key)} />)}
  </Card>;
}

export function Onboarding({ settings, onFinish }) {
  const [draft, setDraft] = useState(settings);
  const [step, setStep] = useState(0);
  const field = (key) => (value) => setDraft((previous) => ({ ...previous, [key]: value }));
  const last = step === preferenceGroups.length - 1;
  return <View style={s.stack}>
    <View style={s.hero}><Text style={s.heroTitle}>Что ты любишь?</Text>
      <Text style={s.white}>Отметь то, что хочется видеть в меню, и то, чего лучше избегать. Это можно изменить в профиле.</Text></View>
    <PreferenceGroup key={step} group={preferenceGroups[step]} draft={draft} field={field} />
    <View style={s.row}>
      {step > 0 && <Button title="Назад" onPress={() => setStep(step - 1)} />}
      <Button title={last ? 'Сохранить и открыть меню' : 'Дальше'} primary onPress={() => last ? onFinish(draft) : setStep(step + 1)} />
    </View>
  </View>;
}

export function Settings({ settings, blocked, demo, onSave, onRestore, onDemo }) {
  const [draft, setDraft] = useState({ ...settings, servings: String(settings.servings),
    limits: Object.fromEntries(Object.entries(settings.limits).map(([key, value]) => [key, String(value || '')])) });
  const [message, setMessage] = useState('');
  const field = (key) => (value) => setDraft((previous) => ({ ...previous, [key]: value }));
  function save() {
    const servings = Number(draft.servings);
    const limits = Object.fromEntries(Object.entries(draft.limits).map(([key, value]) => [key, Number(value)]));
    if (!Number.isInteger(servings) || servings < 1 || servings > 30
      || Object.values(limits).some((value) => !Number.isInteger(value) || value < 0 || value > 720))
      return setMessage('Укажите от 1 до 30 порций и время от 0 до 720 минут.');
    onSave({ ...draft, servings, limits });
    setMessage('Настройки сохранены.');
  }
  return <View style={s.stack}>
    {preferenceGroups.map((group) => <PreferenceGroup key={group.name} {...{ group, draft, field }} />)}
    <Card>
      <Text style={s.section}>Порции и исключения</Text>
      <Field label="Порции по умолчанию" keyboardType="number-pad" value={draft.servings} onChangeText={field('servings')} />
      <PreferencePicker label="Исключённые продукты" catalog={products} placeholder="Начни вводить продукт" value={draft.excluded} onChange={field('excluded')} />
    </Card>
    <Card>
      <Text style={s.section}>Моя кухня</Text><Gear value={draft.equipment} onChange={field('equipment')} />
      <Text style={s.label}>Максимум минут на готовку</Text>
      <View style={s.columns}>{Object.entries(meals).map(([key, label]) =>
        <Field key={key} label={label} keyboardType="number-pad" placeholder="Любое" value={draft.limits[key]}
          onChangeText={(value) => field('limits')({ ...draft.limits, [key]: value })} />)}</View>
      <Button title="Сохранить настройки" primary onPress={save} />{!!message && <Text style={s.muted}>{message}</Text>}
    </Card>
    <Card>
      <Text style={s.section}>Исключённые блюда</Text>
      {blocked.length ? blocked.map((name) => <View key={name} style={s.spread}>
        <Text style={s.flexText}>{name}</Text><Button title="Вернуть" onPress={() => onRestore(name)} />
      </View>) : <Text style={s.muted}>Список пуст.</Text>}
    </Card>
    <Card>
      <Button title={demo ? 'Деморежим включён' : 'Включить деморежим'} selected={demo} onPress={onDemo} />
      <Text accessibilityRole="link" style={s.muted} onPress={() => Linking.openURL('https://world.openfoodfacts.org/data').catch(() => {})}>Справочник ингредиентов Open Food Facts · ODbL</Text>
      <Text style={s.muted}>Демо использует встроенные рецепты. Пожелания обычным текстом обрабатываются в режиме ИИ.</Text>
    </Card>
  </View>;
}

