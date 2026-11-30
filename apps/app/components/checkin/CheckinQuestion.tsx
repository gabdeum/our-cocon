import { View } from 'react-native';
import { LONG_TEXT_MAX, OTHER_MAX, SHORT_TEXT_MAX, TOP_N_DEFAULT, type Answer, type Question } from '@cocon/feedback';
import type { AppLanguage } from '@cocon/schemas';
import { ChoiceGroup, ChoiceRow, TextField } from '@cocon/ui';
import { strings } from '../../strings';

const k = strings.checkin;

/** The option ids picked, and the "Other…" text when it's on (null: off). */
function picked(v: Answer | undefined): { ids: string[]; other: string | null } {
  if (typeof v === 'string') return { ids: [v], other: null };
  if (Array.isArray(v)) return { ids: v, other: null };
  if (v && typeof v === 'object') return 'ids' in v ? { ids: v.ids, other: v.other } : { ids: [], other: v.other };
  return { ids: [], other: null };
}

/** The hint under a question: its own, else "Pick all that apply" / "Pick up to 2". */
export function questionHint(q: Question, language: AppLanguage): string | null {
  if (q.hint) return q.hint[language];
  if (q.type === 'multi_choice') return k.pickAll;
  if (q.type === 'top_n') return k.pickUpTo(q.max ?? TOP_N_DEFAULT);
  return null;
}

/** Spec 082 (design/ui/feedback-surveys-ui.md › Question widgets): one question's answer widget. */
export function CheckinQuestion({ question: q, value, onChange, language }: { question: Question; value: Answer | undefined; onChange: (a: Answer | undefined) => void; language: AppLanguage }) {
  const prompt = q.prompt[language];
  switch (q.type) {
    case 'rating_5':
      return (
        <ChoiceGroup label={k.rating}>
          {q.options.map((label, i) => (
            <ChoiceRow key={i} label={label[language]} mark={{ number: i + 1 }} selected={value === i + 1} onPress={() => onChange(i + 1)} />
          ))}
        </ChoiceGroup>
      );
    case 'yes_no':
      return (
        <ChoiceGroup label={prompt} row>
          <ChoiceRow label={k.yes} size="pill" selected={value === true} onPress={() => onChange(true)} />
          <ChoiceRow label={k.no} size="pill" selected={value === false} onPress={() => onChange(false)} />
        </ChoiceGroup>
      );
    case 'short_text':
    case 'long_text': {
      const text = typeof value === 'string' ? value : '';
      const max = q.type === 'short_text' ? SHORT_TEXT_MAX : LONG_TEXT_MAX;
      return (
        <TextField
          label={prompt}
          labelHidden
          value={text}
          onChangeText={(t) => onChange(t)}
          maxLength={max}
          counter={k.textCounter(text.length, max)}
          multiline={q.type === 'long_text'}
          tall={q.type === 'long_text'}
          autoFocus={q.type === 'long_text'}
          scrollEnabled
        />
      );
    }
    case 'single_choice': {
      const p = picked(value);
      return (
        <ChoiceGroup label={prompt}>
          {q.options.map((o) => (
            <ChoiceRow key={o.id} label={o.label[language]} mark="radio" selected={p.other === null && p.ids[0] === o.id} onPress={() => onChange(o.id)} />
          ))}
          {q.other ? <OtherRow on={p.other !== null} text={p.other ?? ''} mark="radio" onToggle={() => onChange({ other: p.other ?? '' })} onText={(other) => onChange({ other })} /> : null}
        </ChoiceGroup>
      );
    }
    case 'multi_choice':
    case 'top_n': {
      const p = picked(value);
      const max = q.type === 'top_n' ? (q.max ?? TOP_N_DEFAULT) : Infinity;
      const full = p.ids.length >= max;
      const set = (ids: string[], other: string | null) => onChange(other === null ? (ids.length ? ids : undefined) : { ids, other });
      return (
        <ChoiceGroup label={prompt} multiple>
          {q.options.map((o) => {
            const on = p.ids.includes(o.id);
            return <ChoiceRow key={o.id} label={o.label[language]} mark="checkbox" selected={on} dimmed={!on && full} onPress={() => set(on ? p.ids.filter((x) => x !== o.id) : [...p.ids, o.id], p.other)} />;
          })}
          {q.type === 'multi_choice' && q.other ? <OtherRow on={p.other !== null} text={p.other ?? ''} mark="checkbox" onToggle={() => set(p.ids, p.other === null ? '' : null)} onText={(other) => set(p.ids, other)} /> : null}
        </ChoiceGroup>
      );
    }
  }
}

/** "Other…" and, once picked, its text field right under it. */
function OtherRow({ on, text, mark, onToggle, onText }: { on: boolean; text: string; mark: 'radio' | 'checkbox'; onToggle: () => void; onText: (t: string) => void }) {
  return (
    <>
      <ChoiceRow label={k.other} mark={mark} selected={on} onPress={onToggle} />
      {on ? (
        <View>
          <TextField label={k.otherLabel} labelHidden placeholder={k.otherLabel} value={text} onChangeText={onText} maxLength={OTHER_MAX} autoFocus />
        </View>
      ) : null}
    </>
  );
}
