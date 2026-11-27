import React, { useEffect, useRef, useState } from 'react';
import { usePreventRemove, useNavigation } from '@react-navigation/native';
import { Alert, StyleSheet, View } from 'react-native';
import { colors } from '@/design/colors';
import { radius, space } from '@/design/layout';
import { APP_LABEL, type AppSource } from '@/domain/types';
import { deleteStoredPhoto, pickAvatar } from '@/services/images';
import { usePeopleStore } from '@/state/peopleStore';
import { Avatar } from '@/ui/Avatar';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Icon, type IconName } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { Screen } from '@/ui/Screen';
import { Section } from '@/ui/Section';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';
import { t } from '@/i18n';
import { useProfileStore } from '@/state/profileStore';
import { toast } from '@/state/toastStore';

export interface PersonFormValue {
  name: string;
  source: AppSource;
  photoUri?: string;
  notes: string;
}

const SOURCES: AppSource[] = ['hinge', 'tinder', 'bumble', 'raya', 'feeld', 'happn', 'instagram', 'irl', 'other'];

const SOURCE_ICON: Partial<Record<AppSource, IconName>> = {
  hinge: 'heart',
  tinder: 'zap',
  bumble: 'hexagon',
  raya: 'star',
  feeld: 'feather',
  happn: 'map-pin',
  instagram: 'instagram',
  irl: 'coffee',
  other: 'more-horizontal',
};

const AVATAR = 104;

interface PersonFormProps {
  initial: PersonFormValue;
  submitLabel: string;
  onSubmit: (value: PersonFormValue) => void;
  /** The form owns its screen so the submit button can stay pinned at the bottom. */
  title: string;
  subtitle?: string;
  navTitle?: string;
  testID?: string;
  /** The person being edited (not counted as a namesake). */
  personId?: string;
}

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase();

export function PersonForm({ initial, submitLabel, onSubmit, title, subtitle, navTitle, testID, personId }: PersonFormProps): React.ReactElement {
  const myApps = useProfileStore((s) => s.profile.apps);
  // The apps the user said they use come first; an app outside the list (from an import) stays selectable.
  const listed = SOURCES.includes(initial.source) ? SOURCES : [...SOURCES, initial.source];
  const sources = [...myApps.filter((a) => listed.includes(a)), ...listed.filter((a) => !myApps.includes(a))];
  const [value, setValue] = useState<PersonFormValue>(initial);
  const [touched, setTouched] = useState(false);
  const typed = useRef(false);
  const nameError = touched && !value.name.trim() ? t('form.nameError') : undefined;
  const namesake = usePeopleStore((s) => (value.name.trim() ? s.people.find((p) => p.id !== personId && !p.isSample && fold(p.name) === fold(value.name)) : undefined));
  const navigation = useNavigation();

  // Photos picked here are copied into the app: the ones not kept are deleted, so nothing piles up.
  const picked = useRef<string[]>([]);
  const leaving = useRef(false);
  useEffect(
    () => () => {
      if (!leaving.current) picked.current.forEach((uri) => deleteStoredPhoto(uri));
    },
    [],
  );

  // Closing with unsaved changes (x, swipe down, Android back) asks first.
  const dirty = value.name.trim() !== initial.name.trim() || value.source !== initial.source || value.photoUri !== initial.photoUri || value.notes.trim() !== initial.notes.trim();
  usePreventRemove(dirty, ({ data }) => {
    if (leaving.current) {
      navigation.dispatch(data.action);
      return;
    }
    // This form is a modal screen: on iPhone nothing of the app can open over it,
    // so the question is the phone's own alert, which always shows on top.
    Alert.alert(t('form.discardTitle'), t('form.discardMessage'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('form.discard'), style: 'destructive', onPress: () => navigation.dispatch(data.action) },
    ]);
  });

  const choosePhoto = async () => {
    try {
      const uri = await pickAvatar();
      if (uri) {
        picked.current.push(uri);
        setValue((v) => ({ ...v, photoUri: uri }));
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t('images.permission'));
    }
  };
  const submit = () => {
    setTouched(true);
    if (!value.name.trim()) return;
    leaving.current = true;
    picked.current.filter((uri) => uri !== value.photoUri).forEach((uri) => deleteStoredPhoto(uri));
    onSubmit({ ...value, name: value.name.trim(), notes: value.notes.trim() });
  };

  return (
    <Screen close title={title} subtitle={subtitle} navTitle={navTitle} keyboard testID={testID} footer={<Button testID="person-submit" label={submitLabel} size="lg" full onPress={submit} />}>
      <Card style={styles.hero}>
        <Pressable onPress={choosePhoto} accessibilityLabel={value.photoUri ? t('form.changePhoto') : t('form.addPhoto')} style={styles.photo}>
          <Avatar name={value.name.trim() || '?'} photoUri={value.photoUri} size={AVATAR} ring={colors.primary} />
          <View style={styles.camera}>
            <Icon name="camera" size={16} color="onPrimary" />
          </View>
        </Pressable>
        <View style={styles.heroText}>
          <Text variant="title" align="center" numberOfLines={1} color={value.name.trim() ? 'textPrimary' : 'textTertiary'}>
            {value.name.trim() || t('form.unnamed')}
          </Text>
          <Text variant="caption" color="textTertiary" align="center">
            {APP_LABEL[value.source]}
          </Text>
        </View>
        <View style={styles.photoActions}>
          <Button label={value.photoUri ? t('form.changePhoto') : t('form.addPhoto')} icon="image" variant="soft" size="sm" onPress={choosePhoto} />
          {value.photoUri ? <Button label={t('form.removePhoto')} variant="ghost" size="sm" onPress={() => setValue((v) => ({ ...v, photoUri: undefined }))} /> : null}
        </View>
        {!value.photoUri ? (
          <Text variant="caption" color="textTertiary" align="center">
            {t('form.photoHint')}
          </Text>
        ) : null}
      </Card>

      <TextField
        testID="person-name"
        label={t('form.name')}
        placeholder={t('form.namePlaceholder')}
        value={value.name}
        onChangeText={(name) => {
          typed.current = true;
          setValue((v) => ({ ...v, name }));
        }}
        // Leaving the field (it's focused on arrival) before typing isn't a mistake yet.
        onBlur={() => typed.current && setTouched(true)}
        error={nameError}
        hint={namesake ? t('form.sameName', { name: namesake.name }) : undefined}
        autoFocus={!initial.name}
        autoCapitalize="words"
        maxLength={60}
        returnKeyType="done"
      />

      <Section title={t('form.where')}>
        <View style={styles.grid} accessibilityRole="radiogroup">
          {sources.map((s) => {
            const selected = value.source === s;
            return (
              <Pressable
                key={s}
                testID={`person-source-${s}`}
                haptic="selection"
                onPress={() => setValue((v) => ({ ...v, source: s }))}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                accessibilityLabel={APP_LABEL[s]}
                style={[styles.tile, selected && styles.tileSelected]}
              >
                <Icon name={SOURCE_ICON[s] ?? 'heart'} size={18} tint={selected ? colors.primary : colors.textTertiary} />
                <Text variant="label" color={selected ? 'textPrimary' : 'textSecondary'} numberOfLines={2} align="center">
                  {APP_LABEL[s]}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </Section>

      <TextField
        label={t('form.notes')}
        placeholder={t('form.notesPlaceholder')}
        value={value.notes}
        onChangeText={(notes) => setValue((v) => ({ ...v, notes }))}
        multiline
        minHeight={96}
        maxLength={1000}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', gap: space.md, paddingVertical: space.xl },
  photo: { width: AVATAR, height: AVATAR },
  camera: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.primary,
    borderWidth: 3,
    borderColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroText: { alignSelf: 'stretch', gap: 2 },
  photoActions: { flexDirection: 'row', gap: space.sm, justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tile: {
    flexGrow: 1,
    flexBasis: '30%',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 68,
    paddingHorizontal: space.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  tileSelected: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
});
