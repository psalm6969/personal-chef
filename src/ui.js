import React, { useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { equipment, meals, normalize } from './planner.mjs';

export function Button({ title, onPress, primary, selected, disabled }) {
  return <Pressable accessibilityRole="button" accessibilityState={{ selected, disabled }} onPress={onPress} disabled={disabled}
    style={[s.button, primary && s.primary, selected && s.selected, disabled && s.disabled]}>
    <Text style={[s.buttonText, primary && s.white]}>{title}</Text>
  </Pressable>;
}

export function Field({ label, multiline, ...props }) {
  return <View style={s.field}><Text style={s.label}>{label}</Text>
    <TextInput accessibilityLabel={label} multiline={multiline} placeholderTextColor="#607469"
      style={[s.input, multiline && s.multiline]} {...props} /></View>;
}

export function Card({ children }) {
  return <View style={s.card}>{children}</View>;
}

export function Gear({ value, onChange }) {
  return <View style={s.row}>{equipment.map((item) =>
    <Button key={item} title={item} selected={value.includes(item)}
      onPress={() => onChange(value.includes(item) ? value.filter((option) => option !== item) : [...value, item])} />)}</View>;
}

export const amountText = (amount, unit) => amount === null ? (unit || 'по вкусу')
  : [Number(amount.toFixed(3)).toLocaleString('ru-RU'), unit].filter(Boolean).join(' ');

export function Recipe({ recipe }) {
  return <View style={s.stack}>
    <Text style={s.heading}>{recipe.name}</Text>
    <Text style={s.muted}>{[recipe.servings + ' порц.', recipe.minutes && recipe.minutes + ' мин', ...recipe.equipment].filter(Boolean).join(' · ')}</Text>
    {!!recipe.ingredients.length && <Card><Text style={s.section}>Ингредиенты</Text>
      {recipe.ingredients.map((item, index) => <View style={s.spread} key={index}>
        <Text style={s.flexText}>{item.name}</Text><Text style={s.muted}>{amountText(item.amount, item.unit)}</Text>
      </View>)}</Card>}
    {!!recipe.steps.length && <Card><Text style={s.section}>Приготовление</Text>
      {recipe.steps.map((step, index) => <Text style={s.text} key={index}>{index + 1}. {step}</Text>)}</Card>}
    {recipe.source && <View style={s.row}>
      <Text accessibilityRole="link" style={s.muted} onPress={() => Linking.openURL(recipe.source.url).catch(() => {})}>{recipe.source.name}</Text>
      <Text accessibilityRole="link" style={s.muted} onPress={() => Linking.openURL(recipe.source.licenseUrl).catch(() => {})}>{recipe.source.license}</Text>
      {recipe.source.adapted && <Text style={s.muted}>адаптация</Text>}
      {recipe.source.language === 'en' && <Text style={s.muted}>на английском</Text>}
    </View>}
  </View>;
}

export function RecipeEditor({ recipe, onSave, editMealTypes = false }) {
  const [draft, setDraft] = useState({ name: recipe.name, equipment: recipe.equipment, servings: String(recipe.servings),
    minutes: String(recipe.minutes || ''), meals: recipe.meals ?? [], steps: recipe.steps.join('\n'), ingredients: recipe.ingredients.map(({ name, amount, unit }) =>
      [name, amount ?? '', unit].join(' | ')).join('\n') });
  const [error, setError] = useState('');
  const field = (key) => (value) => setDraft({ ...draft, [key]: value });
  function save() {
    const servings = Number(draft.servings);
    const minutes = Number(draft.minutes);
    const rows = draft.ingredients.split('\n').filter((line) => line.trim()).map((line) => line.split('|').map((part) => part.trim()));
    const ingredients = rows.map(([name, amount, unit = '']) => ({ name, amount: amount ? Number(amount.replace(',', '.')) : null, unit }));
    if (!normalize(draft.name) || !Number.isInteger(servings) || servings < 1 || servings > 30 || !Number.isInteger(minutes) || minutes < 0 || minutes > 720)
      return setError('Укажите название, от 1 до 30 порций и время до 720 минут.');
    if (rows.some((row) => row.length > 3) || ingredients.some(({ name, amount }) => !normalize(name) || (amount !== null && (!Number.isFinite(amount) || amount <= 0))))
      return setError('Проверьте названия и количество ингредиентов.');
    onSave({ ...recipe, name: draft.name.trim(), equipment: draft.equipment, servings, minutes, ingredients, meals: draft.meals,
      ...(recipe.source ? { source: { ...recipe.source, adapted: true } } : {}),
      steps: draft.steps.split('\n').map((line) => line.trim()).filter(Boolean) });
  }
  return <View style={s.stack}>
    <Field label="Название" value={draft.name} maxLength={200} onChangeText={field('name')} />
    <View style={s.columns}>
      <Field label="Порции" value={draft.servings} keyboardType="number-pad" onChangeText={field('servings')} />
      <Field label="Время, мин" value={draft.minutes} keyboardType="number-pad" onChangeText={field('minutes')} />
    </View>
    {editMealTypes && <View style={s.row}>{Object.entries(meals).map(([key, label]) =>
      <Button key={key} title={label} selected={draft.meals.includes(key)} onPress={() => field('meals')(
        draft.meals.includes(key) ? draft.meals.filter((meal) => meal !== key) : [...draft.meals, key])} />)}</View>}
    <Text style={s.label}>Техника</Text><Gear value={draft.equipment} onChange={field('equipment')} />
    <Field label="Ингредиенты, по одному на строку" placeholder="Помидор | 2 | шт." multiline value={draft.ingredients} onChangeText={field('ingredients')} />
    <Field label="Шаги, по одному на строку" multiline value={draft.steps} onChangeText={field('steps')} />
    {!!error && <Text style={s.error}>{error}</Text>}<Button title="Сохранить блюдо" primary onPress={save} />
  </View>;
}

export const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#f4f4ea' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20, backgroundColor: '#f4f4ea' },
  flex: { flex: 1 }, flexText: { flex: 1, flexShrink: 1, color: '#20342a', fontSize: 15, lineHeight: 22 },
  content: { padding: 16, paddingBottom: 28, gap: 14 },
  header: { paddingHorizontal: 18, paddingTop: 12, paddingBottom: 6, gap: 4 },
  stack: { gap: 14 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  columns: { flexDirection: 'row', gap: 8 },
  spread: { flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'space-between' },
  hero: { padding: 22, borderRadius: 24, backgroundColor: '#194932', gap: 8 },
  heroTitle: { fontSize: 36, fontWeight: '800', color: '#fff9e8', letterSpacing: -1 },
  heroLabel: { fontSize: 12, fontWeight: '700', color: '#d4e4ae', letterSpacing: 1.5 },
  heading: { color: '#182d22', fontSize: 28, fontWeight: '800' },
  section: { color: '#20362a', fontSize: 19, fontWeight: '700' },
  card: { backgroundColor: '#fffdf6', borderColor: '#dce2d3', borderWidth: 1, borderRadius: 18, padding: 14, gap: 12 },
  field: { gap: 5, flexGrow: 1, minWidth: 65, flexShrink: 1 },
  label: { color: '#345043', fontSize: 13, fontWeight: '700' },
  input: { minHeight: 46, paddingHorizontal: 12, paddingVertical: 9, borderWidth: 1, borderColor: '#cbd6c5',
    borderRadius: 11, color: '#20342a', backgroundColor: '#fbfcf6', fontSize: 15 },
  multiline: { minHeight: 76, textAlignVertical: 'top' },
  button: { minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 12, paddingHorizontal: 12,
    paddingVertical: 9, backgroundColor: '#edf1e4', borderWidth: 1, borderColor: '#d2ddca' },
  primary: { backgroundColor: '#21553c', borderColor: '#21553c' },
  selected: { backgroundColor: '#dbe9bb', borderColor: '#bacc98' },
  disabled: { opacity: 0.48 },
  buttonText: { color: '#214333', fontSize: 13, fontWeight: '700', textAlign: 'center' },
  white: { color: '#ffffff' },
  text: { color: '#20342a', fontSize: 15, lineHeight: 22 },
  muted: { color: '#56695e', fontSize: 14, lineHeight: 20 },
  accent: { color: '#21553c', fontSize: 16, fontWeight: '800' },
  error: { color: '#8b2e2b', fontSize: 14, lineHeight: 20, paddingHorizontal: 4 },
  notice: { borderRadius: 10, backgroundColor: '#e7efdb', color: '#254735', padding: 10, lineHeight: 20 },
  meal: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56, borderTopWidth: 1, borderTopColor: '#e6eadf', paddingTop: 7 },
  icon: { width: 34, textAlign: 'center', lineHeight: 34, borderRadius: 10, color: '#28523c', backgroundColor: '#edf2dd', fontSize: 17, overflow: 'hidden' },
  shop: { flexDirection: 'row', minHeight: 49, alignItems: 'center', gap: 12, padding: 12, borderRadius: 12, backgroundColor: '#fffdf6' },
  strike: { textDecorationLine: 'line-through' },
  nav: { flexDirection: 'row', backgroundColor: '#fffdf6', padding: 7, gap: 3, borderTopWidth: 1, borderColor: '#dce2d3' },
  navItem: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 11 },
  navText: { fontSize: 12, color: '#234434', fontWeight: '700', textAlign: 'center' },
});
