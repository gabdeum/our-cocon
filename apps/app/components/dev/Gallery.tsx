// /dev/gallery (spec 002): every packages/ui component in the states its design/system preview.html
// shows, with the same sample content, so the two can be compared side by side at 390 px.
// Developer-only page: the sample text here is demo content, not app copy (strings/en.ts).
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';
import {
  AmountField,
  CodeInput,
  InviteQr,
  CheckinOutcome,
  CheckinRow,
  ChoiceGroup,
  ChoiceRow,
  QuestionProgress,
  AvatarStack,
  Avatar,
  ColorSwatch,
  AppGrid,
  AwakeChip,
  BottomSheet,
  BrandHeader,
  BrandRow,
  Button,
  ActivityRow,
  LatestActivityCard,
  Callout,
  Card,
  Choice,
  CookProgress,
  CookSessionCard,
  CookSection,
  CookStepList,
  PhotoViewer,
  StepPhoto,
  CookTimerCard,
  Dialog,
  FilterButton,
  FormBar,
  FormProgress,
  HeroCard,
  HeroCarousel,
  Icon,
  IconButton,
  IconTile,
  ListCard,
  ListTypeIcon,
  MetaButton,
  PosterTile,
  PublicItemRow,
  WatchedButton,
  GiftCard,
  AmountPills,
  type AmountUnit,
  ValueActionRow,
  DisclosureRow,
  PhotoStrip,
  ChipInWayRow,
  IngredientEditCard,
  IngredientRow,
  Link,
  ListGroup,
  ListRow,
  Meta,
  MonthPicker,
  Overline,
  PersonPill,
  RemovablePill,
  ScopeTag,
  PlanStatusCard,
  PriceCard,
  AddPill,
  Pill,
  PillRow,
  Presence,
  PushedScreen,
  RadioCard,
  Timeline,
  ResultTile,
  GroceryRecipeCard,
  RecipeItem,
  RecipeItemSkeleton,
  ReorderList,
  SearchField,
  SegmentedControl,
  SegmentedSettingRow,
  PhotoCrop,
  PhotoField,
  PhotoPlaceholder,
  SettingRow,
  SheetFooter,
  StatTile,
  QuickButton,
  HomeCard,
  HomeCardEmpty,
  HomeCardFooter,
  MultiDayBlock,
  HomeRecipeCard,
  HomeCarousel,
  HOME_CAROUSEL_CARD,
  StatusBanner,
  WaitingOverlay,
  LoadingScreen,
  StepCard,
  StepEditCard,
  StepFootnote,
  StepRow,
  StepNote,
  StepPreview,
  StepText,
  Stepper,
  NavRail,
  SplitView,
  ColumnScreen,
  PublicListScreen,
  TabBar,
  CalendarHeader,
  EventBar,
  EventChip,
  GRID_HEIGHT,
  HourGrid,
  Swipeable,
  MemberChip,
  MemberFilterChip,
  MiniMonth,
  ComingUpRow,
  MemberPickerChip,
  MemberBadge,
  IconRow,
  TopBar,
  ActionMenu,
  MoreCount,
  Toast,
  SlotChip,
  DayChip,
  NoteFormattingToolbar,
  NoteText,
  NotesSection,
  ReminderRow,
  TimeField,
  DateGrid,
  DisclosureButton,
  WeekdayPicker,
  TabHeader,
  Tag,
  EventListGroup,
  DayReminderRow,
  ReminderListRow,
  TogglePill,
  EventListRow,
  WeekEventGroup,
  CalCard,
  CalCardBanner,
  WeekStrip,
  Text,
  TextField,
  TimerCard,
  TimerPill,
  TimePresets,
  TimeRange,
  TimerRow,
  ShareTile,
  LinkField,
  RecipeSummary,
  ToggleTile,
  TokenEditor,
  theme,
  type IconName,
  type TextVariant,
} from '@cocon/ui';
import { iconShapes } from '@cocon/ui/icons.generated';

const noop = () => undefined;

function Section({ title, group, children }: { title: string; group: string; children: ReactNode }) {
  return (
    <View className="gap-12">
      <View>
        <Overline>{group}</Overline>
        <Text variant="titleLg" role="heading">
          {title}
        </Text>
      </View>
      {children}
    </View>
  );
}

const family = [
  { initial: 'G', color: 'honey' },
  { initial: 'A', color: 'rose' },
  { initial: 'M', color: 'sky' },
] as const;

const tabs = [
  { key: 'home', label: 'Home', icon: 'home' },
  { key: 'calendar', label: 'Calendar', icon: 'calendar' },
  { key: 'recipes', label: 'Recipes', icon: 'recipes' },
  { key: 'groceries', label: 'Groceries', icon: 'groceries' },
  { key: 'menu', label: 'Menu', icon: 'menu' },
] as const;

const calendarViews = [
  { key: 'month', label: 'Month' },
  { key: 'week', label: 'Week' },
  { key: 'day', label: 'Day' },
  { key: 'agenda', label: 'Agenda' },
] as const;

const calendarChips = [
  { key: 'g', name: 'Gabriel', initial: 'G', color: 'honey' },
  { key: 'e', name: 'Eva', initial: 'E', color: 'rose' },
  { key: 'j', name: 'James', initial: 'J', color: 'sky' },
  { key: 'everyone', name: 'Everyone', initial: 'All', color: 'everyone' },
  { key: 'others', name: 'Others', initial: '', color: 'others' },
] as const;

// Any image will do for the photo components; the app icon is always bundled.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const samplePhoto = require('../../assets/icon.png') as number;

const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const toolbarLabels = { toolbar: 'Formatting', bold: 'Bold', link: 'Link', bullet: 'Bulleted list', number: 'Numbered list', check: 'Checklist', hideKeyboard: 'Hide keyboard', undo: 'Undo', redo: 'Redo' };

export function Gallery({ onBack, onOpenSheetRoute, onOpenModalRoute }: { onBack: () => void; onOpenSheetRoute: () => void; onOpenModalRoute: () => void }) {
  const [screenOn, setScreenOn] = useState(true);
  const [thermometer, setThermometer] = useState(false);
  const [checks, setChecks] = useState(true);
  const [units, setUnits] = useState('metric');
  const [store, setStore] = useState('us');
  const [view, setView] = useState('ingredients');
  const [servings, setServings] = useState(6);
  const [best, setBest] = useState([0, 1, 2, 9, 10, 11]);
  const [moreOpen, setMoreOpen] = useState(false);
  const [photo, setPhoto] = useState<number | null>(null);
  const [sheet, setSheet] = useState(false);
  const [displaySheet, setDisplaySheet] = useState(false);
  const [times, setTimes] = useState({ start: '18:00', end: '' });
  const [dialog, setDialog] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [scopeDialog, setScopeDialog] = useState(false);
  const [calendarView, setCalendarView] = useState<(typeof calendarViews)[number]['key']>('month');
  const [calendarHidden, setCalendarHidden] = useState<string[]>(['e']);
  const [tab, setTab] = useState<(typeof tabs)[number]['key']>('recipes');
  const [cookStep, setCookStep] = useState(2);
  const [viewing, setViewing] = useState(false);
  const [section, setSection] = useState('steps');
  const [amount, setAmount] = useState('250');
  const [unit, setUnit] = useState('g');
  const [pick, setPick] = useState('lardons');

  return (
    <PushedScreen topBar={{ back: { label: 'Back to Home', onPress: onBack }, title: 'Gallery' }}>
      <Text size={15} weight="600" color="ink-muted">
        Every component in every state, next to design/system previews.
      </Text>

      <Section group="Foundations" title="Text styles">
        {(Object.keys(theme.text) as TextVariant[]).map((v) => (
          <Text key={v} variant={v} uppercase={v === 'overline'}>
            {`${v} · ${theme.text[v].fontSize}/${theme.text[v].fontWeight}`}
          </Text>
        ))}
      </Section>

      <Section group="Foundations" title="Icons">
        <PillRow>
          {(Object.keys(iconShapes) as IconName[]).map((name) => (
            <View key={name} className="items-center gap-4">
              <Icon name={name} size="md" />
              <Text variant="tag">{name}</Text>
            </View>
          ))}
        </PillRow>
      </Section>

      <Section group="Actions" title="Button">
        <Button label="Start cooking" icon="play" block />
        <PillRow>
          <Button label="Next step" variant="olive" />
          <Button label="Start timer" variant="honey" />
          <Button label="Cancel" variant="soft" />
          <Button label="Save" variant="olive" size="sm" />
        </PillRow>
        <PillRow>
          <Button label="Add to groceries…" variant="outline" />
          <Button label="Continue with Google" variant="outline" brand="google" />
          <Button label="+ Add a step" variant="dashed" />
          <Button label="Delete recipe" variant="danger" />
          <Button label="This and all future ones" variant="danger-outline" />
        </PillRow>
        <PillRow>
          <Button label="Swap ingredient" variant="tile" />
          <Button label="Add a step" variant="tile" />
        </PillRow>
        <PillRow>
          <Button label="Nothing selected" disabled />
          <Link label="Clear all" />
          <Link label="Delete this recipe" tone="danger" icon="trash" />
        </PillRow>
        <PillRow>
          <Button label="Start cooking" size="lg" />
          <Button label="Save recipe" busy busyLabel="Saving…" />
        </PillRow>
        <View className="flex-row gap-10">
          <View className="min-w-0 flex-1">
            <Button label="Clear done" variant="soft" size="pair" block />
          </View>
          <View className="min-w-0 flex-1">
            <Button label="Clear all" variant="danger-outline" size="pair" block />
          </View>
        </View>
      </Section>

      <Section group="Actions" title="IconButton">
        <View className="rounded-xl bg-peach p-16">
          <PillRow>
            <IconButton icon="back" label="Back" />
            <IconButton icon="share" label="Share recipe" />
            <IconButton icon="close" label="Close" variant="soft" />
            <IconButton icon="plus" label="More servings" variant="olive" />
            <IconButton icon="more" label="More options" variant="square" expanded={false} />
            <IconButton icon="more" label="More options" variant="square" expanded />
            <IconButton icon="plus" label="Add item" variant="olive-square" />
            <IconButton icon="chevron-right" label="Next month" variant="card" />
            <IconButton icon="edit" label="Edit event" variant="round" />
          </PillRow>
        </View>
      </Section>

      <Section group="Actions" title="MemberChip">
        <PillRow wrap={false}>
          <MemberChip name="Gabriel" initial="G" color="honey" pressed onPress={() => undefined} />
          <MemberChip name="Eva" initial="E" color="rose" pressed={false} onPress={() => undefined} />
          <MemberChip name="Everyone" initial="All" color="everyone" pressed onPress={() => undefined} />
          <MemberChip name="Others" initial="" color="others" pressed onPress={() => undefined} />
        </PillRow>
        {/* Spec 070: the calendar header's chips from 600 wide; Eva hidden. */}
        <PillRow>
          <MemberFilterChip name="Gabriel" initial="G" color="honey" pressed onPress={() => undefined} />
          <MemberFilterChip name="Eva" initial="E" color="rose" pressed={false} onPress={() => undefined} />
          <MemberFilterChip name="Everyone" initial="All" color="everyone" pressed onPress={() => undefined} />
          <MemberFilterChip name="Others" initial="" color="others" pressed onPress={() => undefined} />
        </PillRow>
      </Section>

      <Section group="Calendar" title="EventChip and EventBar">
        <View className="gap-8 rounded-lg bg-surface-card p-8">
          <EventChip text="J Baby swim" colors={['sky']} />
          <EventChip text="G·E School night" colors={['honey', 'rose']} />
          <EventChip text="All Labor Day BBQ" colors={['everyone', 'others']} />
          <EventChip text="Dinner at Sam’s" colors={['others']} />
          <MoreCount text="+2" />
          {/* Spec 070: the month's chips from 600 wide. */}
          <EventChip text="J Baby swim" colors={['sky']} size="wide" />
          <MoreCount text="+2" size="wide" />
          <View className="h-control-lg">
            <EventBar text="All Grandma visits" label="Grandma visits, October 16 to October 19" colors={['everyone']} column={5} days={2} lane={0} startsHere endsHere={false} />
          </View>
        </View>
      </Section>

      <Section group="Calendar" title="HourGrid in Swipeable (swipe it)">
        <View style={{ height: GRID_HEIGHT }}>
          <WeekGallery />
        </View>
      </Section>

      <Section group="Calendar" title="Toast (hint) and the add button">
        <View className="flex-row items-center gap-12">
          <View className="flex-1">
            <Toast text="Tap a day to see details. Each color is a family member." actionLabel="Got it" onAction={noop} />
          </View>
          <IconButton variant="fab" icon="plus" iconSize={28} label="Add event" onPress={noop} />
        </View>
      </Section>

      <Section group="Calendar" title="Add sheet: DayChip, SlotChip, TimeRange, MemberPickerChip (spec 041)">
        <View className="flex-row gap-8">
          <DayChip label="Today" sub="Sun 25" selected onPress={noop} />
          <DayChip label="Tomorrow" sub="Mon 26" selected={false} onPress={noop} />
          <DayChip label="Other day" sub="Pick a date" selected={false} onPress={noop} />
        </View>
        <PillRow wrap={false}>
          <SlotChip label="All day" hours="Whole day" selected={false} onPress={noop} />
          <SlotChip label="Afternoon" hours="14–18" selected onPress={noop} />
          <SlotChip label="Evening" hours="18–22" selected onPress={noop} />
        </PillRow>
        <PillRow>
          <MemberPickerChip name="Gabriel" initial="G" color="honey" selected onPress={noop} />
          <MemberPickerChip name="Everyone" initial="All" color="everyone" selected={false} onPress={noop} />
          <MemberPickerChip name="Others" initial="" color="others" selected onPress={noop} />
        </PillRow>
        <TimeRange
          startLabel="Starts"
          endLabel="Ends"
          start={times.start}
          end={times.end}
          onChange={(field, value) => setTimes((t) => ({ ...t, [field]: value }))}
          endWarning={times.end ? undefined : 'Use a time like 18:30.'}
          fallback={{ start: '18:00', end: '19:00' }}
        />
        <DisclosureButton label="More options" sub="Place, repeat, reminder…" expanded={false} onPress={noop} />
        <WeekdayPicker label="On" letters={['S', 'M', 'T', 'W', 'T', 'F', 'S']} names={['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']} value={[6]} onToggle={noop} />
      </Section>

      <Section group="Calendar" title="DateGrid (spec 041)">
        <DateGrid
          title="October 2026"
          weekdays={['S', 'M', 'T', 'W', 'T', 'F', 'S']}
          weeks={[
            [null, null, null, null, 1, 2, 3],
            [4, 5, 6, 7, 8, 9, 10],
          ].map((w) => w.map((d) => (d === null ? null : { date: `2026-10-${String(d).padStart(2, '0')}`, day: d, label: `October ${d}`, today: d === 8, disabled: d < 3 })))}
          selected="2026-10-10"
          onSelect={noop}
          previous={{ label: 'Previous month', onPress: noop }}
          next={{ label: 'Next month', onPress: noop }}
        />
      </Section>

      <Section group="Calendar" title="Event page: MemberBadge, IconRow (spec 042)">
        <View className="flex-row gap-8">
          <MemberBadge name="James" initial="J" color="sky" />
          <MemberBadge name="Everyone" initial="All" color="everyone" />
          <MemberBadge name="Others" initial="" color="others" />
        </View>
        <ListGroup inset>
          <IconRow icon="clock" title="Saturday, Oct 31" sub="Morning · about 09:00–12:00" />
          <IconRow icon="repeat" title="Every Saturday" />
          <IconRow icon="pin" title="Little Notes studio, 4 Elm St" actions={[{ label: 'copy', icon: 'copy', accessibilityLabel: 'Copy Little Notes studio, 4 Elm St', onPress: noop }, { label: 'directions', icon: 'directions', accessibilityLabel: 'Open Little Notes studio, 4 Elm St in Google Maps', onPress: noop }]} />
          <IconRow icon="car" title="Gabriel takes James" />
          <IconRow icon="bell" title="1 hour before" sub="Shows on Home for Gabriel" last />
        </ListGroup>
      </Section>

      <Section group="Calendar" title="Notes: NoteText, NotesSection (spec 073; checklist ticks, spec 075)">
        <NotesSection label="Notes">
          <NoteText
            onOpenLink={noop}
            onToggleCheck={noop}
            blocks={[
              { kind: 'paragraph', spans: [{ kind: 'bold', children: [{ kind: 'text', text: '40 nights' }] }, { kind: 'text', text: '. Arriving December 1 at 15:00, ' }, { kind: 'italic', children: [{ kind: 'text', text: 'leaving January 10' }] }, { kind: 'text', text: '. Info on ' }, { kind: 'link', url: 'https://airbnb.com/help', children: [{ kind: 'text', text: 'airbnb.com/help' }] }, { kind: 'text', text: '.' }] },
              { kind: 'boldLine', spans: [{ kind: 'text', text: 'Bold line (also how a # heading shows)' }] },
              { kind: 'bullet', spans: [{ kind: 'text', text: 'Bulleted item' }] },
              { kind: 'bullet', spans: [{ kind: 'text', text: 'Bulleted item with ' }, { kind: 'bold', children: [{ kind: 'text', text: 'bold' }] }] },
              { kind: 'number', n: 1, spans: [{ kind: 'text', text: 'Numbered item' }] },
              { kind: 'number', n: 2, spans: [{ kind: 'text', text: 'Numbered item' }] },
              { kind: 'check', done: false, line: 8, spans: [{ kind: 'text', text: 'Checklist item' }] },
              { kind: 'check', done: true, line: 9, spans: [{ kind: 'text', text: 'Ticked item' }] },
              { kind: 'check', done: false, line: 10, spans: [{ kind: 'text', text: 'Checklist item' }] },
              {
                kind: 'table',
                align: ['left', 'left', 'right'],
                header: [[{ kind: 'text', text: 'Day' }], [{ kind: 'text', text: 'Who' }], [{ kind: 'text', text: 'Cost' }]],
                rows: [[[{ kind: 'text', text: 'Mon' }], [{ kind: 'text', text: 'Eva' }], [{ kind: 'text', text: '12 €' }]], [[{ kind: 'text', text: 'Tue' }], [{ kind: 'text', text: 'James' }], [{ kind: 'text', text: '8 €' }]]],
              },
              {
                kind: 'table',
                align: ['left', 'left', 'left', 'left'],
                header: [[{ kind: 'text', text: 'Wide table' }], [{ kind: 'text', text: 'scrolls sideways' }], [{ kind: 'text', text: 'when it is wider' }], [{ kind: 'text', text: 'than the note' }]],
                rows: [[[{ kind: 'text', text: 'Each column is as wide' }], [{ kind: 'text', text: 'as its longest cell, up to 240' }], [{ kind: 'text', text: 'then the text wraps onto a second line' }], [{ kind: 'text', text: 'like this one does' }]]],
              },
            ]}
          />
        </NotesSection>
      </Section>

      <Section group="Calendar" title="NoteFormattingToolbar (spec 074): Numbered list on, then with Undo, Redo and Hide keyboard">
        <NoteFormattingToolbar active={{ number: true }} onPress={() => {}} labels={toolbarLabels} />
        <NoteFormattingToolbar active={{ bold: true }} onPress={() => {}} onHideKeyboard={() => {}} history={{ onUndo: () => {}, onRedo: () => {}, canUndo: true, canRedo: false }} labels={toolbarLabels} />
      </Section>

      <Section group="Actions" title="ActionMenu: one of a few options (public pages' language, spec 115)">
        <ActionMenu
          icon="language"
          label="Language"
          items={[
            { label: 'English', onPress: noop, selected: true },
            { label: 'Français', onPress: noop, selected: false },
            { label: 'Español', onPress: noop, selected: false },
          ]}
        />
      </Section>
      <Section group="Reminders" title="CalCard, ReminderRow, ActionMenu (dots), DayChip (start), TimeField (spec 057)">
        <CalCard
          label="Reminders"
          header={
            <Text size={20} weight="900">
              Reminders (5)
            </Text>
          }
          addLabel="New reminder"
          onAdd={noop}
          footer={{ label: 'See all reminders', onPress: noop }}
        >
          <View>
            <ReminderRow
              title="Water the plants"
              detail="Was due Mon"
              member={{ initial: 'G', color: 'honey', name: 'Gabriel' }}
              late="2d late"
              onToggle={noop}
              toggleLabel="Mark done: Water the plants"
              onOpen={noop}
              openLabel="Open Water the plants"
            />
            <ReminderRow title="Book James’s check-up" detail="Done just now" member={{ initial: 'G', color: 'honey', name: 'Gabriel' }} done onToggle={noop} toggleLabel="Mark not done" />
            <ReminderRow
              title="Take the bins out"
              detail="20:00"
              member={{ initial: 'All', color: 'everyone', name: 'Everyone' }}
              repeats="Repeats"
              notes="Has notes"
              onToggle={noop}
              toggleLabel="Mark done: Take the bins out"
              onOpen={noop}
              openLabel="Open Take the bins out"
              last
            />
          </View>
        </CalCard>
        <View className="flex-row gap-8">
          <DayChip align="start" label="Tomorrow" sub="Thu, Nov 12" selected={false} onPress={noop} />
          <DayChip align="start" label="Next week" sub="Wed, Nov 18" selected onPress={noop} />
        </View>
        <View className="flex-row items-center gap-10 rounded-lg bg-surface-card px-16 py-6">
          <Text size={16} weight="800" className="flex-1">
            Set a time
          </Text>
          <TimeField label="Time" value="15:00" onChange={noop} />
        </View>
      </Section>

      <Section group="Reminders" title="TogglePill, ReminderListRow, DayReminderRow (spec 058)">
        <View className="flex-row gap-8">
          <TogglePill label="Reminders" icon="alarm" selected onPress={noop} />
          <TogglePill label="Reminders" icon="alarm" onPress={noop} />
        </View>
        <EventListGroup heading="Today · Wed, Nov 11">
          <ReminderListRow
            item={{ key: 'a', title: 'Water the plants', sub: 'Gabriel · was due Mon', late: '2d late', done: false, future: false, toggleLabel: 'Mark done: Water the plants', label: 'Water the plants' }}
            onToggle={noop}
            onOpen={noop}
          />
          <ReminderListRow
            item={{ key: 'b', title: 'Book James’s check-up', sub: 'Done just now', late: null, done: true, future: false, toggleLabel: 'Mark not done: Book James’s check-up', label: 'Book James’s check-up' }}
            onToggle={noop}
            onOpen={noop}
          />
          <ReminderListRow
            item={{ key: 'c', title: 'Take the bins out', sub: '20:00 · Gabriel', late: null, done: false, future: true, toggleLabel: 'Mark done: Take the bins out', label: 'Take the bins out' }}
            onToggle={noop}
            onOpen={noop}
            last
          />
        </EventListGroup>
        <DayReminderRow
          item={{ key: 'd', title: 'Pay the daycare', sub: 'Any time · Eva', late: null, done: false, future: false, toggleLabel: 'Mark done: Pay the daycare', label: 'Pay the daycare' }}
          onToggle={noop}
          onOpen={noop}
        />
      </Section>

      <Section group="Reminders" title="CheckinRow, QuestionProgress, Callout (context), ChoiceRow (spec 082)">
        <CheckinRow title="2-minute check-in" detail="Cooking mode and groceries · 5 questions" tag="+1 month" onOpen={noop} openLabel="Open the 2-minute check-in" onMenu={noop} menuLabel="More for the check-in" />
        <CheckinRow title="2-minute check-in" detail="Back tomorrow" snoozed="Snoozed" onOpen={noop} openLabel="Open the 2-minute check-in" onMenu={noop} menuLabel="More for the check-in" last />
        <View className="flex-row items-center gap-12">
          <QuestionProgress count={5} current={1} label="Question 2 of 5" />
          <QuestionProgress thin count={6} current={0} label="Step 1 of 6" />
        </View>
        <Callout variant="context" icon="clock" text="You’ve used cooking mode on 6 days lately" />
        <ChoiceGroup label="Rating from 1 to 5">
          <ChoiceRow label="Useful" mark={{ number: 3 }} selected={false} onPress={noop} />
          <ChoiceRow label="Very useful" mark={{ number: 4 }} selected onPress={noop} />
        </ChoiceGroup>
        <ChoiceGroup label="Where?">
          <ChoiceRow label="On paper" mark="radio" selected onPress={noop} />
          <ChoiceRow label="In an app" mark="radio" selected={false} onPress={noop} />
        </ChoiceGroup>
        <ChoiceGroup label="Pick up to 2" multiple>
          <ChoiceRow label="Timers" mark="checkbox" selected onPress={noop} />
          <ChoiceRow label="Big text" mark="checkbox" selected onPress={noop} />
          <ChoiceRow label="Screen on" mark="checkbox" selected={false} dimmed onPress={noop} />
        </ChoiceGroup>
        <ChoiceGroup label="Did you know?" row>
          <ChoiceRow label="Yes" size="pill" selected onPress={noop} />
          <ChoiceRow label="No" size="pill" selected={false} onPress={noop} />
        </ChoiceGroup>
        <CheckinOutcome tone="done" iconLabel="Done" title="Thanks, that really helps" body="Your answers go straight into what we build next for your family." reward={{ title: '+1 month free' }} footnote="Next check-in in about 2 weeks." />
      </Section>

      <Section group="Actions" title="Pill">
        <PillRow>
          <FilterButton label="Filters · 1" />
          <Pill label="In season" selected />
          <Pill label="Under 30 min" />
          <Pill label="Lists" opens />
          <Pill label="Weeknight dinners" opens selected />
        </PillRow>
        <PillRow>
          <Choice label="Classic" selected />
          <Choice label="Vegetarian" />
          <PersonPill label="Gabriel" initial="G" color="honey" />
        </PillRow>
      </Section>

      <Section group="Actions" title="RemovablePill (spec 083)">
        <PillRow>
          <RemovablePill label="Cooking mode · used a lot" removeLabel="Remove Cooking mode, used a lot" onRemove={() => undefined} />
          <AddPill label="+ Add questions" />
        </PillRow>
      </Section>

      <Section group="Display" title="Tag">
        <PillRow>
          <Tag label="Variant" tone="sage" />
          <Tag label="To buy" tone="warn" />
          <Tag label="+1" tone="honey" />
          <Tag label="Latest recipe" tone="white" />
          <MetaButton icon="recipes" label="Weeknight dinners" onPress={noop} />
          <Tag label="Tip" tone="soft" />
        </PillRow>
        <PillRow>
          <Meta label="1 h 10" />
          <Meta label="Best Oct – Mar" />
          <Meta label="La Cuisine de Mamie · p. 48" icon="book" accessibilityLabel="Source: La Cuisine de Mamie, page 48" tone="sage" />
          <Meta label="2 to buy" tone="warn" />
        </PillRow>
      </Section>

      <Section group="Display" title="ScopeTag (spec 100)">
        <PillRow>
          <ScopeTag scope="you" label="Just for you" />
          <ScopeTag scope="family" label="Whole family" />
        </PillRow>
      </Section>

      <Section group="Display" title="PlanStatusCard and PriceCard (spec 102)">
        <PlanStatusCard tone="honey" title="Free until January 3" body="Every feature, for everyone in your family." progress={{ value: 0.4, label: '12 days left' }} />
        <PlanStatusCard tone="sage" title="Subscribed" body="By Gabriel · renews January 3." />
        <PlanStatusCard tone="warn" title="Free period ended" body="Nothing is deleted." />
        <PriceCard price="$3" perMonth="per month for the whole family" loadingLabel="Loading the price…" benefits={[{ icon: 'people', text: 'Everyone in your family, on every device' }, { icon: 'calendar', text: 'Family plans, to-dos, recipes and groceries' }]}>
          <Button label="Subscribe" size="lg" block onPress={noop} />
        </PriceCard>
        <PriceCard price={null} perMonth="per month for the whole family" loadingLabel="Loading the price…" benefits={[]} />
      </Section>

      <Section group="Display" title="IconTile">
        <PillRow>
          <IconTile icon="swap" tone="sage" />
          <IconTile icon="plus" tone="honey" />
          <IconTile letters="C" tone="peach" />
          <IconTile letters="Ge" tone="soft" />
          <IconTile icon="chat" tone="sage" iconColor="oliveDeep" round />
          <IconTile icon="gift" tone="honey" round />
          <IconTile icon="sun" tone="soft" round />
        </PillRow>
      </Section>

      <Section group="Display" title="GiftCard (spec 107)">
        <View className="flex-row gap-12">
          <View className="flex-1">
            <GiftCard layout="box" name="Wooden balance bike" shop="Le Petit Atelier" price="$129" mostWanted="Most wanted" onPress={noop} />
          </View>
          <View className="flex-1">
            <GiftCard layout="box" name="Rainbow stacker" shop="woodtoys.co" price="$64" taken="Taken" progress="$45 of $64" onPress={noop} />
          </View>
        </View>
        <GiftCard layout="row" name="Board books, set of 4" shop="bookshop.org" price="$32" mostWanted="Most wanted" onPress={noop} />
        <GiftCard layout="row" name="Bath boats" shop={null} price={null} taken="Taken by Eva" onPress={noop} />
      </Section>

      <Section group="Display" title="GiftCard on the guest page (spec 108)">
        <View className="flex-row gap-12">
          <View className="flex-1">
            <GiftCard layout="box" name="Swimming lessons" shop={null} price="$180" progress="$45 of $180" raised={0.25} footer={<Button label="Chip in" variant="olive" size="compact" block onPress={noop} />} />
          </View>
          <View className="flex-1">
            <GiftCard layout="box" name="Wooden balance bike" shop="Le Petit Atelier" price="$129" mostWanted="Most wanted" footer={<Button label="I’m getting this" variant="olive" size="compact" onPress={noop} />} />
          </View>
        </View>
        <GiftCard layout="row" name="Board books, set of 4" shop="bookshop.org" price="$32" footer={<Button label="I’m getting this" variant="olive" size="compact" onPress={noop} />} />
      </Section>

      <Section group="Inputs" title="AmountPills (spec 108)">
        <GalleryAmountPills />
      </Section>

      <Section group="Inputs" title="ValueActionRow, DisclosureRow (spec 108)">
        <GalleryValueRows />
      </Section>

      <Section group="Inputs" title="PhotoStrip (spec 107)">
        <GalleryPhotoStrip />
      </Section>

      <Section group="Inputs" title="ChipInWayRow (spec 107)">
        <ChipInWayRow
          app="PayPal"
          tone="sky"
          removeLabel="Remove PayPal"
          onRemove={noop}
          field={{ label: 'PayPal.Me name', value: 'ourcocon', placeholder: 'yourname', hint: 'Guests get a button that opens PayPal with the amount filled in.' }}
        />
        <ChipInWayRow
          app="Wero"
          tone="peach"
          removeLabel="Remove Wero"
          onRemove={noop}
          field={{ label: 'Phone or email you use with Wero', value: '12', placeholder: 'Phone or email', warning: 'Enter a phone number or an email.' }}
        />
      </Section>

      <Section group="Controls" title="WatchedButton (spec 109)">
        <PillRow>
          <WatchedButton label="Mark Dune: Part Two as watched today" done={false} onPress={noop} />
          <WatchedButton label="Already marked watched today" done onPress={noop} />
        </PillRow>
      </Section>

      <Section group="Display" title="ListCard (spec 112)">
        <ListCard layout="tile" name="Our Christmas week, film by film" meta="Les Martin · 14 titles · 38 follow" posters={[]} onPress={noop} />
        <ListCard layout="row" name="Studio Ghibli, in order" meta="totoro_fan · Trakt · 23 titles · ♥ 5.8k" posters={[]} tag="Following" onPress={noop} />
        <ListCard layout="compact" name="Friday film club, ages 8+" meta="The Nguyen cocon · 42 titles · 120 follow" posters={[]} selected onPress={noop} />
        <ListCard layout="tile" shape="square" name="Our Christmas baking" meta="Les Martin · 12 recipes · 38 follow" posters={[]} onPress={noop} />
      </Section>

      <Section group="Display" title="PosterTile (spec 112)">
        <PillRow>
          <View className="w-1/3">
            <PosterTile title="Klaus" sub="2019" poster={null} addLabel="Add Klaus to one of your lists" onAdd={noop} />
          </View>
          <View className="w-1/3">
            <PosterTile title="Elf" sub="2003" poster={null} addLabel="Add Elf to one of your lists" onAdd={noop} disabled />
          </View>
        </PillRow>
      </Section>

      <Section group="Display" title="PublicItemRow (spec 115)">
        <View className="rounded-xl bg-surface-card px-12">
          <PublicItemRow kind="recipe" name="Gingerbread house" meta="1 h 45 · Serves 8" onPress={noop} add={{ label: 'Save Gingerbread house to our recipes', onPress: noop }} />
          <PublicItemRow kind="recipe" name="Sablés de Noël" meta="40 min · Serves 8" note="In our recipes" tone="honey" onPress={noop} saved="Sablés de Noël saved" />
          <PublicItemRow kind="gift" name="Folding table for four" meta="$129 · Kave Home" tone="sage" add={{ label: 'Add Folding table for four to one of your lists', onPress: noop, disabled: true }} last />
        </View>
        <PublicItemRow kind="recipe" card name="Bûche au chocolat" meta="1 h 20 · Serves 10" onPress={noop} add={{ label: 'Save Bûche au chocolat to our recipes', onPress: noop }} />
        <PublicItemRow kind="recipe" card selected name="Leek gratin" meta="55 min · Serves 6" note="The Nguyen cocon" tone="sage" onPress={noop} add={{ label: 'Save Leek gratin to our recipes', onPress: noop }} />
      </Section>

      <Section group="Display" title="ListTypeIcon (spec 105)">
        <PillRow>
          <ListTypeIcon kind="groceries" />
          <ListTypeIcon kind="classic" />
          <ListTypeIcon kind="gift" />
          <ListTypeIcon kind="movie" />
          <ListTypeIcon kind="recipe" />
        </PillRow>
        <ListGroup>
          <ListRow title="Groceries" sub="7 items to buy · Eva is shopping" leading={{ kind: 'list', list: 'groceries' }} action={{ icon: 'more-vertical', accessibilityLabel: 'More for Groceries', onPress: noop }} />
          <ListRow
            title="Weekend jobs"
            sub="3 of 7 done"
            leading={{ kind: 'list', list: 'classic' }}
            hits={{ lines: [{ pre: 'Fix the ', hit: 'tap washer', post: ' in the bathroom' }], more: '+1 more in this list' }}
            action={{ icon: 'more-vertical', accessibilityLabel: 'More for Weekend jobs', onPress: noop }}
            last
          />
        </ListGroup>
      </Section>

      <Section group="Display" title="ActivityRow">
        <LatestActivityCard
          title="Latest activity"
          toggle={<SegmentedControl variant="pill" label="Show" segments={[{ key: 'all', label: 'All' }, { key: 'ai', label: 'AI only' }]} value="all" onChange={noop} />}
          footer={<Link label="See all activity" onPress={noop} />}
        >
          <View role="list">
            <ActivityRow badge={{ kind: 'person', initial: 'E', color: 'rose' }} title="Eva edited Leek & bacon quiche" sub="Recipes · 1 day ago" last />
          </View>
        </LatestActivityCard>
        <View role="list">
          <ActivityRow
            badge={{ kind: 'ai', label: 'AI', color: 'rose' }}
            title="Eva added Pumpkin soup"
            sub="Recipes · via ChatGPT · 1 h ago"
            action={{ label: 'Undo', accessibilityLabel: 'Undo: Eva added Pumpkin soup', onPress: noop }}
          />
          <ActivityRow badge={{ kind: 'person', initial: 'G', color: 'honey' }} title="Gabriel ticked 4 items" sub="Groceries · 2 h ago" />
          <ActivityRow badge={{ kind: 'ai', label: 'AI', color: 'honey' }} title="Gabriel added 6 items" sub="Undone by Eva" last />
        </View>
      </Section>

      <Section group="Display" title="StatTile">
        <View className="flex-row gap-12">
          <StatTile icon="groceries" value={7} label="to buy" tone="honey" onPress={noop} className="flex-1" />
          <StatTile icon="recipes" value={32} label="family recipes" tone="sage" onPress={noop} className="flex-1" />
        </View>
      </Section>

      <Section group="Home" title="Home v2 (spec 096): QuickButton, HomeCard, MultiDayBlock, rows, HomeRecipeCard">
        <View className="flex-row gap-10">
          <QuickButton icon="calendar" tone="honey" value={5} label="plans" onPress={noop} className="min-w-0 flex-1" />
          <QuickButton icon="todo" tone="sage" value={4} label="to-dos" onPress={noop} className="min-w-0 flex-1" />
          <QuickButton icon="groceries" tone="peach" value={0} label="to buy" onPress={noop} className="min-w-0 flex-1" />
        </View>
        <HomeCard title="Today’s plans" icon="calendar" tone="honey" footer={<HomeCardFooter label="See all 5 plans today" onPress={noop} />}>
          <MultiDayBlock
            onOpen={noop}
            groups={[
              { type: 'trip', label: 'Trips', items: [{ key: 't1', name: 'Biarritz trip', detail: ' · day 2 of 3 · Everyone', label: 'Biarritz trip · day 2 of 3 · Everyone' }] },
              { type: 'birthday', label: 'Birthdays', items: [{ key: 'b1', name: 'Grandma’s birthday', detail: '', label: 'Grandma’s birthday' }] },
              { type: 'other', label: 'Several days', items: [{ key: 'o1', name: 'School holidays', detail: ' · until Jan 4 · James', label: 'School holidays · until Jan 4 · James' }] },
            ]}
          />
          <View role="list">
            <EventListRow size="home" onPress={noop} event={{ key: 'e1', title: 'Baby swim class', sub: '10:30 · Gabriel takes James', tag: { label: 'Now', tone: 'honey' }, initials: 'J', colors: ['mint'], label: 'Baby swim class' }} />
            <EventListRow size="home" onPress={noop} last event={{ key: 'e2', title: 'Lunch by the beach', sub: '13:00 · Everyone', tag: null, initials: 'All', colors: ['everyone'], label: 'Lunch by the beach' }} />
          </View>
        </HomeCard>
        <HomeCard title="My to-dos" icon="todo" tone="sage" footer={<HomeCardFooter label="See all to-dos" onPress={noop} />}>
          <ReminderRow size="home" title="Water the plants" detail="Was due Mon" late="2d late" onToggle={noop} toggleLabel="Mark done: Water the plants" onOpen={noop} openLabel="Open Water the plants" />
          <ReminderRow size="home" title="Take the bins out" detail="20:00" onToggle={noop} toggleLabel="Mark done: Take the bins out" onOpen={noop} openLabel="Open Take the bins out" last />
        </HomeCard>
        <HomeCard title="Latest activity" icon="pulse" tone="stone" footer={<HomeCardFooter label="See all activity" onPress={noop} />}>
          <ActivityRow compact badge={{ kind: 'person', initial: 'E', color: 'rose' }} title="Eva added Spa afternoon" sub="Plans · via ChatGPT · 1 h ago" action={{ label: 'Undo', accessibilityLabel: 'Undo Eva added Spa afternoon', onPress: noop }} last />
        </HomeCard>
        <HomeCard title="Nothing yet" icon="calendar" tone="honey" footer={<HomeCardFooter label="See all plans" onPress={noop} />}>
          <HomeCardEmpty title="Nothing planned today." next="Next up: Yoga, Friday evening." />
        </HomeCard>
        <HomeRecipeCard state="latest" chip="Latest recipe" title="Leek & bacon quiche" info="Added by Eva · 1 day ago" openLabel="Open Leek & bacon quiche" onPress={noop} />
        <HomeRecipeCard state="tonight" chip="Tonight" title="Pumpkin soup" info="Start at 18:45 · ready by 19:30" openLabel="Open Pumpkin soup" onPress={noop} />
        <HomeCarousel label="2 recipes cooking">
          {(['Leek & bacon quiche', 'Pumpkin soup'] as const).map((title, i) => (
            <HomeRecipeCard
              key={title}
              state="cooking"
              chip={`Cooking · step ${i ? 1 : 3}`}
              title={title}
              info={i ? 'Gabriel · started 5 min ago' : 'Timer: 12:40 left'}
              infoIsTimer={!i}
              openLabel={`Resume ${title}`}
              onPress={noop}
              width={HOME_CAROUSEL_CARD}
              menu={{
                label: `More options for ${title}`,
                closeLabel: `Close options for ${title}`,
                resume: { label: 'Resume', accessibilityLabel: `Resume ${title}`, onPress: noop },
                done: { label: 'Done', accessibilityLabel: `Done cooking ${title}`, onPress: noop },
                stop: { label: 'Stop', accessibilityLabel: `Stop cooking ${title}`, onPress: noop },
              }}
            />
          ))}
        </HomeCarousel>
      </Section>

      <Section group="Display" title="AppTile">
        <AppGrid
          label="Apps"
          apps={[
            { key: 'calendar', icon: 'calendar', name: 'Calendar', detail: '3 today', onPress: noop },
            { key: 'recipes', icon: 'recipes', name: 'Recipes', detail: '48 recipes', onPress: noop },
            { key: 'groceries', icon: 'groceries', name: 'Groceries', detail: '7 to buy', onPress: noop },
            { key: 'timers', icon: 'timer', name: 'Timers', detail: 'None running', onPress: noop },
            { key: 'future', icon: 'more', name: 'A future app', detail: 'Wraps to a new row', onPress: noop },
          ]}
        />
      </Section>

      <Section group="Display" title="ResultTile">
        <View className="flex-row gap-10">
          <ResultTile value="1¼" label="cups" main className="flex-1" />
          <ResultTile value="20" label="tablespoons" className="flex-1" />
        </View>
        <Card tone="sage">
          <Text size={16} weight="900">
            Recipe × 1.25 → about 7½ servings
          </Text>
        </Card>
        <Card tone="ink">
          <Text size={18} weight="900" color="on-olive">
            Keep your family's recipes together
          </Text>
          <Text size={15} weight="600" color="on-ink">
            Save this quiche to your own Our Cocon.
          </Text>
          <Button label="Save to my Our Cocon" variant="honey" block onPress={noop} />
        </Card>
      </Section>

      <Section group="Display" title="Callout">
        <Callout variant="tip" label="Chef's tip" text="Chill the lined pan for 10 minutes so the edges don't shrink." />
        <Callout variant="temp" label="Temperature check:" text="the center should reach 71 °C (160 °F) and barely wobble." />
        <Callout variant="ai" label="AI" text="Faster: tell your AI assistant “Save Grandma's quiche to Our Cocon”." />
        <Callout variant="info" icon="view-only" text="View only. Anyone with the link can read this recipe." />
        <Callout variant="warn" text="You're offline. You can read, but changes need a connection." />
      </Section>

      <Section group="Display" title="Avatar">
        <PillRow>
          <AvatarStack members={[...family]} moreLabel={(n) => `+${n}`} label="Gabriel, Alex and Mia" />
          <Avatar initial="G" color="honey" size="lg" />
          <Avatar initial="Ev" color="rose" size="lg" />
          <Avatar initial="E" color="rose" size="xl" />
          <Avatar initial="A" color="everyone" size="sm" />
        </PillRow>
      </Section>

      <Section group="Controls" title="ColorSwatch">
        <ColorSwatch
          label="My color"
          onSelect={noop}
          options={[
            { color: 'honey', state: 'selected', initial: 'G', accessibilityLabel: 'Honey, your color' },
            { color: 'rose', state: 'taken', initial: 'E', accessibilityLabel: 'Rose, taken' },
            { color: 'sky', state: 'taken', initial: 'J', accessibilityLabel: 'Sky, taken' },
            ...(['mint', 'lilac', 'peach', 'pistachio', 'clay'] as const).map((color) => ({ color, state: 'free' as const, accessibilityLabel: `${color}, free` })),
          ]}
        />
      </Section>

      <Section group="Controls" title="ColorSwatch round (spec 084)">
        <ColorSwatch
          variant="round"
          label="Your colour"
          onSelect={noop}
          options={[
            { color: 'honey', state: 'taken', initial: 'G', caption: 'Gabriel', accessibilityLabel: 'Honey, taken by Gabriel' },
            { color: 'rose', state: 'selected', caption: 'Rose', accessibilityLabel: 'Rose' },
            ...(['sky', 'mint', 'lilac', 'peach', 'pistachio', 'clay'] as const).map((color) => ({ color, state: 'free' as const, caption: color, accessibilityLabel: color })),
          ]}
        />
      </Section>

      <Section group="Controls" title="InviteQr (spec 086)">
        <InviteQr value="https://app.ourcocon.com/join/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" label="QR code to scan in person" />
      </Section>
      <Section group="Controls" title="CodeInput (spec 084)">
        <CodeInput label="Invite code" value="4829" onChange={noop} digitLabel={(n) => `Digit ${n}`} hint="Pasting the whole link works too." />
        <CodeInput label="Invite code" value="123456" onChange={noop} digitLabel={(n) => `Digit ${n}`} warning="We can't find that code. Check the numbers or ask for the link." />
      </Section>

      <Section group="Display" title="StatusBanner">
        <StatusBanner message="Added to the family list" actionLabel="Undo" onAction={noop} />
        <StatusBanner tone="warn" message="Couldn't undo. Check your connection and try again." />
        <StatusBanner tone="warn" message="You're offline. You can read, but changes need a connection." />
        <StatusBanner tone="honey" message="Your free month ends on January 3. Subscribe to keep adding things." onPress={noop} pressHint="Opens the subscription" />
        <StatusBanner tone="warn" message="Your free period has ended. Subscribe to keep adding things." onPress={noop} pressHint="Opens the subscription" />
        <PillRow>
          <Presence label="Mia is shopping" />
          <AwakeChip label="Screen stays on" />
        </PillRow>
      </Section>

      <Section group="Display" title="WaitingOverlay (spec 095)">
        <Button
          label="Show for 3 seconds"
          variant="soft"
          onPress={() => {
            setWaiting(true);
            setTimeout(() => setWaiting(false), 3000);
          }}
        />
        <WaitingOverlay visible={waiting} title="Setting up your subscription…" body="This can take a few seconds. Keep the app open." />
      </Section>

      <Section group="Display" title="LoadingScreen">
        <View className="relative aspect-square overflow-hidden rounded-xl">
          <LoadingScreen label="Loading" />
        </View>
      </Section>

      <Section group="Inputs" title="Switch">
        <ListGroup inset>
          <SettingRow label="Keep screen on while cooking" hint="So it doesn't lock with floury hands" value={screenOn} onValueChange={setScreenOn} />
          <SettingRow label="I have a thermometer" hint="Off: hides temperature checks in steps" value={thermometer} onValueChange={setThermometer} />
          <SettingRow label="Thermometer checks" changedHint="Changed for this recipe" resetLabel="Reset" onReset={noop} value={checks} onValueChange={setChecks} last />
        </ListGroup>
        <SettingRow boxed label="Make my own dough" hint="Adds 3 ingredients and 1 step" value={screenOn} onValueChange={setScreenOn} />
      </Section>

      <Section group="Inputs" title="SegmentedControl">
        <SegmentedControl label="Units" segments={[{ key: 'metric', label: 'Metric · g, ml, °C' }, { key: 'imperial', label: 'Imperial · oz, °F' }]} value={units} onChange={setUnits} />
        <SegmentedControl label="Store" variant="pill" segments={[{ key: 'us', label: 'US' }, { key: 'eu', label: 'Europe' }]} value={store} onChange={setStore} />
        <SegmentedControl label="Recipe" variant="tabs" segments={[{ key: 'ingredients', label: 'Ingredients · 9' }, { key: 'steps', label: 'Steps · 6' }]} value={view} onChange={setView} />
        <SegmentedControl label="Calendar view" variant="hug" segments={[{ key: 'month', label: 'Month' }, { key: 'week', label: 'Week' }, { key: 'day', label: 'Day' }]} value="week" onChange={noop} />
        <SegmentedSettingRow
          label="Units"
          aside={units === 'metric' ? '250 g · 200 ml · 180 °C' : '1 cup · 7 oz · 350 °F'}
          segments={[{ key: 'metric', label: 'Metric' }, { key: 'imperial', label: 'Imperial' }]}
          value={units}
          onChange={setUnits}
          last
        />
      </Section>

      <Section group="Calendar" title="MiniMonth and ComingUpRow (spec 070)">
        <View className="gap-14" style={{ width: theme.layout.dayAside }}>
          <MiniMonth title="October" weekdays={['S', 'M', 'T', 'W', 'T', 'F', 'S']} days={galleryMiniMonth} onPress={noop} />
          <ComingUpRow weekday="Mon" num="26" text="Run · Baby yoga" label="Monday October 26: Run · Baby yoga" onPress={noop} />
          <ComingUpRow weekday="Tue" num="27" text="Nothing planned" label="Tuesday October 27: Nothing planned" onPress={noop} />
        </View>
      </Section>

      <Section group="Inputs" title="Stepper">
        <Card className="flex-row items-center gap-8 py-12 pl-16 pr-12">
          <Text variant="labelLg" className="flex-1">
            Servings
          </Text>
          <Stepper value={servings} onChange={setServings} decreaseLabel="Fewer servings" increaseLabel="More servings" />
          <IconButton icon="more" label="More options" variant="square" expanded={moreOpen} onPress={() => setMoreOpen(!moreOpen)} className="ml-4" />
        </Card>
      </Section>

      <Section group="Inputs" title="TextField">
        <SearchField label="Search recipes" placeholder="Search recipes or ingredients" />
        <TextField label="Recipe name" defaultValue="Leek & bacon quiche" />
        <TextField label="Short description" multiline defaultValue="Silky custard, sweet leeks and a crisp, buttery crust." hint="One sentence that makes people hungry." counter="54 / 140" />
        <TextField label="Unit" size="sm" placeholder="Unit?" warning="Pick a unit so we can convert and scale it." />
      </Section>

      <Section group="Inputs" title="AmountField">
        <AmountField label="2. How much do you have?" value={amount} onChangeText={setAmount} unit={unit} units={['g', 'kg', 'oz', 'lb']} onUnitChange={setUnit} unitLabel={(u) => u} unitA11y="Unit" />
        <AmountField label="Convert" size="xl" value="" onChangeText={noop} unit="ml" units={['ml']} onUnitChange={noop} unitLabel={(u) => u} unitA11y="Unit" hint="Enter how much you have" />
      </Section>

      <Section group="Display" title="Timeline">
        <Timeline
          label="How your free time works"
          items={[
            { title: 'Today', line: 'Every feature, for everyone you invite.' },
            { title: 'Day 25', line: 'We remind you by email and in the app.' },
            { title: 'Day 30', line: 'Keep going for $3 a month, or stop. Your recipes stay yours.' },
          ]}
        />
      </Section>
      <Section group="Inputs" title="RadioCard">
        <View role="radiogroup" aria-label="Which ingredient?" className="gap-8">
          <RadioCard label="Leeks" value="2 (300 g)" selected={pick === 'leeks'} onPress={() => setPick('leeks')} />
          <RadioCard label="Bacon lardons" value="200 g" selected={pick === 'lardons'} onPress={() => setPick('lardons')} />
        </View>
        <View role="radiogroup" aria-label="Your AI assistant" className="gap-8">
          <RadioCard label="Claude" sub="Same as Gabriel · about a minute" tile={{ letters: 'C', tone: 'peach' }} selected={pick === 'claude'} onPress={() => setPick('claude')} />
          <RadioCard label="Gemini" sub="Takes about a minute" tile={{ letters: 'Ge', tone: 'soft' }} selected={pick === 'gemini'} onPress={() => setPick('gemini')} />
          <RadioCard label="1 month free" sub="The standard start" size="lg" selected={pick === 'standard'} onPress={() => setPick('standard')} />
          <RadioCard
            label="Up to 6 months free"
            tag="37 places left"
            sub="Answer a few quick questions every 2 weeks about how your family uses the app. Each check-in adds a free month, up to 6."
            size="lg"
            selected={pick === 'founders'}
            onPress={() => setPick('founders')}
          />
        </View>
      </Section>

      <Section group="Inputs" title="MonthPicker">
        <MonthPicker label="Best months" monthLabels={months} value={best} onChange={setBest} hint="Leave empty if it's good all year." />
      </Section>

      <Section group="Inputs" title="PhotoField">
        <PhotoField
          source={photo}
          addLabel="Add a photo (optional)"
          onAdd={() => setPhoto(samplePhoto)}
          changeLabel="Change photo"
          onChange={noop}
          removeLabel="Remove"
          onRemove={() => setPhoto(null)}
          photoLabel="Recipe photo"
          paste={{ label: 'Paste a photo', onPress: noop }}
        />
        <PhotoField source={samplePhoto} addLabel="Add a photo (optional)" onAdd={noop} changeLabel="Change photo" onChange={noop} removeLabel="Remove" onRemove={noop} photoLabel="Recipe photo" busyLabel="Uploading photo…" />
      </Section>

      <Section group="Inputs" title="PhotoCrop">
        <View className="overflow-hidden rounded-xl">
          <PhotoCrop
            source={samplePhoto}
            image={{ width: 1024, height: 1024 }}
            title="Fit your photo"
            hint="Drag to choose what shows in the header."
            zoomInLabel="Zoom in"
            zoomOutLabel="Zoom out"
            confirmLabel="Use photo"
            onConfirm={noop}
            cancelLabel="Cancel"
            onCancel={noop}
          />
        </View>
      </Section>

      <Section group="Inputs" title="IngredientEditCard">
        <IngredientEditCard
          name="Leeks"
          onNameChange={noop}
          nameLabel="Ingredient name"
          quantity="2"
          onQuantityChange={noop}
          quantityLabel="Quantity"
          unit="pieces"
          unitPlaceholder="Unit"
          unitLabel="Unit"
          onUnitPress={noop}
          weight={{ value: '150', onChange: noop, label: 'Weight of one (g)', prefix: 'each ≈', suffix: 'g' }}
          removeLabel="Remove Leeks"
          onRemove={noop}
        />
        <IngredientEditCard
          name="Heavy cream"
          onNameChange={noop}
          nameLabel="Ingredient name"
          quantity="300"
          onQuantityChange={noop}
          quantityLabel="Quantity"
          unit={null}
          unitPlaceholder="Unit?"
          unitLabel="Unit"
          onUnitPress={noop}
          removeLabel="Remove Heavy cream"
          onRemove={noop}
          warning="Pick a unit so we can convert and scale it."
          warningField="unit"
        />
      </Section>

      <Section group="Inputs" title="TokenEditor">
        <TokenEditor
          label="Instructions"
          parts={['In a large pan, melt ', { chip: 'Butter', tone: 'sage' }, ' over medium heat. Add ', { chip: 'Leeks', tone: 'sage' }, ' and bake at ', { chip: '180 °C (350 °F)', tone: 'sage' }, '.']}
          value="In a large pan, melt Butter over medium heat. Add Leeks and bake at 180 °C (350 °F)."
          onChangeText={noop}
          hint="Type @ or tap below to insert an ingredient. Its amount fills in and scales by itself."
        />
        <TokenEditor
          label="Instructions"
          parts={['Top with ', { chip: 'Missing ingredient', tone: 'warn' }, '.']}
          value="Top with Missing ingredient."
          onChangeText={noop}
          warning="This ingredient was removed. Delete the chip or add it back."
        />
      </Section>

      <Section group="Inputs" title="ShareTile">
        <View className="flex-row gap-10">
          <ShareTile label="Message" icon="message" tone="honey" onPress={noop} />
          <ShareTile label="Email" icon="mail" onPress={noop} />
          <ShareTile label="More" icon="more" disabled onPress={noop} />
        </View>
      </Section>

      <Section group="Inputs" title="LinkField">
        <LinkField label="Link" value="app.ourcocon.com/r/rK7tqlS2_V5nEAVmNnzl4rjI" actionLabel="Copy link" onAction={noop} />
        <LinkField label="Link" value="Creating link…" actionLabel="Copy link" actionDisabled onAction={noop} />
      </Section>

      <Section group="Inputs" title="ToggleTile">
        <View className="flex-row gap-8">
          <ToggleTile label="Timer" selectedLabel="Timer ✓" selected onPress={noop} />
          <ToggleTile label="Temperature check" selectedLabel="Temperature check ✓" selected={false} onPress={noop} />
        </View>
      </Section>

      <Section group="Lists and cards" title="RecipeSummary">
        <RecipeSummary name="Leek & bacon quiche" sub="From the Demanges family" photoLabel="Recipe photo" />
      </Section>

      <Section group="Lists and cards" title="StepEditCard">
        <StepEditCard number={1} expanded={false} title="Preheat and line" badges={['Tip']} openLabel="Step 1, Preheat and line. Tap to edit." onOpen={noop} />
        <StepEditCard number={2} expanded={false} title="Blind bake" badges={['12 min']} openLabel="Step 2, Blind bake. Tap to edit." onOpen={noop} />
        <StepEditCard number={3} expanded title="Cook the filling" openLabel="Step 3" onOpen={noop} header={<Text weight="800">Cook the filling</Text>}>
          <StepPreview label="Preview">
            <StepText compact parts={['…melt ', { amount: '20 g butter' }, ' over medium heat. Add ', { amount: '2 leeks (300 g)' }, ' finely sliced…']} />
          </StepPreview>
          <StepNote text="Temperature check: center reaches 71 °C (160 °F)" />
        </StepEditCard>
        <StepEditCard number={5} expanded={false} title="Bake" badges={['35 min', 'Temp check', 'Photo']} openLabel="Step 5, Bake. Tap to edit." onOpen={noop} attention />
      </Section>

      <Section group="Lists and cards" title="ReorderList">
        <ReorderGallery />
      </Section>

      <Section group="Lists and cards" title="ListRow">
        <ListGroup title="Dairy & eggs">
          <ListRow
            title="Heavy cream"
            titleDetail={{ text: '1 pint carton', note: '(need 300 ml)' }}
            sub="For Leek & bacon quiche"
            leading={{ kind: 'checkbox', checked: false }}
            action={{ icon: 'more-vertical', accessibilityLabel: 'Edit Heavy cream', onPress: noop }}
            onPress={noop}
          />
          <ListRow
            title="Sourdough loaf"
            titleDetail={{ text: '1' }}
            sub="Added by Gabriel"
            done
            leading={{ kind: 'checkbox', checked: true }}
            action={{ icon: 'more-vertical', accessibilityLabel: 'Edit Sourdough loaf', onPress: noop }}
            onPress={noop}
          />
          <ListRow title="Leek quiche" sub="1 h 10" leading={{ kind: 'checkbox', checked: true, photo: {} }} onPress={noop} />
          <ListRow title="Heavy cream" sub="Already on the list (100 ml) → will be 400 ml" subTone="warn" leading={{ kind: 'checkbox', checked: true }} trailing={{ kind: 'value', text: '300 ml' }} onPress={noop} last />
        </ListGroup>
        <View>
          <IngredientRow amount="2" name="Leeks" sub="300 g" />
          <IngredientRow amount="250 g" name="Mushrooms" tag={{ label: 'Variant', tone: 'sage' }} />
        </View>
        <View>
          <IngredientRow layout="compact" amount="2" sub="300 g" name="Leeks" />
          <IngredientRow layout="compact" amount="300 ml" name="Heavy cream" last />
        </View>
        <ListGroup>
          <ListRow title="AI assistants" leading={{ kind: 'avatar', initial: 'G', color: 'honey' }} trailing={{ kind: 'chevron', text: '2 connected', tone: 'olive' }} onPress={noop} last />
        </ListGroup>
        <ListGroup>
          <ListRow title="Claude" sub="Connected · used 2 h ago" subTone="olive" leading={{ kind: 'tile', letters: 'C', tone: 'peach' }} trailing={{ kind: 'value', text: 'Allowed', tone: 'olive' }} />
          <ListRow title="Gemini" sub="Not connected" leading={{ kind: 'tile', letters: 'Ge', tone: 'soft' }} trailing={{ kind: 'value', text: 'Not allowed' }} last />
        </ListGroup>
        <EventListGroup heading="Today · Sun, Oct 25">
          <EventListRow
            event={{ key: 'a', title: 'Brunch at Grandma’s', sub: 'Lunch · Grandma’s house', tag: { label: 'Now', tone: 'honey' }, initials: 'All', colors: ['everyone'], label: 'Brunch at Grandma’s, Lunch · Grandma’s house, now' }}
            onPress={noop}
          />
          <EventListRow event={{ key: 'b', title: 'Baby swim class', sub: '14:30 · Gabriel takes James', tag: null, initials: 'J', colors: ['sky'], label: 'Baby swim class, 14:30 · Gabriel takes James' }} onPress={noop} />
          <EventListRow event={{ key: 'c', title: 'Lyon trip', sub: 'All day', tag: { label: 'Day 1 of 3', tone: 'soft' }, initials: 'E', colors: ['rose'], label: 'Lyon trip, All day, Day 1 of 3' }} onPress={noop} last />
        </EventListGroup>
      </Section>

      <Section group="Lists and cards" title="CalCard">
        <CalCard label="Family calendar" header={<Text size={20} weight="900">This week</Text>} addLabel="Add event" onAdd={noop} footer={{ label: 'Open calendar', onPress: noop }}>
          <CalCardBanner icon="cake" text="Eva’s birthday is on Tuesday" onPress={noop} />
          <View role="list">
            <EventListRow
              size="sm"
              event={{ key: 'a', title: 'Brunch at Grandma’s', sub: 'Lunch · Grandma’s house', tag: { label: 'Now', tone: 'honey' }, initials: 'All', colors: ['everyone'], label: 'Brunch at Grandma’s, Lunch · Grandma’s house, Now' }}
              onPress={noop}
            />
            <EventListRow size="sm" event={{ key: 'r', title: 'Pediatrician', sub: 'Tomorrow · 10:00', tag: null, initials: 'J', colors: ['sky'], label: 'Reminder: Pediatrician, Tomorrow · 10:00', bell: true }} onPress={noop} last />
          </View>
          <WeekStrip
            picked={null}
            days={['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((letter, i) => ({
              date: `2026-10-${25 + i}`,
              letter,
              num: String(25 + i),
              dots: i === 1 ? [] : i === 3 ? ['rose', 'sky'] : ['honey'],
              today: i === 0,
              label: `October ${25 + i}`,
            }))}
            onDay={noop}
          />
          <View role="list">
            <WeekEventGroup
              first
              group={{ date: '2026-10-27', day: 'Tue', events: [{ key: 'w1', title: 'Yoga', detail: 'Evening · Eva', colors: ['rose'], label: 'Tue, Yoga, Evening · Eva' }] }}
              onPress={noop}
            />
            <WeekEventGroup
              group={{
                date: '2026-10-28',
                day: 'Wed',
                events: [
                  { key: 'w2', title: 'Lyon trip', detail: 'Wed–Fri · Eva', colors: ['rose'], label: 'Wed, Lyon trip, Wed–Fri · Eva' },
                  { key: 'w3', title: 'Pediatrician', detail: '10:00 · James', colors: ['sky'], label: 'Wed, Pediatrician, 10:00 · James' },
                ],
              }}
              onPress={noop}
            />
          </View>
        </CalCard>
      </Section>

      <Section group="Lists and cards" title="Card">
        <View className="flex-row gap-12">
          <PhotoPlaceholder label="[Quiche photo]" className="flex-1 rounded-xl py-28" />
          <PhotoPlaceholder initial="L" className="flex-1 rounded-xl py-28" />
        </View>
        <HeroCard title="Leek & bacon quiche" badge="Latest recipe" photoLabel="[Quiche photo]" chips={[{ label: '1 h 10' }, { label: 'Serves 6' }, { label: '2 to buy', tone: 'warn' }]} onPress={noop} />
        <HeroCarousel label="2 recipes cooking" pageLabels={['Show Leek & bacon quiche', 'Show Pumpkin soup']}>
          <HeroCard
            title="Leek & bacon quiche"
            badge="Cooking now: step 3/6"
            photoLabel="[Photo]"
            chips={[]}
            openLabel="Resume Leek & bacon quiche"
            onPress={noop}
            actions={[
              { label: 'Cancel', tone: 'danger', onPress: noop },
              { label: 'Done', tone: 'white', onPress: noop },
              { label: 'Resume', tone: 'ink', icon: 'play', onPress: noop },
            ]}
          />
          <HeroCard
            title="Pumpkin soup"
            badge="Cooking now: step 1/4"
            photoLabel="[Photo]"
            chips={[]}
            openLabel="Resume Pumpkin soup"
            onPress={noop}
            actions={[
              { label: 'Cancel', tone: 'danger', onPress: noop },
              { label: 'Done', tone: 'white', onPress: noop },
              { label: 'Resume', tone: 'ink', icon: 'play', onPress: noop },
            ]}
          />
        </HeroCarousel>
        <Card tone="soft" className="flex-row items-center">
          <View className="flex-1">
            <Text size={15} weight="800">
              For Leek & bacon quiche
            </Text>
            <Text variant="caption" color="ink-muted">
              2 items · serves 6
            </Text>
          </View>
          <Link label="Open" />
        </Card>
        <Card selected>
          <Text>Selected</Text>
        </Card>
        <Card attention>
          <Text>Needs attention</Text>
        </Card>
      </Section>

      <Section group="Lists and cards" title="RecipeItem">
        <RecipeItem name="Leek & bacon quiche" meta="1 h 10 · Serves 6 · 2 variants" author="La Cuisine de Mamie · p. 48" onPress={noop} />
        <RecipeItem name="Grandma's apple tart" meta="1 h 30 · Serves 8" author="Mia" placeholderTone="sage" onPress={noop} />
        <RecipeItemSkeleton />
        {/* Spec 067: in the list beside a recipe, smaller, the open one outlined. */}
        <RecipeItem name="Leek & bacon quiche" meta="1 h 10 · Serves 6" author="La Cuisine de Mamie · p. 48" size="sm" current onPress={noop} />
        <RecipeItem name="Pumpkin soup" meta="40 min · Serves 4" author="Mia" placeholderTone="honey" size="sm" onPress={noop} />
        <GroceryRecipeCard name="Leek & bacon quiche" meta="3 items on the list · serves 6" openLabel="Open Leek & bacon quiche" moreLabel="More for Leek & bacon quiche" onOpen={noop} onMore={noop} />
        <GroceryRecipeCard name="Old soup" meta="From a deleted recipe" openLabel="Open Old soup" moreLabel="More for Old soup" onOpen={null} onMore={noop} />
      </Section>

      <Section group="Cooking" title="StepCard">
        <StepCard number={3} name="Cook the filling" parts={['In a large pan, melt ', { amount: '20 g butter' }, ' over medium heat. Add ', { amount: '2 leeks (300 g)' }, ' finely sliced and cook 6–8 minutes until soft.']}>
          <TimerRow state="running" label="Pause" clock="06:12" onPress={noop} minusLabel="−1" plusLabel="+1" minusA11y="One minute less" plusA11y="One minute more" onMinus={noop} onPlus={noop} />
          <Callout variant="tip" label="Chef's tip" text="Slice the leeks thinly so they melt into the custard." />
        </StepCard>
        <StepCard number={5} name="Bake" parts={[]} variantTag="Variant">
          <Callout variant="temp" label="Temperature check:" text="center reaches 71 °C (160 °F)." />
          <TimerRow state="idle" label="Start timer" clock="35:00" onPress={noop} minusLabel="−1" plusLabel="+1" minusA11y="One minute less" plusA11y="One minute more" onMinus={noop} onPlus={noop} />
        </StepCard>
        <StepFootnote text="−1 / +1 changes a timer by a minute, even while it runs." />
      </Section>
      <Section group="Cooking" title="StepRow">
        <StepRow number={2} title="Blind bake" duration="12 min" accessibilityLabel="Step 2: Blind bake, 12 min timer. Opens in cooking mode" onPress={noop} />
        <StepRow number={1} title="Make the dough" tag="Variant" duration="30 min" accessibilityLabel="Step 1: Make the dough, Variant, 30 min timer. Opens in cooking mode" onPress={noop} />
        <StepRow number={3} title="Cook the filling" accessibilityLabel="Step 3: Cook the filling. Opens in cooking mode" onPress={noop} />
      </Section>

      <Section group="Cooking" title="TimerCard">
        <CookTimerCard label="Blind bake timer" clock="11:42" actionLabel="Pause" onAction={noop} minusLabel="−1" plusLabel="+1" minusA11y="One minute less" plusA11y="One minute more" onMinus={noop} onPlus={noop} />
        {(['running', 'paused', 'done'] as const).map((state) => (
          <TimerCard
            key={state}
            name="Blind bake"
            sub={`Leek & bacon quiche · ${state === 'running' ? 'Running' : state === 'paused' ? 'Paused' : 'Done'}`}
            state={state}
            clock={state === 'done' ? '00:00' : '11:42'}
            progress={state === 'done' ? 1 : 0.4}
            actionLabel={state === 'running' ? 'Pause' : state === 'paused' ? 'Resume' : 'Add 1 more minute'}
            onAction={noop}
            secondaryLabel={state === 'done' ? 'Dismiss' : 'Stop'}
            onSecondary={noop}
            minusLabel="−1"
            plusLabel="+1"
            minusA11y="One minute less"
            plusA11y="One minute more"
            onMinus={noop}
            onPlus={noop}
          />
        ))}
      </Section>

      <Section group="Cooking" title="CookLayout">
        {/* The full frame (header, Back / Next) is cooking mode itself: /recipes/[id]/cook. */}
        <CookSection title="Blind bake" current>
          <StepText parts={['Bake the empty crust for 12 minutes until pale golden.']} cook />
          <CookTimerCard label="Blind bake timer" clock="12:00" actionLabel="Start timer" onAction={noop} minusLabel="−1" plusLabel="+1" minusA11y="One minute less" plusA11y="One minute more" onMinus={noop} onPlus={noop} />
        </CookSection>
        <CookSection title="Cook the filling" current={false}>
          <StepText parts={['Melt ', { amount: '20 g butter' }, ' over medium heat.']} cook />
          <Callout variant="tip" label="Chef's tip" text="Slice the leeks thinly so they melt into the custard." cook />
        </CookSection>
      </Section>

      <Section group="Cooking" title="CookStepList">
        <View style={{ width: theme.layout.stepList }}>
          <CookStepList
            title="All steps"
            current={cookStep}
            onSelect={setCookStep}
            numbered={(n) => `Step ${n}`}
            steps={[
              { name: 'Preheat and line', time: null, label: 'Go to step 1: Preheat and line' },
              { name: 'Blind bake', time: '11:42', running: true, label: 'Go to step 2: Blind bake, timer 11:42' },
              { name: 'Cook the filling', time: '10:00', label: 'Go to step 3: Cook the filling, timer 10:00' },
              { name: null, time: null, label: 'Go to step 4' },
            ]}
          />
        </View>
      </Section>

      <Section group="Cooking" title="PhotoViewer">
        <View className="flex-row gap-12">
          <StepPhoto source={samplePhoto} size={72} label="See the photo for Bake larger" onPress={() => setViewing(true)} />
          <StepPhoto source={samplePhoto} size={96} label="See the photo for Bake larger" onPress={() => setViewing(true)} />
        </View>
        <PhotoViewer source={viewing ? samplePhoto : null} label="Photo for Bake" closeLabel="Close photo" onClose={() => setViewing(false)} />
      </Section>

      <Section group="Cooking" title="TimerPill">
        <TimerPill name="Blind bake" clock="11:42" more="+1" label="2 timers running. Open timers" onPress={noop} />
        <TimerPill name="Kitchen timer" clock="06:39" label="1 timer running. Open timers" onPress={noop} />
      </Section>

      <Section group="Cooking" title="TimePresets">
        <TimePresets label="Quick kitchen timer" presets={[5, 10, 15, 30].map((m) => ({ label: `${m} min`, a11y: `Start a ${m} min kitchen timer`, onPress: noop }))} />
        <TimePresets label="Quick timer" eyebrow presets={[5, 10, 15, 30].map((m) => ({ label: `${m} min`, a11y: `Start a ${m} min kitchen timer`, onPress: noop }))} />
      </Section>

      <Section group="Overlays" title="BottomSheet">
        <PillRow>
          <Button label="Open sheet" variant="soft" onPress={() => setSheet(true)} />
          <Button label="Sheet route" variant="soft" onPress={onOpenSheetRoute} />
          <Button label="Full-screen modal" variant="soft" onPress={onOpenModalRoute} />
          <Button label="Display title" variant="soft" onPress={() => setDisplaySheet(true)} />
        </PillRow>
        <BottomSheet
          visible={displaySheet}
          onClose={() => setDisplaySheet(false)}
          titleSize="display"
          eyebrow={<Tag label="37 places left" tone="honey" />}
          title="Join the Founders' circle"
          lead="Help shape Cocon for families like yours, and stay free for longer."
          closeLabel="Close"
          footer={<Button label="Join the circle" variant="ink" block onPress={() => setDisplaySheet(false)} />}
        >
          <ListGroup>
            <ListRow title="A 2-minute check-in every 2 weeks" sub="Right in the app, about what you use" last />
          </ListGroup>
        </BottomSheet>
        <BottomSheet
          visible={sheet}
          onClose={() => setSheet(false)}
          title="Add to groceries"
          lead="Leek & bacon quiche · serves 6. Untick anything you already have."
          closeLabel="Close"
          footer={<SheetFooter cancel={{ label: 'Cancel', onPress: () => setSheet(false) }} primary={{ label: 'Add 3 items', onPress: () => setSheet(false) }} />}
        >
          <ListGroup>
            <ListRow title="Gruyère" leading={{ kind: 'checkbox', checked: true }} trailing={{ kind: 'value', text: '100 g' }} onPress={noop} last />
          </ListGroup>
        </BottomSheet>
      </Section>

      <Section group="Overlays" title="Dialog">
        <Button label="Open dialog" variant="soft" onPress={() => setDialog(true)} />
        <Dialog
          visible={dialog}
          title="Delete “Leek & bacon quiche”?"
          body="It will disappear for the whole family, along with its 2 variants. You can bring it back from Recently deleted for 30 days."
          emphasis="Recently deleted"
          confirmLabel="Delete recipe"
          onConfirm={() => setDialog(false)}
          cancelLabel="Keep it"
          onCancel={() => setDialog(false)}
        />
      </Section>

      <Section group="Overlays" title="Dialog with a second choice (spec 042)">
        <Button label="Open delete repeating" variant="soft" onPress={() => setScopeDialog(true)} />
        <Dialog
          visible={scopeDialog}
          title="Delete “Baby music class”?"
          body="Eva added this. Delete only this one, or this and all future ones? It's removed for the whole family."
          confirmLabel="Only this one"
          onConfirm={() => setScopeDialog(false)}
          secondaryLabel="This and all future ones"
          onSecondary={() => setScopeDialog(false)}
          cancelLabel="Keep it"
          onCancel={() => setScopeDialog(false)}
        />
      </Section>

      <Section group="Navigation" title="CalendarHeader">
        <View className="-mx-20">
          <CalendarHeader
            title="October"
            prevLabel="Previous month"
            nextLabel="Next month"
            onPrev={() => undefined}
            onNext={() => undefined}
            todayLabel="Today"
            onToday={() => undefined}
            views={[...calendarViews]}
            view={calendarView}
            onView={setCalendarView}
            viewsLabel="Calendar view"
            viewButtonLabel={`View: ${calendarViews.find((v) => v.key === calendarView)?.label}`}
            chips={calendarChips.map((c) => ({ ...c, pressed: !calendarHidden.includes(c.key) }))}
            onToggle={(k) => setCalendarHidden((h) => (h.includes(k) ? h.filter((x) => x !== k) : [...h, k]))}
            onShowAll={() => setCalendarHidden([])}
            peopleLabel={calendarHidden.length ? `${calendarChips.length - calendarHidden.length} of ${calendarChips.length}` : 'All'}
            peopleButtonLabel="Show events for"
            filterLabel="Show events for"
            showAllLabel="Show all"
            closeLabel="Close"
          />
        </View>
      </Section>

      <Section group="Navigation" title="TabBar">
        {[false, true].map((withPill) => (
          <View key={String(withPill)} className={withPill ? 'h-[160px]' : 'h-[100px]'}>
            <TabBar
              label="Main"
              items={[...tabs]}
              active={tab}
              onSelect={setTab}
              timerPill={withPill ? <TimerPill name="Blind bake" clock="11:42" more="+1" label="2 timers running. Open timers" onPress={noop} /> : undefined}
            />
          </View>
        ))}
      </Section>

      <Section group="Navigation" title="NavRail">
        {/* Each rail in its 104 slot, in a window 600 tall (a short laptop window). */}
        <View className="flex-row gap-16" style={{ height: theme.layout.medium }}>
          {[false, true].map((withTimer) => (
            <View key={String(withTimer)} style={{ width: theme.layout.rail }}>
              <NavRail
                label="Main"
                items={[...tabs]}
                active={tab}
                onSelect={setTab}
                timer={withTimer ? <TimerPill vertical name="Blind bake" clock="11:42" more="+1" label="2 timers running. Blind bake 11:42. Open timers" onPress={noop} /> : undefined}
              />
            </View>
          ))}
        </View>
      </Section>

      <Section group="Navigation" title="SplitView">
        {/* Spec 067: rail · list · the detail in its framed panel, in a window 600 tall. */}
        <View style={{ height: theme.layout.medium }}>
          <SplitView
            rail={<NavRail label="Main" items={[...tabs]} active="recipes" onSelect={noop} />}
            list={
              <ColumnScreen header={<Text variant="titleLg">Recipes</Text>}>
                <RecipeItem name="Leek & bacon quiche" meta="1 h 10 · Serves 6" author="La Cuisine de Mamie · p. 48" size="sm" current onPress={noop} />
                <RecipeItem name="Pumpkin soup" meta="40 min · Serves 4" author="Mia" placeholderTone="honey" size="sm" onPress={noop} />
              </ColumnScreen>
            }
          >
            <View className="flex-1 items-center justify-center">
              <Text color="ink-muted">The recipe</Text>
            </View>
          </SplitView>
        </View>
      </Section>

      <Section group="Navigation" title="PublicListScreen (spec 106)">
        {/* A shared list's public page: eyebrow, title, content and footer. */}
        <View style={{ height: theme.layout.medium }}>
          <PublicListScreen
            eyebrow="Shared by Gabriel & Eva"
            tag="View only"
            title="Weekend jobs"
            footer="View only · shared until Sunday at 23:59 · Made with Our Cocon"
          >
            <Text>The list</Text>
          </PublicListScreen>
        </View>
      </Section>

      <Section group="Navigation" title="Progress">
        <FormProgress
          sections={[
            { key: 'details', label: 'Details' },
            { key: 'ingredients', label: 'Ingredients' },
            { key: 'steps', label: 'Steps' },
            { key: 'variants', label: 'Variants' },
          ]}
          current={section}
          onSelect={setSection}
        />
        <CookProgress count={6} current={cookStep} onSelect={setCookStep} stepLabel={`Step ${cookStep + 1} of 6`} hint="Swipe or tap" segmentLabel={(i) => `Go to step ${i + 1}`} />
      </Section>

      <Section group="Cooking" title="CookSessionCard and StepBar (spec 051)">
        <CookSessionCard
          variant="list"
          title="Leek & bacon quiche"
          line="Step 3 of 6 · Gabriel · since 18:40"
          steps={{ count: 6, current: 2 }}
          openLabel="Resume Leek & bacon quiche, step 3 of 6"
          labels={{ cancel: 'Cancel', done: 'Done', resume: 'Resume' }}
          onCancel={noop}
          onDone={noop}
          onResume={noop}
        />
        <CookSessionCard
          variant="page"
          title="Cooking now · step 3 of 6"
          line="Gabriel started at 18:40 · Classic, serves 6"
          labels={{ cancel: 'Cancel', done: 'Done', resume: 'Resume' }}
          onCancel={noop}
          onDone={noop}
          onResume={noop}
        />
        <CookSessionCard variant="page" title="Cooking now · step 1 of 6" line="Offline" labels={{ cancel: 'Cancel', done: 'Done', resume: 'Resume' }} disabled onCancel={noop} onDone={noop} onResume={noop} />
      </Section>

      <Section group="Navigation" title="ScreenHeader">
        <BrandRow brand="Our Cocon" avatars={<AvatarStack members={[...family]} moreLabel={(n) => `+${n}`} label="Gabriel, Alex and Mia" />} />
        <BrandHeader date="Thursday 16 October" greeting="Good evening, Gabriel" />
        <TabHeader title="Groceries" sub="7 items to buy · shared with family" action={<Presence label="Mia is shopping" />} />
        <FormBar cancelLabel="Cancel" onCancel={noop} title="New recipe" saveLabel="Save" onSave={noop} />
      </Section>

      <Section group="Navigation" title="TopBar (spec 050)">
        <View className="-mx-20 gap-12">
          <TopBar back={{ label: 'Back to Menu', onPress: noop }} title="Groceries" />
          <TopBar back={{ label: 'Back to Menu', onPress: noop }} title="Notifications" scrolled />
          <TopBar
            back={{ label: 'Back to Calendar', onPress: noop }}
            title="Baby music class"
            titleMode="onScroll"
            titleShown
            scrolled
            actions={[
              <IconButton key="edit" variant="round" icon="edit" label="Edit event" />,
              <ActionMenu
                key="more"
                label="More actions"
                items={[
                  { label: 'Duplicate', onPress: noop },
                  { label: 'Share a view-only link', onPress: noop },
                  { label: 'Delete event', onPress: noop, tone: 'danger' },
                ]}
              />,
            ]}
          />
          <View className="bg-peach">
            <TopBar
              transparent
              back={{ label: 'Back to recipes', onPress: noop }}
              titleMode="onScroll"
              actions={[<IconButton key="share" variant="round" icon="share" label="Share recipe" />, <IconButton key="settings" variant="round" icon="settings" label="Recipe settings" />]}
            />
          </View>
          <TopBar back={{ label: 'Exit cooking mode', onPress: noop, icon: 'close' }} />
        </View>
      </Section>

      <Section group="Overlays" title="ActionMenu (spec 050)">
        <View className="items-end">
          <ActionMenu label="More actions" items={[{ label: 'Duplicate', onPress: noop }, { label: 'Delete event', onPress: noop, tone: 'danger' }]} />
        </View>
      </Section>
    </PushedScreen>
  );
}

/** ReorderList with three rows that really move (drag the handle, or the arrow keys on it). */
/** HourGrid with OC-CalWeek's Sunday, swiped week to week (only the dates change). */
function WeekGallery() {
  const [week, setWeek] = useState(0);
  const first = 25 + week * 7;
  const dates = Array.from({ length: 7 }, (_, i) => `w${week}-${i}`);
  const hourLabels = Array.from({ length: 18 }, (_, i) => `${String(i + 6).padStart(2, '0')}:00`);
  return (
    <Swipeable page={String(1000 + week)} onSwipe={(d) => setWeek((w) => w + d)}>
      <HourGrid
        days={dates.map((date, i) => ({ date, letter: 'SMTWTFS'[i] ?? '', num: String(first + i), label: `Day ${first + i}`, today: week === 0 && i === 0 }))}
        allDayLabel="All day"
        bars={[
          { key: 'b', text: 'E Birthday', label: 'Birthday', colors: ['rose'], column: 3, days: 1, lane: 0, startsHere: true, endsHere: true },
          { key: 'l', text: 'E Lyon trip', label: 'Lyon trip', colors: ['rose'], column: 4, days: 3, lane: 0, startsHere: true, endsHere: true },
        ]}
        columns={dates.map((date, i) => ({
          date,
          label: `Day ${first + i}`,
          addLabel: `Add event, day ${i}`,
          today: week === 0 && i === 0,
          blocks:
            i === 0
              ? [
                  { key: 'br', top: 'All Lunch', title: 'Brunch', label: 'Brunch', colors: ['everyone'], kind: 'slot', y: 217, height: 70, lane: 0, lanes: 1 },
                  { key: 'sw', top: 'J', title: 'Baby swim', label: 'Baby swim', colors: ['sky'], kind: 'custom', y: 307, height: 70, lane: 0, lanes: 2 },
                  { key: 'co', top: 'G', title: 'Coffee', label: 'Coffee', colors: ['honey'], kind: 'custom', y: 361, height: 34, lane: 1, lanes: 2 },
                  { key: 'mv', top: 'All', title: 'Movie night', label: 'Movie night', colors: ['everyone'], kind: 'slot', y: 433, height: 142, lane: 0, lanes: 2 },
                  { key: 'pk', top: 'G', title: 'Poker', label: 'Poker', colors: ['honey'], kind: 'custom', y: 469, height: 142, lane: 1, lanes: 2 },
                ]
              : i === 1
                ? [{ key: 'yg', top: 'E·J 08:00', title: 'Baby yoga', label: 'Baby yoga', colors: ['rose', 'sky'], kind: 'custom', y: 73, height: 52, lane: 0, lanes: 1 }]
                : [],
        }))}
        hourLabels={hourLabels}
        nowY={week === 0 ? 264 : null}
        onDayPress={noop}
        onBlockPress={noop}
        onEmptyLongPress={noop}
      />
    </Swipeable>
  );
}

function ReorderGallery() {
  const [rows, setRows] = useState(['Leeks', 'Bacon lardons', 'Heavy cream']);
  return (
    <ReorderList
      items={rows}
      keyOf={(r) => r}
      handleLabel="Drag to reorder"
      moveUpLabel="Move up"
      moveDownLabel="Move down"
      onMove={(from, to) =>
        setRows((now) => {
          const next = [...now];
          const [row] = next.splice(from, 1);
          if (row) next.splice(to, 0, row);
          return next;
        })
      }
      renderItem={(r, _i, handle) => (
        <Card>
          <View className="flex-row items-center gap-8">
            {handle}
            <Text weight="800">{r}</Text>
          </View>
        </Card>
      )}
    />
  );
}

/** October 2026 for the MiniMonth sample: starts on a Thursday; the 27th shown, today the 25th. */
const galleryMiniMonth = Array.from({ length: 35 }, (_, i) => {
  const day = i - 3;
  const outside = day < 1 || day > 31;
  const num = day < 1 ? 30 + day : day > 31 ? day - 31 : day;
  const date = `2026-${day < 1 ? '09' : day > 31 ? '11' : '10'}-${String(num).padStart(2, '0')}`;
  return { date, num: String(num), label: date, selected: day === 27, today: day === 25, outside, hasEvents: [4, 11, 18, 25, 27, 28].includes(day) };
});

function GalleryPhotoStrip() {
  const [picked, setPicked] = useState<string | null>('b');
  const tile = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#F5D9A8"/></svg>');
  return (
    <PhotoStrip
      label="Gift photo"
      items={[
        { key: 'a', uri: tile, label: 'Shop photo 1' },
        { key: 'b', uri: tile, label: 'Shop photo 2' },
        { key: 'c', uri: tile, label: 'Shop photo 3' },
      ]}
      selected={picked}
      onSelect={setPicked}
      uploadText="Upload"
      uploadLabel="Add your own photo"
      onUpload={noop}
      paste={{ text: 'Paste', label: 'Paste a copied picture', onPress: noop }}
    />
  );
}

function GalleryAmountPills() {
  const [value, setValue] = useState<'25' | '50' | 'full' | 'other'>('25');
  const [other, setOther] = useState('');
  const [unit, setUnit] = useState<AmountUnit>('money');
  return (
    <AmountPills
      title="How much?"
      amount={value === 'other' ? null : value === 'full' ? '$135' : value === '50' ? '$90' : '$45'}
      detail={value === 'full' ? 'all that’s left' : value === 'other' ? null : `${value}% of $180`}
      label="How much"
      options={[
        { key: '25', label: '25%' },
        { key: '50', label: '50%' },
        { key: 'full', label: 'All that’s left' },
        { key: 'other', label: 'Other' },
      ]}
      value={value}
      onChange={setValue}
      otherKey="other"
      other={{ value: other, onChange: setOther, label: unit === 'money' ? 'Amount' : 'Percent of the price', unit, onUnit: setUnit, units: { money: '$', percent: '%' }, unitLabel: 'Unit', percent: true }}
    />
  );
}

function GalleryValueRows() {
  const [open, setOpen] = useState(false);
  return (
    <Card className="gap-0 py-0">
      <ValueActionRow label="Name" value="Gabriel & Eva" action={{ label: 'Copy', accessibilityLabel: 'Copy name', tone: 'olive', onPress: noop }} />
      <ValueActionRow label="Address" value="12 rue des Lilas, 75011 Paris" action={{ label: 'Copied', tone: 'done', onPress: noop }} divided />
      <DisclosureRow label="Delivery address" icon="home" expanded={open} onPress={() => setOpen(!open)} />
    </Card>
  );
}
