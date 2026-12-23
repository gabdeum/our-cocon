import { useState } from 'react';
import { View } from 'react-native';
import { PUBLIC_ABOUT_MAX, PUBLIC_NAME_MAX } from '@cocon/schemas';
import { publicRefusal, type StoredList } from '@cocon/data';
import { SettingRow, Text, TextField } from '@cocon/ui';
import { useToast } from '../../lib/toast';
import { strings } from '../../strings';

const p = strings.lists.publicList;

export interface PublicListProps {
  /** The cocon's name: what "Shown as" starts with. */
  familyName: string;
  /** How many families follow it; undefined while it loads. */
  follows: number | undefined;
  onChange: (change: { public: false } | { public: true; name: string; about: string }) => Promise<void>;
}

/**
 * The Public list card of a movie list's settings (spec 112 FR-011, OC-MovieListSettingsPublic): the
 * switch, then Shown as, A line about it and how many follow it. The switch saves at once, a field
 * when it's left.
 */
export function PublicListCard({ list, online, familyName, follows, onChange }: PublicListProps & { list: StoredList; online: boolean }) {
  const toast = useToast();
  const saved = { name: list.public_name ?? familyName.slice(0, PUBLIC_NAME_MAX), about: list.public_about ?? '' };
  const [on, setOn] = useState(list.public);
  const [name, setName] = useState(saved.name);
  const [about, setAbout] = useState(saved.about);
  const [refused, setRefused] = useState(false);
  const [tried, setTried] = useState(saved);

  const save = async (next: { public: boolean; name: string; about: string }, undo?: () => void) => {
    setRefused(false);
    setTried({ name: next.name.trim(), about: next.about.trim() });
    try {
      await onChange(next.public ? { public: true, name: next.name.trim(), about: next.about.trim() } : { public: false });
    } catch (error) {
      undo?.();
      const why = publicRefusal(error);
      if (why === 'blocked_words') setRefused(true);
      else toast.show({ text: why === 'too_many_public' ? p.tooMany : why === 'list_blocked' ? p.blocked : strings.lists.settings.saveFailed, tone: 'warn' });
    }
  };
  const saveFields = () => {
    if (!on && !refused) return;
    // Emptied: back to what it was, it always shows a name.
    if (!name.trim()) return setName(saved.name);
    if (on && name.trim() === saved.name && about.trim() === saved.about) return setRefused(false);
    // Refused as it was switched on: other words switch it on.
    if (!on && name.trim() === tried.name && about.trim() === tried.about) return;
    const was = on;
    setOn(true);
    void save({ public: true, name, about }, () => setOn(was));
  };

  return (
    <View className="rounded-xl bg-surface-card px-14 pb-4">
      <SettingRow
        label={p.title}
        hint={p.hint}
        value={on}
        onValueChange={(next) => {
          setOn(next);
          void save({ public: next, name: name.trim() || saved.name, about }, () => setOn(!next));
        }}
        disabled={!online}
        last={!on && !refused}
      />
      {on || refused ? (
        // Shown while refused too: the words to change may be the cocon's own name.
        <View className="gap-14 py-14">
          <TextField label={p.shownAs} value={name} onChangeText={setName} onBlur={saveFields} onSubmitEditing={saveFields} maxLength={PUBLIC_NAME_MAX} returnKeyType="done" editable={online} onCard />
          <TextField label={p.about} optionalLabel={p.optional} value={about} onChangeText={setAbout} onBlur={saveFields} onSubmitEditing={saveFields} maxLength={PUBLIC_ABOUT_MAX} returnKeyType="done" editable={online} onCard />
          {follows !== undefined ? (
            <Text size={13} weight="800" color="olive-deep">
              {p.follows(follows)}
            </Text>
          ) : null}
        </View>
      ) : null}
      {refused ? (
        <Text size={14} weight="700" color="warn" role="alert" className="pb-10">
          {p.otherWords}
        </Text>
      ) : null}
    </View>
  );
}
