import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StatusBar, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { applyGenerated, dateKey, describeSlot, eligibleRecipe, formatDay, generationTargets, initialState, linkedSlots, meals, migrateShoppingMarks, normalize, selectedDays, slotKey } from './src/planner.mjs';
import { demoGenerate, requestRecipes } from './src/generator.mjs';
import { DayDetails, Favorites, MealModal, Overlay, Plan, Shopping } from './src/screens';
import { Calendar } from './src/calendar';
import { Onboarding, Settings } from './src/preferences';
import { Button, Card, Field, Recipe, RecipeEditor, s } from './src/ui';

const storageKey = 'personal-chef:1';
const tabs = { plan: 'Меню', shopping: 'Покупки', favorites: 'Избранное', settings: 'Профиль' };
const stoppedMessage = 'Генерация остановлена. Готовые блюда сохранены.';

function requestSettings(state) {
  const personalRecipes = state.favorites.filter((recipe) => recipe.steps.length && recipe.ingredients.length
    && JSON.stringify(recipe).length <= 4000).slice(-12);
  return {
    settings: state.settings, blocked: state.blocked,
    useCatalog: true, personalRecipes,
    recent: Object.values(state.slots).filter((slot) => slot.kind === 'recipe').slice(-30).map((slot) => slot.recipe.name),
    period: { dates: selectedDays(state) },
  };
}

function ProfileRecipePrompt({ propose, favorite, busy, message }) {
  const [text, setText] = useState('');
  const [meal, setMeal] = useState('dinner');
  const [recipe, setRecipe] = useState(null);
  return <View style={s.stack}>
    <View style={s.row}>{Object.entries(meals).map(([key, label]) =>
      <Button key={key} title={label} selected={meal === key} disabled={!!busy} onPress={() => { setMeal(key); setRecipe(null); }} />)}</View>
    <Field label="Что хочется приготовить?" placeholder="Например, курицу с рисом" value={text} maxLength={1000}
      multiline editable={!busy} onChangeText={(value) => { setText(value); setRecipe(null); }} />
    <Button title={busy || 'Придумать рецепт'} primary disabled={!!busy} onPress={async () => {
      setRecipe(null);
      setRecipe(await propose(slotKey(dateKey(), meal), text, 'profile'));
    }} />
    {recipe && <><Recipe recipe={recipe} /><Button title="Сохранить в мои блюда" primary onPress={() => favorite({ ...recipe, meals: [meal] })} /></>}
    {!!message && <Text style={s.notice}>{message}</Text>}
  </View>;
}

function Chef() {
  const [state, setState] = useState(null);
  const [tab, setTab] = useState('plan');
  const [modal, setModal] = useState(null);
  const [calendarDragging, setCalendarDragging] = useState(false);
  const [expanded, setExpanded] = useState({});
  const [message, setMessage] = useState('');
  const [storageError, setStorageError] = useState('');
  const [busy, setBusy] = useState('');
  const current = useRef(null);
  const writes = useRef(Promise.resolve());
  const running = useRef(null);

  useEffect(() => {
    let mounted = true;
    AsyncStorage.getItem(storageKey).then((raw) => {
      if (!mounted) return;
      const defaults = initialState();
      const saved = raw ? JSON.parse(raw) : {};
      const loaded = { ...defaults, ...saved, settings: { ...defaults.settings, ...saved.settings } };
      loaded.checked = migrateShoppingMarks(loaded);
      current.current = loaded;
      setState(loaded);
    }).catch(() => { if (mounted) setStorageError('Не удалось открыть локальные данные. Перезапустите приложение.'); });
    return () => { mounted = false; running.current?.abort(); };
  }, []);

  function update(change) {
    const next = change(current.current);
    current.current = next;
    setState(next);
    writes.current = writes.current.catch(() => {}).then(() => AsyncStorage.setItem(storageKey, JSON.stringify(next)));
    writes.current.then(() => setStorageError(''), () => setStorageError('Изменения пока не сохранены. Повторите действие.'));
    return writes.current;
  }

  if (!state) return <SafeAreaView style={s.center}>{storageError
    ? <Text style={s.error}>{storageError}</Text> : <ActivityIndicator color="#21553c" />}</SafeAreaView>;

  const days = selectedDays(state);
  const periodKey = state.length === 'custom' ? 'custom/' + days.join(',') : state.start + '/' + state.length;
  const keys = days.flatMap((day) => Object.keys(meals).map((meal) => slotKey(day, meal)));

  function open(type, key, recipe) {
    setMessage('');
    if (type === 'day') setExpanded({});
    const parentDay = modal?.type === 'day' ? modal.key : modal?.parentDay;
    setModal({ type, key, recipe, parentDay });
  }

  function close() {
    if (modal?.type === 'day' && running.current) return;
    if (modal?.type === 'replace' || modal?.type === 'profile-generate') running.current?.abort();
    if (modal?.type === 'calendar') setCalendarDragging(false);
    setModal(modal?.parentDay ? { type: 'day', key: modal.parentDay } : null);
    setMessage('');
  }

  function selectPeriod(length) {
    if (state.length === length) return;
    setMessage('');
    update((last) => ({ ...last, start: dateKey(), length }));
  }

  function applyCustomDays(customDays) {
    update((last) => ({ ...last, length: 'custom', customDays }));
    close();
  }

  async function generate(replace, onlyDay) {
    if (running.current) return;
    const snapshot = current.current;
    const targets = generationTargets(snapshot, onlyDay ? [onlyDay] : days, replace);
    if (!targets.length) return setMessage(replace ? 'Все приёмы пищи закреплены.' : 'Все приёмы пищи уже заполнены или закреплены.');
    const control = new AbortController();
    running.current = control;
    setMessage('');
    let unavailable = 0;
    const affected = new Set();
    try {
      const batchSize = 21;
      for (let offset = 0; offset < targets.length && !control.signal.aborted; offset += batchSize) {
        setBusy('Генерация · ' + offset + ' из ' + targets.length);
        const batch = targets.slice(offset, offset + batchSize);
        const request = { ...requestSettings(current.current), targets: batch, wishes: snapshot.wishes[periodKey] ?? '', adjustment: '', replacing: '' };
        const results = snapshot.demo ? demoGenerate(request) : await requestRecipes(request, control.signal);
        if (control.signal.aborted) break;
        const accepted = results.filter((result) => {
          const target = batch.find((item) => item.key === result?.key);
          return target && (result.kind === 'skipped' || (result.kind === 'recipe'
            && eligibleRecipe(result.recipe, request.settings, target.meal, [...request.blocked, target.previous ?? ''])));
        });
        unavailable += batch.length - new Set(accepted.map(({ key }) => key)).size;
        await update((last) => {
          const slots = applyGenerated(last.slots, batch, accepted);
          for (const { key } of accepted) {
            if (last.slots[key]?.kind !== 'recipe' || slots[key] === last.slots[key]) continue;
            for (const [link, value] of linkedSlots(slots, key)) {
              slots[link] = { ...value, invalid: true };
              affected.add(link);
            }
          }
          return { ...last, slots };
        }).catch(() => { throw new Error('Не удалось сохранить меню. Повторите генерацию.'); });
        if (snapshot.demo) await new Promise((resolve) => setTimeout(resolve, 35));
      }
      const resultMessage = control.signal.aborted ? stoppedMessage : unavailable
        ? 'Подходящих блюд не найдено для ' + unavailable + ' приёмов пищи. Прежние блюда сохранены.'
        : onlyDay ? 'Меню на этот день обновлено.' : 'Меню готово.';
      setMessage(resultMessage + (affected.size ? ' Проверьте связанные порции: ' + [...affected].map(describeSlot).join(', ') + '.' : ''));
    } catch (error) {
      setMessage(control.signal.aborted ? stoppedMessage : error.message);
    } finally {
      running.current = null;
      setBusy('');
    }
  }

  async function propose(key, adjustment, intent = 'replace') {
    if (running.current) return null;
    const control = new AbortController();
    running.current = control;
    setBusy('Подбираем блюдо…');
    setMessage('');
    const [date, meal] = key.split('/');
    const request = { ...requestSettings(state), targets: [{ key, date, meal }], wishes: '', adjustment, intent,
      period: { dates: [date] }, replacing: intent === 'replace' ? (state.slots[key]?.recipe?.originalName ?? state.slots[key]?.recipe?.name ?? '') : '' };
    try {
      const results = state.demo ? demoGenerate(request) : await requestRecipes(request, control.signal);
      if (control.signal.aborted) return null;
      const result = results.find((item) => item?.key === key && item.kind === 'recipe');
      if (result && eligibleRecipe(result.recipe, state.settings, meal, [...state.blocked, request.replacing])) return result.recipe;
      setMessage('Подходящего блюда не нашлось. Попробуйте изменить уточнение или настройки.');
    } catch (error) {
      if (!control.signal.aborted) setMessage(error.message);
    } finally {
      running.current = null;
      setBusy('');
    }
    return null;
  }

  function changeSlot(key, entry, invalidate = false) {
    const links = invalidate ? linkedSlots(current.current.slots, key).filter(([, link]) => !link.invalid) : [];
    update((last) => {
      const slots = { ...last.slots };
      if (entry) slots[key] = entry;
      else delete slots[key];
      for (const [target, link] of links) slots[target] = { ...link, invalid: true };
      return { ...last, slots };
    });
    if (links.length) Alert.alert('Проверьте связанные порции', links.map(([target]) => describeSlot(target)).join('\n'));
  }

  function saveRecipe(key, recipe, replacing) {
    const slot = state.slots[key];
    const allocated = linkedSlots(state.slots, key).reduce((sum, [, link]) => sum + (link.invalid ? 0 : link.servings), 0);
    changeSlot(key, { kind: 'recipe', recipe, locked: !!slot?.locked },
      slot?.kind === 'recipe' && (replacing || allocated >= recipe.servings));
    close();
  }

  function favorite(recipe, previousName = recipe.name) {
    update((last) => ({ ...last, favorites: [...last.favorites.filter((item) =>
      ![previousName, recipe.name].map(normalize).includes(normalize(item.name))), recipe] }));
    setMessage('Рецепт сохранён в профиле.');
  }

  function removeFavorite(recipe) {
    update((last) => ({ ...last, favorites: last.favorites.filter((item) => normalize(item.name) !== normalize(recipe.name)) }));
  }

  function block(recipe) {
    if (state.blocked.length >= 200) return setMessage('Список исключений заполнен.');
    update((last) => last.blocked.some((name) => normalize(name) === normalize(recipe.name))
      ? last : { ...last, blocked: [...last.blocked, recipe.name] });
    setMessage('Блюдо исключено из будущих предложений.');
  }

  function toggleShopping(slot, item, checked) {
    update((last) => {
      const marks = { ...last.checked[slot] };
      if (checked) delete marks[item.id];
      else marks[item.id] = item.amount ?? true;
      return { ...last, checked: { ...last.checked, [slot]: marks } };
    });
  }

  if (!state.profileReady) return <SafeAreaView style={s.safe}>
    {!!storageError && <Text style={s.error}>{storageError}</Text>}
    <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
      <Onboarding settings={state.settings} onFinish={(settings) => update((last) => ({ ...last, settings, profileReady: true }))} />
    </ScrollView>
  </SafeAreaView>;

  return <SafeAreaView style={s.safe}>
    <StatusBar barStyle="dark-content" />
    {tab !== 'plan' && <View style={s.header}><Text style={s.heading}>{tabs[tab]}</Text>
      {tab === 'shopping' && <Text style={s.muted}>{formatDay(days[0])} — {formatDay(days.at(-1))}</Text>}
    </View>}
    {!!storageError && <Text style={s.error}>{storageError}</Text>}
    <ScrollView key={tab} style={s.flex} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
      {tab === 'plan' && <Plan {...{ state, days, selectPeriod, busy, generate, open }}
        cancel={() => running.current?.abort()} wishes={state.wishes[periodKey] ?? ''}
        onWishes={(wishes) => update((last) => ({ ...last, wishes: { ...last.wishes, [periodKey]: wishes } }))} message={modal ? '' : message} />}
      {tab === 'shopping' && <Shopping slots={state.slots} days={days} checked={state.checked} toggle={toggleShopping} />}
      {tab === 'favorites' && <Favorites recipes={state.favorites} open={open} />}
      {tab === 'settings' && <View style={s.stack}>
        <Card><Text style={s.section}>Мои блюда</Text><View style={s.row}>
          <Button title="Вписать рецепт" onPress={() => open('profile-editor')} />
          <Button title="Сгенерировать рецепт" primary onPress={() => open('profile-generate')} />
        </View></Card>
        <Favorites recipes={state.favorites} open={open} />
        <Settings settings={state.settings} blocked={state.blocked} demo={state.demo}
        onSave={(settings) => update((last) => ({ ...last, settings }))}
        onRestore={(name) => update((last) => ({ ...last, blocked: last.blocked.filter((item) => item !== name) }))}
          onDemo={() => update((last) => ({ ...last, demo: !last.demo }))} />
      </View>}
    </ScrollView>
    <View accessibilityRole="tablist" style={s.nav}>
      {Object.entries(tabs).map(([key, label]) => <Pressable key={key} accessibilityRole="tab" disabled={!!busy}
        accessibilityState={{ selected: key === tab, disabled: !!busy }} onPress={() => { setTab(key); setMessage(''); }}
        style={[s.navItem, tab === key && s.selected]}><Text style={s.navText}>{label}</Text></Pressable>)}
    </View>
    {modal && <Overlay close={close} back={!!modal.parentDay} scrollEnabled={!calendarDragging}
      title={modal.type === 'calendar' ? 'Выбрать дни' : modal.type === 'day' ? formatDay(modal.key, true)
        : modal.key ? describeSlot(modal.key) : 'Мои блюда'} canClose={modal.type !== 'day' || !busy}>
      {modal.type === 'calendar' ? <Calendar days={state.customDays} onApply={applyCustomDays} onDraggingChange={setCalendarDragging} />
        : modal.type === 'day' ? <DayDetails day={modal.key} {...{ state, expanded, busy, message }}
          expand={(key) => setExpanded((previous) => ({ ...previous, [key]: !previous[key] }))}
          edit={(key) => open('detail', key)} regenerate={(day) => generate(true, day)} cancel={() => running.current?.abort()} />
        : modal.type === 'profile-editor' ? <RecipeEditor editMealTypes recipe={modal.recipe ?? {
          name: '', servings: state.settings.servings, minutes: 0, equipment: [], ingredients: [], steps: [],
        }} onSave={(recipe) => { favorite(recipe, modal.recipe?.name); close(); }} />
        : modal.type === 'profile-generate' ? <ProfileRecipePrompt {...{ propose, favorite, busy, message }} />
        : <MealModal key={modal.type + ':' + modal.key} {...{ state, keys, modal, close, open, busy, message, setMessage, changeSlot, saveRecipe, propose, favorite, removeFavorite, block }} />}
    </Overlay>}
  </SafeAreaView>;
}

export default function App() {
  return <SafeAreaProvider><Chef /></SafeAreaProvider>;
}
