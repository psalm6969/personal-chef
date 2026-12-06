import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { addDateRange, calendarCellAt, dateKey, datesFrom, maxCustomDays } from './planner.mjs';
import { Button, s } from './ui';

const weekdayNames = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const monthOf = (day) => new Date(day.slice(0, 7) + '-01T12:00:00');
const monthTitle = (date) => date.toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' });
const rowHeight = 44;
const longPressMs = 320;
const touchSlop = 10;

export function Calendar({ days, onApply, onDraggingChange }) {
  const [selected, setSelected] = useState(days);
  const [month, setMonth] = useState(() => monthOf(days[0] ?? dateKey()));
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState('');
  const gridWidth = useRef(0);
  const touch = useRef(null);
  const first = new Date(month);
  first.setDate(1 - (month.getDay() + 6) % 7);
  const visibleDays = datesFrom(dateKey(first), 42);
  const monthPrefix = dateKey(month).slice(0, 7);
  const today = dateKey();

  useEffect(() => () => clearTimeout(touch.current?.timer), []);

  function setDays(next) {
    if (next.length > maxCustomDays) {
      setError('Можно выбрать до ' + maxCustomDays + ' дней.');
      return;
    }
    setError('');
    setSelected(next);
  }

  function toggle(day) {
    setDays(selected.includes(day) ? selected.filter((item) => item !== day) : [...selected, day].sort());
  }

  function begin(event, index) {
    const { pageX, pageY, locationX, locationY } = event.nativeEvent;
    const day = visibleDays[index];
    const cellWidth = gridWidth.current / 7;
    const contact = {
      day, end: day, pageX, pageY, active: false, moved: false,
      originX: pageX - locationX - index % 7 * cellWidth,
      originY: pageY - locationY - Math.floor(index / 7) * rowHeight,
    };
    touch.current = contact;
    contact.timer = setTimeout(() => {
      contact.active = true;
      setPreview(addDateRange(selected, day, day));
      onDraggingChange(true);
    }, longPressMs);
  }

  function drag(event) {
    const contact = touch.current;
    if (!contact) return;
    const { pageX, pageY } = event.nativeEvent;
    if (!contact.active) {
      if (Math.hypot(pageX - contact.pageX, pageY - contact.pageY) > touchSlop) {
        clearTimeout(contact.timer);
        contact.moved = true;
      }
      return;
    }
    const index = calendarCellAt(pageX - contact.originX, pageY - contact.originY, gridWidth.current, rowHeight, visibleDays.length);
    const end = visibleDays[index];
    if (end && end !== contact.end) {
      contact.end = end;
      setPreview(addDateRange(selected, contact.day, end));
    }
  }

  function finish(event, cancelled = false) {
    const contact = touch.current;
    if (!contact) return;
    clearTimeout(contact.timer);
    if (contact.active && !cancelled) drag(event);
    touch.current = null;
    if (contact.active) {
      setPreview(null);
      onDraggingChange(false);
      if (!cancelled) setDays(addDateRange(selected, contact.day, contact.end));
    } else if (!cancelled && !contact.moved) {
      toggle(contact.day);
    }
  }

  function moveMonth(offset) {
    setMonth(new Date(month.getFullYear(), month.getMonth() + offset, 1, 12));
  }

  const selection = new Set(preview ?? selected);
  return <View style={s.stack}>
    <Text style={s.muted}>Зажми дату и протяни до конца диапазона. Чтобы убрать отдельный день, нажми на него.</Text>
    <View style={s.spread}>
      <Pressable accessibilityRole="button" accessibilityLabel="Предыдущий месяц" style={styles.arrow} onPress={() => moveMonth(-1)}>
        <Text style={s.accent}>‹</Text>
      </Pressable>
      <Text style={[s.section, styles.month]}>{monthTitle(month)}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Следующий месяц" style={styles.arrow} onPress={() => moveMonth(1)}>
        <Text style={s.accent}>›</Text>
      </Pressable>
    </View>
    <View style={styles.row}>
      {weekdayNames.map((name) => <View key={name} style={styles.weekday}><Text style={s.label}>{name}</Text></View>)}
    </View>
    <View onLayout={(event) => { gridWidth.current = event.nativeEvent.layout.width; }}>
      {Array.from({ length: 6 }, (_, row) => <View key={row} style={styles.row}>
        {visibleDays.slice(row * 7, row * 7 + 7).map((day, column) => {
          const picked = selection.has(day);
          return <View key={day} style={styles.cell} collapsable={false} accessible accessibilityRole="button"
            accessibilityState={{ selected: picked }} accessibilityLabel={day}
            accessibilityActions={[{ name: 'activate' }]} onAccessibilityAction={() => toggle(day)}
            onStartShouldSetResponder={() => true} onResponderGrant={(event) => begin(event, row * 7 + column)}
            onResponderMove={drag} onResponderRelease={finish} onResponderTerminate={(event) => finish(event, true)}
            onResponderTerminationRequest={() => !touch.current?.active}>
            <View pointerEvents="none" style={[styles.day, day === today && styles.today, picked && styles.picked]}>
              <Text style={[s.text, !day.startsWith(monthPrefix) && styles.outside]}>{Number(day.slice(-2))}</Text>
            </View>
          </View>;
        })}
      </View>)}
    </View>
    {!!error && <Text style={s.error}>{error}</Text>}
    {!!selected.length && <Button title="Снять выбор" disabled={!!preview} onPress={() => setDays([])} />}
    <Button title={'Применить · ' + selected.length + ' дн.'} primary disabled={!selected.length || !!preview} onPress={() => onApply(selected)} />
  </View>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row' },
  weekday: { flex: 1, alignItems: 'center' },
  cell: { flex: 1, height: rowHeight, alignItems: 'center', justifyContent: 'center' },
  day: { width: '94%', height: rowHeight - 2, alignItems: 'center', justifyContent: 'center', borderRadius: 9, borderWidth: 1, borderColor: 'transparent' },
  today: { borderColor: '#bacc98' },
  picked: { backgroundColor: '#dbe9bb' },
  outside: { color: '#677a6e' },
  month: { textTransform: 'capitalize' },
  arrow: { borderRadius: 11, minWidth: 44, minHeight: 44, backgroundColor: '#edf1e4', alignItems: 'center', justifyContent: 'center' },
});
