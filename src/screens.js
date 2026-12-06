import React, { useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { describeSlot, formatDay, itemChecked, linkedSlots, meals, normalize, shoppingDay, shoppingDayDone, slotKey } from './planner.mjs';
import { amountText, Button, Card, Field, Recipe, RecipeEditor, s } from './ui';

const icons = { breakfast: '☀', lunch: '◉', dinner: '☾' };
export function confirm(title, detail, label, action) {
  Alert.alert(title, detail, [{ text: 'Отмена', style: 'cancel' }, { text: label, onPress: action }]);
}

function recipeFor(slots, slot) {
  if (slot?.kind === 'recipe') return slot.recipe;
  if (slot?.kind === 'leftover' && !slot.invalid) return slots[slot.source]?.recipe ?? null;
  return null;
}

function mealName(slots, slot) {
  const recipe = recipeFor(slots, slot);
  if (recipe) return recipe.name + (slot.kind === 'leftover' ? ' · остаток' : '');
  if (slot?.kind === 'leftover') return 'Нужно обновить порции';
  if (slot?.kind === 'skipped') return 'Пропущен';
  if (slot?.kind === 'unavailable') return 'Нет подходящего блюда';
  return 'Добавить блюдо';
}

export function Plan({ state, days, selectPeriod, busy, generate, cancel, open, message, wishes, onWishes }) {
  return <View style={s.stack}>
    <View style={s.hero}><Text style={s.heroLabel}>ПЕРСОНАЛЬНЫЙ ПОВАР</Text><Text style={s.heroTitle}>Что приготовим?</Text></View>
    <Card>
      <Text style={s.section}>Период меню</Text>
      <View style={s.row}>
        <Button title="Неделя" selected={state.length === 7} disabled={!!busy} onPress={() => selectPeriod(7)} />
        <Button title="Месяц" selected={state.length === 30} disabled={!!busy} onPress={() => selectPeriod(30)} />
        <Button title="Выбрать дни" selected={state.length === 'custom'} disabled={!!busy} onPress={() => open('calendar')} />
      </View>
      <Text style={s.muted}>{days.length === 1 ? formatDay(days[0], true)
        : formatDay(days[0]) + ' — ' + formatDay(days.at(-1)) + ' · ' + days.length + ' дн.'}{state.demo ? ' · Демо' : ''}</Text>
      <Field label="Пожелания на этот период" placeholder="Например, в среду ужинаю вне дома" multiline maxLength={2000}
        value={wishes} editable={!busy} onChangeText={onWishes} />
      {busy ? <View style={s.row}><ActivityIndicator color="#21553c" /><Text style={s.flexText}>{busy}</Text>
        <Button title="Остановить" onPress={cancel} /></View> : <View style={s.row}>
        <Button title="Составить меню" primary onPress={() => generate(false)} />
        <Button title="Пересоставить период" onPress={() => confirm('Пересоставить меню?', 'Закреплённые блюда сохранятся.', 'Пересоставить', () => generate(true))} />
      </View>}
      {!!message && <Text style={s.notice}>{message}</Text>}
    </Card>
    {days.map((day) => <Card key={day}>
      <Pressable accessibilityRole="button" accessibilityLabel={'Открыть меню на ' + formatDay(day, true)}
        disabled={!!busy} onPress={() => open('day', day)} style={screenStyles.dayButton}>
        <View style={s.spread}><Text style={s.section}>{formatDay(day, true)}</Text><Text style={s.accent}>›</Text></View>
        {Object.entries(meals).map(([meal, label]) => {
          const slot = state.slots[slotKey(day, meal)];
          return <View key={meal} style={screenStyles.summary}>
            <Text style={s.label}>{label}{slot?.locked ? ' · закреплено' : ''}</Text>
            <Text style={s.text}>{mealName(state.slots, slot)}</Text>
          </View>;
        })}
      </Pressable>
    </Card>)}
  </View>;
}

function ShoppingGroup({ group, checked, toggle }) {
  const marks = checked[group.key] ?? {};
  return <View style={screenStyles.group}>
    {group.incomplete.length > 0
      ? <Text style={s.error}>{group.slot?.kind === 'leftover' ? 'Нужно обновить связанные порции.' : 'Ингредиенты ещё не внесены.'}</Text>
      : group.slot?.kind === 'leftover' && <Text style={s.muted}>Продукты учтены в исходном блюде: {describeSlot(group.slot.source)}.</Text>}
    {group.items.map((item) => {
      const marked = marks[item.id];
      const done = itemChecked(item, marked);
      return <Pressable key={item.id} accessibilityRole="checkbox" accessibilityState={{ checked: done }} style={s.shop}
        onPress={() => toggle(group.key, item, done)}>
        <Text style={s.accent}>{done ? '✓' : '○'}</Text>
        <Text style={[s.flexText, done && s.strike]}>{item.name}</Text>
        <Text style={s.muted}>{done || !marked ? amountText(item.amount, item.unit) : amountText(item.amount - marked, item.unit) + ' осталось'}</Text>
      </Pressable>;
    })}
  </View>;
}

export function Shopping({ slots, days, checked, toggle }) {
  const [expanded, setExpanded] = useState({});
  return <View style={s.stack}>
    {days.map((date, index) => {
      const groups = shoppingDay(slots, date).filter(({ slot }) => slot?.kind === 'recipe' || slot?.kind === 'leftover');
      const shown = expanded[date] ?? index === 0;
      const done = shoppingDayDone(groups, checked);
      return <Card key={date}>
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: shown }} accessibilityHint={done ? 'Все покупки отмечены' : undefined}
          style={[s.spread, screenStyles.accordion]}
          onPress={() => setExpanded({ ...expanded, [date]: !shown })}>
          <Text style={[s.section, done && s.strike]}>{formatDay(date, true)}</Text><Text style={s.accent}>{shown ? '−' : '+'}</Text>
        </Pressable>
        {shown && (groups.length ? groups.map((group) => <View key={group.key} style={screenStyles.group}>
          <Text style={s.label}>{group.label} · {mealName(slots, group.slot)}</Text>
          <ShoppingGroup {...{ group, checked, toggle }} />
        </View>) : <Text style={s.muted}>На этот день пока нет покупок.</Text>)}
      </Card>;
    })}
  </View>;
}

export function DayDetails({ day, state, expanded, expand, edit, regenerate, busy, message, cancel }) {
  return <>
    {busy ? <View style={s.row}><ActivityIndicator color="#21553c" /><Text style={s.flexText}>{busy}</Text>
      <Button title="Остановить" onPress={cancel} /></View>
      : <Button title="Пересоставить этот день" primary onPress={() => confirm('Пересоставить этот день?',
        'Закреплённые блюда сохранятся.', 'Пересоставить день', () => regenerate(day))} />}
    {!!message && <Text style={s.notice}>{message}</Text>}
    {Object.entries(meals).map(([type, label]) => {
      const key = slotKey(day, type);
      const slot = state.slots[key];
      const isExpanded = expanded[key] ?? false;
      const recipe = recipeFor(state.slots, slot);
      return <Card key={key}>
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: isExpanded }} style={[s.spread, screenStyles.accordion]}
          onPress={() => expand(key)}>
          <Text style={s.icon}>{icons[type]}</Text>
          <View style={s.flex}><Text style={s.label}>{label}{slot?.locked ? ' · закреплено' : ''}</Text>
            <Text style={s.text}>{mealName(state.slots, slot)}</Text></View>
          <Text style={s.accent}>{isExpanded ? '−' : '+'}</Text>
        </Pressable>
        {isExpanded && <>
          {recipe && <Recipe recipe={recipe} />}
          {slot?.kind === 'leftover' && recipe && <Text style={s.muted}>{slot.servings} порц. · готовим {describeSlot(slot.source)}</Text>}
          <Button title={recipe ? 'Действия с блюдом' : 'Добавить или заменить блюдо'} disabled={!!busy} onPress={() => edit(key)} />
        </>}
      </Card>;
    })}
  </>;
}

export function Overlay({ close, title, canClose = true, back, children, scrollEnabled = true }) {
  const insets = useSafeAreaInsets();
  return <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={close}>
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={[screenStyles.overlay, { paddingTop: insets.top + 12 }]}>
      <Pressable accessible={false} disabled={!canClose} style={StyleSheet.absoluteFill} onPress={close} />
      <View style={[screenStyles.sheet, { paddingBottom: Math.max(insets.bottom, 14) }]}>
        <View style={[s.header, s.spread]}>
          <Text style={s.flexText}>{title}</Text>
          {canClose && <Button title={back ? 'Назад' : 'Закрыть'} onPress={close} />}
        </View>
        <ScrollView scrollEnabled={scrollEnabled} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">{children}</ScrollView>
      </View>
    </KeyboardAvoidingView>
  </Modal>;
}

const screenStyles = StyleSheet.create({
  dayButton: { gap: 9, minHeight: 44 },
  summary: { borderTopColor: '#e6eadf', borderTopWidth: 1, paddingTop: 6, gap: 2 },
  accordion: { minHeight: 44 },
  group: { gap: 5 },
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#0d251c66' },
  sheet: { maxHeight: '100%', flexShrink: 1, backgroundColor: '#f4f4ea', borderTopLeftRadius: 24,
    borderTopRightRadius: 24, paddingTop: 8, overflow: 'hidden' },
});

export function Favorites({ recipes, open }) {
  return <View style={s.stack}>
    {!recipes.length && <Text style={s.muted}>Сохраняйте сюда рецепты, которые хотите приготовить снова.</Text>}
    {recipes.map((recipe) => <Card key={normalize(recipe.name)}>
      <Pressable accessibilityRole="button" onPress={() => open('favorite', null, recipe)}><Text style={s.section}>{recipe.name}</Text></Pressable>
      <Button title="Поставить в меню" onPress={() => open('place', null, recipe)} />
    </Card>)}
  </View>;
}

export function MealModal({ state, keys, modal, close, open, busy, message, setMessage, changeSlot, saveRecipe, propose, favorite, removeFavorite, block }) {
  const [adjustment, setAdjustment] = useState('');
  const [proposal, setProposal] = useState(null);
  const [portions, setPortions] = useState('1');
  const { key, type, recipe: favoriteRecipe } = modal;
  const slot = state.slots[key];
  const recipe = slot?.kind === 'recipe' ? slot.recipe : slot?.kind === 'leftover' && !slot.invalid ? state.slots[slot.source]?.recipe : null;
  const links = linkedSlots(state.slots, key).filter(([, link]) => !link.invalid);
  const isBlocked = (item) => state.blocked.some((name) => normalize(name) === normalize(item.name));
  const suggestedButtons = (item) => <View style={s.row}>
    <Button title="В избранное" onPress={() => favorite(item)} />
    <Button title={isBlocked(item) ? 'Блюдо исключено' : 'Больше не предлагать'} disabled={isBlocked(item)} onPress={() => block(item)} />
  </View>;
  function place(target, entry) {
    const apply = () => { changeSlot(target, entry, true); close(); };
    if (['recipe', 'leftover', 'skipped'].includes(state.slots[target]?.kind))
      confirm('Заменить приём пищи?', describeSlot(target), 'Заменить', apply);
    else apply();
  }
  function reserve(target) {
    const count = Number(portions);
    const allocated = links.filter(([link]) => link !== target).reduce((sum, [, link]) => sum + link.servings, 0);
    if (!Number.isInteger(count) || count < 1 || count + allocated >= recipe.servings)
      return setMessage('Оставьте минимум одну порцию на исходный приём пищи.');
    place(target, { kind: 'leftover', source: key, servings: count, locked: true });
  }
  return <>
        {type === 'detail' && <>
          {recipe ? <Recipe recipe={recipe} /> : <Text style={s.section}>{slot?.kind === 'leftover' ? 'Нужно обновить связанные порции'
            : slot?.kind === 'skipped' ? 'Приём пищи пропущен' : 'Выберите блюдо'}</Text>}
          {slot?.kind === 'leftover' && !slot.invalid && <Text style={s.muted}>{slot.servings} порц. · готовим {describeSlot(slot.source)}</Text>}
          {slot?.kind === 'recipe' && links.map(([target, link]) => <Text key={target} style={s.muted}>
            Оставить {link.servings} порц. на {describeSlot(target)}
          </Text>)}
          <View style={s.row}>
            <Button title={slot?.kind === 'recipe' ? 'Предложить замену' : 'Предложить блюдо'} primary onPress={() => open('replace', key)} />
            <Button title={slot?.kind === 'recipe' ? 'Редактировать рецепт' : 'Вписать своё блюдо'} onPress={() => open('edit', key)} />
            <Button title="Взять из избранного" disabled={!state.favorites.length} onPress={() => open('pick', key)} />
            {slot?.kind === 'recipe' && <Button title="Запланировать порции" onPress={() => open('leftovers', key)} />}
            {slot && slot.kind !== 'unavailable' && <Button title={slot.locked ? 'Открепить' : 'Закрепить'}
              onPress={() => changeSlot(key, { ...slot, locked: !slot.locked })} />}
            {slot?.kind !== 'skipped' && <Button title="Пропустить" onPress={() => { changeSlot(key, { kind: 'skipped', locked: true }, true); close(); }} />}
            {slot && <Button title="Убрать блюдо" onPress={() => { changeSlot(key, null, true); close(); }} />}
          </View>
          {recipe && suggestedButtons(recipe)}
        </>}
        {type === 'edit' && <RecipeEditor recipe={slot?.recipe ?? { name: '', servings: state.settings.servings, minutes: 0, equipment: [], ingredients: [], steps: [] }}
          onSave={(item) => saveRecipe(key, item, false)} />}
        {type === 'replace' && <>
          <Field label="Уточнение для ИИ" placeholder="Например, что-нибудь побыстрее" multiline maxLength={1000}
            value={adjustment} editable={!busy} onChangeText={(value) => { setAdjustment(value); setProposal(null); }} />
          {state.demo && <Text style={s.muted}>Деморежим использует готовые рецепты.</Text>}
          <Button title={busy || 'Подобрать блюдо'} primary disabled={!!busy} onPress={async () => {
            setProposal(null);
            const item = await propose(key, adjustment);
            if (item) setProposal(item);
          }} />
          {proposal && <><Recipe recipe={proposal} />
            <Button title="Принять замену" primary onPress={() => saveRecipe(key, proposal, true)} />{suggestedButtons(proposal)}</>}
        </>}
        {type === 'favorite' && <><Recipe recipe={favoriteRecipe} />
          <Button title="Поставить в меню" primary onPress={() => open('place', null, favoriteRecipe)} />
          <Button title="Редактировать в профиле" onPress={() => open('profile-editor', null, favoriteRecipe)} />
          <Button title="Удалить из моих блюд" onPress={() => { removeFavorite(favoriteRecipe); close(); }} /></>}
        {type === 'pick' && state.favorites.map((item) =>
          <Button key={normalize(item.name)} title={item.name} onPress={() => place(key, { kind: 'recipe', recipe: item, locked: !!slot?.locked })} />)}
        {type === 'place' && <><Text style={s.section}>{favoriteRecipe.name}</Text>{keys.map((target) =>
          <Button key={target} title={describeSlot(target)} onPress={() => place(target, { kind: 'recipe', recipe: favoriteRecipe, locked: !!state.slots[target]?.locked })} />)}</>}
        {type === 'leftovers' && recipe && <>
          <Text style={s.muted}>Готовим всего {recipe.servings} порц. Количество можно изменить в рецепте.</Text>
          <Field label="Сколько порций оставить" value={portions} onChangeText={setPortions} keyboardType="number-pad" />
          <Text style={s.label}>Выберите следующий приём пищи</Text>
          {keys.at(-1) === key && <Text style={s.muted}>В этом периоде больше нет приёмов пищи.</Text>}
          {keys.slice(keys.indexOf(key) + 1).map((target) => <Button key={target} title={describeSlot(target)} onPress={() => reserve(target)} />)}
        </>}
        {!!message && <Text style={s.notice}>{message}</Text>}
  </>;
}
