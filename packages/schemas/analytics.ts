import { z } from 'zod';
import { UndoKind } from './activity';
import { CalendarView, DefaultReminder, Reminder, SlotKey, TimeType, Visibility } from './calendar';
import { ContactTopic } from './contact';
import { AiPermission, CookingSetting, MemberColor, SignInMethod } from './family';
import { ChipInApp, ChipInShare, GiftPreviewFailure } from './gifts';
import { NotificationKind, TodoAction } from './notifications';
import { AppLanguage, LanguageSetting } from './language';
import { FilterKey } from './recipe-filters';
import { ListFilter, ListKind, ListType, ListVisibility } from './lists';
import { ListSource, PublicListType } from './list-sources';
import { LinkAccess } from './shared-edit';
import { TitleKind } from './movies';
import { ReminderActionSource, ReminderNotificationKind, ReminderRollover, ReminderSection, ReminderSnoozeOption } from './reminders';
import { ConnectionAssistant, KnownAssistant, WriteSource } from './sources';

// The converter's units (spec 013, `@cocon/quantity` CONVERTER_UNITS), and its result tiles' units.
const converterUnits = ['g', 'kg', 'oz', 'lb', 'ml', 'l', 'tsp', 'tbsp', 'cup', 'fl_oz', 'c', 'f', 'gas_mark'] as const;
const ConverterUnitEvent = z.enum(converterUnits);
/** The recipe form's sections (spec 014 FR-001), in order. */
export const RecipeFormSection = z.enum(['details', 'ingredients', 'steps', 'variants']);
export type RecipeFormSection = z.infer<typeof RecipeFormSection>;
/** Spec 073: whose notes. */
export const NoteEntity = z.enum(['event', 'reminder', 'list']);
/** What an event edit changed (spec 041 `event_updated`): field names only, never their values. */
export const EventField = z.enum(['title', 'type', 'place', 'notes', 'date', 'time', 'who', 'responsible', 'repeat', 'reminder']);
export type EventField = z.infer<typeof EventField>;
const ConverterResultUnitEvent = z.enum([...converterUnits, 'cups_of', 'fan_c', 'fan_f']);

/**
 * The highest step count events take: a recipe's 100 steps (MAX_STEPS) plus any its variants add.
 * Senders cap what they send at this, so a longer recipe never makes `track` throw.
 */
/** Spec 046: what led to the notifications ask (the first timer, the first reminder, the first list followed (118), or the page). */
export const NotificationAskTrigger = z.enum(['timer', 'reminder', 'todo', 'follow', 'settings']);
export type NotificationAskTrigger = z.infer<typeof NotificationAskTrigger>;

// Spec 065: how the sheet an event comes from showed: the bottom sheet (below 600), a popover or a centred card.
export const SheetPresentation = z.enum(['sheet', 'popover', 'card']);

export const MAX_TRACKED_STEPS = 200;

// Spec 082: a check-in question's stable id and type (packages/feedback), never its text.
const CheckinQuestionId = z.string().regex(/^[a-z0-9_.]{1,120}$/);
const CheckinQuestionType = z.enum(['rating_5', 'single_choice', 'multi_choice', 'top_n', 'yes_no', 'short_text', 'long_text']);

/** Spec 084: which way someone came into onboarding, and its screens. */
export const OnboardingPath = z.enum(['create', 'join', 'link']);
export const OnboardingStepKey = z.enum([
  'welcome', 'about-you', 'name-cocon', 'settings', 'assistant', 'plan', 'invite',
  'join', 'join-settings', 'join-assistant', 'join-done',
]);
export type OnboardingPath = z.infer<typeof OnboardingPath>;
/** Spec 085: a language code as the device gives it ("en", "de", "fil"). */
const LanguageCode = z.string().regex(/^[a-z]{2,3}$/);
/** Spec 085: a setting's value on the Settings step: a language code or one of the small choices. */
const DefaultValue = z.union([z.enum(['24h', '12h', 'metric', 'imperial', 'monday', 'sunday', 'eu', 'us', 'automatic']), LanguageCode]);
/** Spec 102: where the app shows the plan: the Plan page (`/settings/plan`) or the Plan sheet (`/plan`, from a refused write). */
const PlanSurface = z.enum(['plan_page', 'plan_sheet']);
export type OnboardingStepKey = z.infer<typeof OnboardingStepKey>;

/**
 * Every tracked user action. Each spec's Tracking table lists its events; add them here.
 * Props are closed (`strict`) so no user content (names, emails, recipe or grocery text)
 * can slip into PostHog through an extra field.
 */
export const events = {
  app_opened: z.strictObject({
    platform: z.enum(['web', 'ios']),
    app_version: z.string().min(1),
  }),
  // Spec 002: a tab in the floating tab bar was tapped (sent only when it changes the tab).
  // Spec 036 adds Calendar and renames Settings to Menu; spec 105 adds Lists. Spec 064: `nav` is the bar (below 960 wide)
  // or the side rail (from 960), which also has Reminders and Timers (2026-11-20).
  tab_selected: z.strictObject({
    tab: z.enum(['home', 'calendar', 'recipes', 'groceries', 'lists', 'reminders', 'timers', 'menu']),
    nav: z.enum(['bar', 'rail']),
  }),
  // Spec 003: accounts and family.
  // Spec 045: Sign in with Apple on the iPhone.
  signed_up: z.strictObject({ method: SignInMethod }),
  signed_in: z.strictObject({ method: SignInMethod }),
  family_created: z.strictObject({}),
  invite_accepted: z.strictObject({ days_since_sent: z.int().min(0) }),
  // Spec 086: invites with a code, valid 24 hours (they replace invite_sent and invite_expired_seen).
  invite_created: z.strictObject({ source: z.enum(['onboarding', 'settings']), auto_renewed: z.boolean() }),
  invite_shared: z.strictObject({ method: z.enum(['share_sheet', 'copy_link']), source: z.enum(['onboarding', 'settings']) }),
  invite_lookup: z.strictObject({ result: z.enum(['found', 'not_found', 'expired', 'rate_limited']), via: z.enum(['code', 'link']) }),
  member_removed: z.strictObject({}),
  family_deleted: z.strictObject({ member_count: z.int().min(1) }),
  // Spec 092: Delete my account, confirmed by the server. The owner hands the Cocon on, or (last with
  // the app) deletes it with them.
  account_deleted: z.strictObject({ was_owner: z.boolean(), family_deleted: z.boolean() }),
  // Spec 033: members without the app, and member colors (the palette key, never a name).
  member_added_without_app: z.strictObject({}),
  member_color_changed: z.strictObject({ color: MemberColor }),
  managed_member_linked: z.strictObject({ days_since_added: z.int().min(0) }),
  // Spec 029: the Menu tab. A tile in Apps, and signing out (Your account since spec 100).
  menu_app_opened: z.strictObject({ app: z.enum(['calendar', 'recipes', 'groceries', 'lists', 'timers', 'reminders']) }),
  // Spec 100 FR-001: a settings row on the Menu, and who it changes (`other`: Plan, Help, Recently deleted, the admin rows).
  // Spec 101: `layout` split from the Menu pane beside a page (960+), stack from the Menu tab.
  menu_row_opened: z.strictObject({
    row: z.enum(['account', 'notifications', 'display', 'ai', 'calendars', 'family', 'times', 'kitchen', 'plan', 'help', 'deleted', 'admin', 'admin_free_plans']),
    scope: z.enum(['you', 'family', 'other']),
    layout: z.enum(['split', 'stack']),
  }),
  signed_out: z.strictObject({}),
  // Spec 100 FR-008: a choice in Language & display's time zone sheet (never the zone itself).
  time_zone_set: z.strictObject({ choice: z.enum(['phone', 'family']) }),
  // Spec 029: a calendar setting changed. Its new value (on/off for switches) or the slot changed for
  // times of day: never the hours.
  calendar_settings_changed: z.strictObject({
    setting: z.enum(['opens_on', 'week_start', 'time_format', 'show_birthdays', 'fade_past', 'times_of_day']),
    value: z.enum([...CalendarView.options, 'automatic', 'sunday', 'monday', '24h', '12h', ...SlotKey.options, 'on', 'off']),
  }),
  // Spec 004: the offline banner appeared on a screen (once per offline spell). Later screens join the enum.
  offline_banner_shown: z.strictObject({ screen: z.enum(['home', 'calendar', 'recipes', 'recipe', 'recipe_form', 'groceries', 'lists', 'list', 'settings', 'menu']) }),
  // Spec 031: an ingredient that matched nothing in the catalog was saved. One event each, never
  // its text: the count tells us where the catalog needs to grow.
  ingredient_unmatched: z.strictObject({}),
  // Spec 031: a family saved its own correction to an ingredient (Move to…, a piece weight, packs),
  // or a custom ingredient.
  catalog_override_saved: z.strictObject({ field: z.enum(['aisle', 'piece_weight', 'packs', 'custom']) }),
  // Spec 006: a search on the recipe list settled (after the 150 ms pause). Never the query text.
  recipes_searched: z.strictObject({ query_length: z.int().min(1), result_count: z.int().min(0) }),
  // Spec 006: a recipe page was opened, and from where. Spec 067: `split_list` from the list beside the recipe (from 960).
  recipe_opened: z.strictObject({ from: z.enum(['list', 'search', 'home', 'link', 'split_list']) }),
  // Spec 007: filters were applied ("Show N recipes" or a quick pill). Which groups, never their values.
  recipe_filters_applied: z.strictObject({
    filter_keys: z.array(FilterKey).max(4).refine((keys) => new Set(keys).size === keys.length, 'Each key once'),
    result_count: z.int().min(0),
  }),
  // Spec 008: servings on a recipe page, once the stepper settles (three quick taps are one change).
  servings_changed: z.strictObject({ from: z.int().min(1).max(50), to: z.int().min(1).max(50) }),
  // Spec 008: a version pill or option switch was tapped; how many variants are now on (0 = Classic).
  variant_selected: z.strictObject({ variant_count: z.int().min(0).max(50) }),
  // Spec 010: timers, on this device only. Never their names.
  // Spec 066: `quick_panel` from cooking mode's timers panel; `minutes` for quick ones (5, 10, 15, 30).
  timer_started: z.strictObject({ from: z.enum(['step', 'quick', 'quick_panel']), minutes: z.int().min(1).max(1440).optional() }),
  // ±1 from the buttons; for "Set to" (011), the change in whole minutes.
  timer_adjusted: z.strictObject({ delta_min: z.int().min(-1440).max(1440) }),
  timer_finished: z.strictObject({}),
  // Spec 009/010: a step's "Start timer"; the step's position, from 0.
  step_timer_started: z.strictObject({ step_index: z.int().min(0).max(MAX_TRACKED_STEPS - 1) }),
  // Spec 011: the TimerPill was tapped, or hidden with its ✕ (FR-008), and the Timers screen opened; how many timers exist.
  timer_pill_tapped: z.strictObject({ timer_count: z.int().min(1).max(100) }),
  timer_pill_hidden: z.strictObject({ timer_count: z.int().min(1).max(100) }),
  timers_screen_opened: z.strictObject({ timer_count: z.int().min(0).max(100) }),
  // Spec 012: cooking mode opened or left with ✕ (the session stays in progress, spec 051).
  // `at_step` counts from 1.
  cooking_started: z.strictObject({ step_count: z.int().min(1).max(MAX_TRACKED_STEPS) }),
  cooking_exited: z.strictObject({ at_step: z.int().min(1).max(MAX_TRACKED_STEPS), step_count: z.int().min(1).max(MAX_TRACKED_STEPS) }),
  // Spec 051: a cooking session started (`resumed_existing`: "Resume" on the "already cooking"
  // sheet), resumed from a card, and ended. `steps_seen` counts from 1; `minutes` from its start.
  cook_started: z.strictObject({ recipe_id: z.uuid(), resumed_existing: z.boolean() }),
  // Spec 067: a step card on the recipe page opened cooking mode at that step (from 1).
  cook_started_from_step: z.strictObject({ step: z.int().min(1).max(MAX_TRACKED_STEPS) }),
  cook_resumed: z.strictObject({ from: z.enum(['list', 'recipe', 'home']), step: z.int().min(1).max(MAX_TRACKED_STEPS) }),
  cook_finished: z.strictObject({
    status: z.enum(['done', 'cancelled']),
    cancel_reason: z.enum(['user', 'replaced']).nullable(),
    steps_seen: z.int().min(1).max(MAX_TRACKED_STEPS),
    minutes: z.int().min(0).max(4320),
  }),
  // Spec 051: the recipe form opened from the recipe page's pencil.
  recipe_edit_opened: z.strictObject({ from: z.enum(['top_bar']) }),
  // Spec 051: a member picked their own units (Menu › Recipes › For you).
  my_units_changed: z.strictObject({ system: z.enum(['metric', 'imperial']) }),
  // Spec 062: the Timers sheet opened from cooking mode's round timer button, with how many timers there were.
  cook_timers_opened: z.strictObject({ timer_count: z.int().min(0).max(100), presentation: SheetPresentation }),
  // Spec 066: a step picked from the progress bars or the step list (not Next / Back); steps from 1.
  cook_step_jump: z.strictObject({ source: z.enum(['bars', 'step_list']), from: z.int().min(1).max(MAX_TRACKED_STEPS), to: z.int().min(1).max(MAX_TRACKED_STEPS) }),
  // Spec 013: the "…" panel's quick toggles: the kitchen scale per recipe on this device; units for
  // this visit only (spec 051). `presentation` only when toggled in cooking mode's settings, not on the recipe page.
  kitchen_scale_toggled: z.strictObject({ on: z.boolean(), presentation: SheetPresentation.optional() }),
  units_toggled: z.strictObject({ system: z.enum(['metric', 'imperial']), presentation: SheetPresentation.optional() }),
  // Spec 013: "Apply to recipe" in Scale by an ingredient. Never which ingredient or how much.
  scaled_by_ingredient: z.strictObject({ presentation: SheetPresentation }),
  // Spec 013: the converter settled on a value; the unit typed in and the main (honey) result.
  unit_converter_used: z.strictObject({ from_unit: ConverterUnitEvent, to_unit: ConverterResultUnitEvent, presentation: SheetPresentation }),
  // Spec 014: a recipe saved from the form. Whether it has a photo and the form's mode, never its text.
  recipe_created: z.strictObject({ source: z.enum(['app']), has_photo: z.boolean(), advanced_mode: z.boolean() }),
  // Spec 014: an existing recipe saved from the form, and the section Save was tapped in.
  recipe_edited: z.strictObject({ section: RecipeFormSection }),
  // Spec 015: an ingredient row added in the form: by "Paste a list" (once per row) or "+ Add ingredient".
  ingredient_line_added: z.strictObject({ parsed: z.boolean() }),
  // Spec 016: a step new to the recipe, sent once the form saved it; which add-ons it has.
  recipe_step_added: z.strictObject({ has_timer: z.boolean(), has_temperature: z.boolean(), has_tip: z.boolean() }),
  // Spec 017: a variant new to the recipe, sent once the form saved it; how many changes it makes.
  variant_created: z.strictObject({ change_count: z.int().min(1).max(50) }),
  // Spec 018: a recipe moved to Recently deleted, and through what: 'app', or the assistant's name
  // when an MCP tool deleted it (spec 023, sent from the MCP server).
  recipe_deleted: z.strictObject({ source: WriteSource }),
  // Spec 018: a deleted recipe brought back (Restore, or Undo with 0); whole days since it was deleted.
  recipe_restored: z.strictObject({ days_since_delete: z.int().min(0).max(30) }),
  // Spec 019: a view-only link made (when the share sheet opens, or "Create a new link"), and
  // stopped, with how many whole days it was shared.
  share_link_created: z.strictObject({ presentation: SheetPresentation }),
  share_link_stopped: z.strictObject({ days_active: z.int().min(0) }),
  // Spec 019: on the public shared page. Anonymous only (`createAnonymousTracker`): no person,
  // even when the viewer is signed in (constitution VI).
  shared_recipe_viewed: z.strictObject({}),
  shared_units_toggled: z.strictObject({ system: z.enum(['metric', 'imperial']) }),
  // Spec 072: the grocery list shared by link. Made, its time or editing changed on a live link,
  // stopped (whole hours it was shared), and the list copied as text. Never the items.
  grocery_share_created: z.strictObject({ duration: z.enum(['1h', 'today', 'week', 'none']), can_edit: z.boolean() }),
  grocery_share_changed: z.strictObject({ duration: z.enum(['1h', 'today', 'week', 'none']).optional(), can_edit: z.boolean().optional() }),
  grocery_share_stopped: z.strictObject({ hours_active: z.int().min(0) }),
  grocery_list_copied: z.strictObject({}),
  // Spec 072: on the public shared list. Anonymous only, like spec 019's.
  shared_groceries_viewed: z.strictObject({}),
  shared_grocery_added: z.strictObject({}),
  shared_grocery_ticked: z.strictObject({}),
  shared_grocery_removed: z.strictObject({}),
  // Spec 020: the grocery list. An item added (or merged into one already there), and from where:
  // typed in the app, from a recipe (022) or by an assistant (024). Never the item's text.
  grocery_item_added: z.strictObject({ from: z.enum(['app', 'recipe', 'ai']) }),
  // Ticked, not unticked.
  grocery_item_ticked: z.strictObject({}),
  // "Clear done items", and its Undo, with how many rows (one per thing since spec 022).
  done_items_cleared: z.strictObject({ count: z.int().min(1) }),
  clear_done_undone: z.strictObject({ count: z.int().min(1) }),
  // Spec 027: a cooking setting changed for one recipe (Reset included), or for the whole family.
  // Only which setting, never the recipe.
  recipe_setting_changed: z.strictObject({ setting: CookingSetting }),
  family_default_changed: z.strictObject({ setting: CookingSetting }),
  // Spec 021: where the family shops changed (the grocery settings sheet; `presentation` only there, not from Menu › Groceries).
  store_profile_changed: z.strictObject({ profile: z.enum(['us', 'eu']), presentation: SheetPresentation.optional() }),
  // "Clear all items" (confirmed), with how many rows: the whole list, ticked or not.
  all_items_cleared: z.strictObject({ count: z.int().min(1) }),
  // Spec 022: "Add to groceries…" on a recipe, with how many ingredients were added and how many
  // were left unticked. Never which ones.
  // `presentation` (spec 065) from the app's sheet only: an assistant adding through MCP has none.
  groceries_added_from_recipe: z.strictObject({ ingredient_count: z.int().min(1).max(500), unticked_count: z.int().min(0).max(500), presentation: SheetPresentation.optional() }),
  // Spec 052: the recipe opened from its card on the grocery list.
  grocery_recipe_opened: z.strictObject({ from: z.enum(['card']) }),
  // Spec 022: a recipe card's menu on the grocery list. Its items removed, and
  // its servings changed on the list. Never which recipe.
  // `item_count` counts the recipe's items removed (the banner's "Removed {n} items").
  grocery_recipe_removed: z.strictObject({ item_count: z.int().min(1).max(500) }),
  grocery_recipe_servings_changed: z.strictObject({ from: z.int().min(1).max(50), to: z.int().min(1).max(50) }),
  // Spec 023: an assistant called an MCP tool (sent from the MCP server): which tool, which
  // assistant ('claude', 'chatgpt', 'gemini' or 'mcp'), whether it worked and how long it took
  // (spec 091). Never its input.
  mcp_tool_called: z.strictObject({
    tool: z.string().regex(/^[a-z][a-z_]{0,59}$/),
    assistant: WriteSource,
    ok: z.boolean(),
    duration_ms: z.int().min(0).max(3_600_000),
  }),
  // Spec 091: a member's assistant was refused by a limit: 120 calls a minute, or 2,000 a UTC day.
  mcp_rate_limited: z.strictObject({ assistant: WriteSource, scope: z.enum(['minute', 'day']) }),
  // Spec 098 (sent from the calendar feed server): a calendar app fetched an outgoing calendar's
  // feed. At most once per calendar an hour; ids and counts only, never the token or a title.
  outgoing_feed_fetched: z.strictObject({
    calendar_id: z.uuid(),
    plan_count: z.int().min(0),
    user_agent_family: z.enum(['google', 'microsoft', 'apple', 'other']),
  }),
  // Spec 098 FR-013 (build plan Q11: "event", not "plan"): one Plan was downloaded as an .ics file.
  event_ics_downloaded: z.strictObject({ event_id: z.uuid(), source: z.enum(['event_page']) }),
  // Spec 099: Menu › Connected calendars. Counts and switches only, never a name or the link.
  outgoing_calendar_created: z.strictObject({
    people_count: z.int().min(0).max(50),
    includes_everyone: z.boolean(),
    include_own_private: z.boolean(),
    include_secret: z.boolean(),
    include_notes: z.boolean(),
  }),
  // `screen`: the list row's "Copy link" has no provider tab, so it says `other` from `list`.
  outgoing_calendar_link_copied: z.strictObject({ provider: z.enum(['google', 'outlook', 'apple', 'other']), screen: z.enum(['list', 'create', 'manage']) }),
  outgoing_calendar_updated: z.strictObject({ field: z.enum(['name', 'people', 'own_private', 'secret', 'notes', 'sources']) }),
  outgoing_calendar_link_reset: z.strictObject({}),
  outgoing_calendar_deleted: z.strictObject({}),
  // Spec 099 FR-010 (build plan Q11: "event", not "plan"): "Add to calendar" on a Plan's page.
  event_add_to_calendar_tapped: z.strictObject({ platform: z.enum(['web', 'ios']) }),
  // Spec 060: an assistant changed a reminder (sent from the MCP server): which tool and which assistant.
  assistant_reminder_action: z.strictObject({
    tool: z.enum(['create_reminder', 'update_reminder', 'complete_reminder', 'snooze_reminder', 'delete_reminder']),
    assistant: WriteSource,
  }),
  // Spec 024: a member changed what their AI assistants may do (OC-Connect › What AI can do).
  ai_permission_changed: z.strictObject({ permission: AiPermission, allowed: z.boolean() }),
  // Spec 025: Settings › AI assistants. Connect opened, the check found the assistant (or not:
  // `step` is the step the message sends the member back to), and Disconnect confirmed.
  ai_connect_started: z.strictObject({ assistant: KnownAssistant }),
  ai_connected: z.strictObject({ assistant: KnownAssistant }),
  ai_connect_failed: z.strictObject({ assistant: KnownAssistant, step: z.int().min(1).max(9) }),
  ai_disconnected: z.strictObject({ assistant: ConnectionAssistant }),
  // Spec 026: a member undid an AI change from Home or the activity list, by what it did; and
  // restored a recipe or an event (spec 044) an assistant deleted. Never what it was.
  ai_change_undone: z.strictObject({ kind: UndoKind }),
  ai_delete_restored: z.strictObject({}),
  // Spec 036: the calendar was opened (from the tab bar, or Home's card in 028), its view switched,
  // and its member filter changed (how many chips are shown, never who).
  calendar_viewed: z.strictObject({ view: CalendarView, entry: z.enum(['nav', 'homepage']) }),
  calendar_view_changed: z.strictObject({ from: CalendarView, to: CalendarView }),
  /** `source` (spec 070): the phone's people menu, or the header's chips from 600. */
  calendar_member_filter_changed: z.strictObject({ members_visible: z.int().min(0), source: z.enum(['menu', 'chips']) }),
  /** Spec 070: a day picked without a sheet: Month's grid from 600, Day's mini month or "Coming up" from 960. */
  calendar_day_selected: z.strictObject({ view: CalendarView, source: z.enum(['grid', 'mini_month', 'coming_up']) }),
  // Spec 058: Agenda's "Reminders" pill turned on or off.
  calendar_reminders_toggled: z.strictObject({ on: z.boolean() }),
  // Spec 037: a day opened from a view (Week since 038; Month until its day sheet, 2026-11-02),
  // a month day's sheet opened (how many events it lists, never which), and the month's
  // first-visit hint dismissed.
  // Not sent since 058 (Week's tap opens the day sheet); kept so past data still reads.
  calendar_day_opened: z.strictObject({ from_view: CalendarView }),
  calendar_day_sheet_opened: z.strictObject({ events: z.int().min(0), presentation: SheetPresentation }),
  calendar_first_hint_dismissed: z.strictObject({}),
  // Spec 071: the phone moved to another time zone: the drawer was shown; the member chose to keep
  // their own times there, everyone's (the family's time zone moves), or stay on the family's time
  // (with how many reminders moved); or their own times went back by themselves when the phone was
  // on the family's time again. Never the zones.
  travel_time_zone_asked: z.strictObject({}),
  travel_time_zone_chosen: z.strictObject({ choice: z.enum(['keep', 'family', 'home']), reminders_moved: z.int().min(0) }),
  travel_time_zone_ended: z.strictObject({ reminders_moved: z.int().min(0) }),
  // Spec 038: a week swiped left (next) or right (previous); the header's arrows don't count.
  calendar_week_swiped: z.strictObject({ direction: z.enum(['next', 'previous']) }),
  // Spec 039: a day swiped (the arrows don't count), and an empty band's "+ Add in the …" tapped.
  calendar_day_swiped: z.strictObject({ direction: z.enum(['next', 'previous']) }),
  calendar_slot_add_tapped: z.strictObject({ slot: SlotKey }),
  // Spec 041: an event added (`slot` is the first slot picked; how long the sheet was open), edited
  // ("this", "future" or "all" of a repeating event; a one-off is "all"), saved or left while the
  // soft conflict warning showed, and an add undone from its toast.
  event_created: z.strictObject({
    source: z.enum(['app', 'assistant']),
    time_type: TimeType,
    slot: SlotKey.nullable(),
    member_count: z.int().min(0),
    has_repeat: z.boolean(),
    used_more_options: z.boolean(),
    seconds_to_save: z.int().min(0),
    // Spec 053: how many days it spans (1 for one day), and whether a suggested title filled it.
    days: z.int().min(1).max(367),
    used_suggestion: z.boolean(),
  }),
  // The add sheet's "New event · New reminder" switch (what's typed goes across).
  add_sheet_switched: z.strictObject({ to: z.enum(['event', 'reminder']), mode: z.enum(['new', 'edit']) }),
  // The edit sheet's switch saved: an event moved to the reminders, or a reminder to the calendar.
  calendar_item_converted: z.strictObject({ from: z.enum(['event', 'reminder']), to: z.enum(['event', 'reminder']) }),
  // Spec 053 FR-001: a suggested title picked in the add sheet (its place in the list, how much was typed; never the text).
  event_title_suggestion_picked: z.strictObject({ position: z.int().min(1).max(10), query_length: z.int().min(1).max(60) }),
  event_updated: z.strictObject({ fields_changed: z.array(EventField), scope: z.enum(['all', 'this', 'future']) }),
  event_conflict_shown: z.strictObject({ proceeded: z.boolean() }),
  event_create_undone: z.strictObject({}),
  // Spec 042: an event deleted from its page ("this" date, "future" dates, or "all" of it; a
  // one-off is "all"), by its creator or not, and again when the toast's Undo brings it back; a
  // copy made with Duplicate; a view-only link made (not reopened).
  event_deleted: z.strictObject({ scope: z.enum(['all', 'this', 'future']), own_event: z.boolean(), undone: z.boolean() }),
  event_duplicated: z.strictObject({}),
  event_shared: z.strictObject({}),
  // Spec 043: who can see an event, sent when a save changes it (a new event: Private or Surprise).
  event_visibility_set: z.strictObject({ visibility: Visibility }),
  // Spec 096: Home v2. A quick button (with the number it showed), a card's "See all …", the recipe
  // card (by state) and the cooking card's menu. "Add your first recipe" (spec 028).
  home_quick_button_tapped: z.strictObject({ target: z.enum(['plans', 'todos', 'groceries']), count: z.int().min(0) }),
  home_see_all_tapped: z.strictObject({ card: z.enum(['plans', 'todos', 'activity']), count: z.int().min(0) }),
  home_recipe_card_tapped: z.strictObject({ state: z.enum(['latest', 'tonight', 'cooking']) }),
  home_cooking_action: z.strictObject({ action: z.enum(['resume', 'done', 'stop']) }),
  first_recipe_cta_tapped: z.strictObject({}),
  // Spec 028, changed by 096: a plan opened from Today's plans (a row, or the multi-day block).
  homepage_calendar_event_tapped: z.strictObject({ section: z.enum(['today', 'multi_day']) }),
  // Spec 053 FR-018: Activity's "Show more" loaded another page (2 is the first one it adds).
  activity_show_more: z.strictObject({ page: z.int().min(2) }),
  // Spec 053 FR-013: a toast closed with its ✕, by tone (sage confirmation, warn failure).
  toast_dismissed: z.strictObject({ tone: z.enum(['sage', 'warn']) }),
  // Spec 046: asking for notifications (never at launch), tapping one, and Menu › Notifications.
  notifications_ask_shown: z.strictObject({ trigger: NotificationAskTrigger }),
  notifications_permission_result: z.strictObject({ granted: z.boolean(), trigger: NotificationAskTrigger }),
  notification_opened: z.strictObject({ kind: NotificationKind, cold_start: z.boolean() }),
  notification_settings_changed: z.strictObject({
    setting: z.enum(['timers_live', 'timers_alert', 'reminders_on', 'reminders_scope', 'default_reminder', 'todo_on', 'lists_on', 'quiet_hours', 'quiet_enabled']),
    // 'changed': quiet hours (spec 059), never the times themselves.
    value: z.enum(['on', 'off', 'mine', 'all', 'changed', ...DefaultReminder.options]),
  }),
  // Spec 047: a timer-done alert on the phone: its "+1 min" or "Stop", or tapped open; and the one follow-up that arrived.
  timer_alert_action: z.strictObject({ action: z.enum(['add_minute', 'stop', 'open']) }),
  timer_alert_followup_sent: z.strictObject({}),
  // Spec 061: the answer to iOS's question about alarms (iOS 26), asked on the first timer started.
  timer_alarms_permission_result: z.strictObject({ granted: z.boolean() }),
  // Spec 048: the Live Activity started (timers on the Lock Screen), and its "+1 min" / "Pause" / "Resume".
  timer_live_activity_started: z.strictObject({ timer_count: z.int().min(1).max(100) }),
  timer_live_activity_action: z.strictObject({ action: z.enum(['add_minute', 'remove_minute', 'pause', 'resume', 'stop', 'dismiss']) }),
  // Spec 049 (server, the notifier): one event's reminder went out for one date, to this many members.
  event_reminder_sent: z.strictObject({ kind: Reminder.exclude(['none']), recipients: z.int().min(1).max(1000) }),
  // Spec 056: a reminder ticked off (how many whole days late), or snoozed, and from where; and,
  // from the server, an occurrence nobody ticked before the next one came round.
  reminder_completed: z.strictObject({ repeating: z.boolean(), late_days: z.int().min(0).max(3660), source: ReminderActionSource }),
  reminder_snoozed: z.strictObject({ option: ReminderSnoozeOption, source: ReminderActionSource }),
  reminder_missed: z.strictObject({}),
  // Spec 057: a reminder saved from the new-reminder sheet; the Reminders screen opened (its filter)
  // and a section's next page; the drawer opened, and from where.
  // A past title picked while typing a new reminder (as event_title_suggestion_picked): never the title.
  reminder_title_suggestion_picked: z.strictObject({ position: z.int().min(1).max(10), query_length: z.int().min(1).max(80) }),
  reminder_created: z.strictObject({ has_time: z.boolean(), repeating: z.boolean(), rollover: ReminderRollover, has_notes: z.boolean(), assignee_is_self: z.boolean() }),
  reminders_list_viewed: z.strictObject({ filter: z.enum(['mine', 'everyone']) }),
  reminders_show_more: z.strictObject({ section: ReminderSection }),
  reminder_drawer_opened: z.strictObject({ source: z.enum(['home', 'list', 'calendar', 'notification']) }),
  // Spec 059 (server, the notifier): one reminder notification went out (1 hour before, at its time,
  // or a nudge while it's late), and the reminder's rollover; and its Lock Screen actions.
  reminder_notification_sent: z.strictObject({ kind: ReminderNotificationKind, rollover: ReminderRollover }),
  reminder_notification_action: z.strictObject({ action: TodoAction }),
  // Spec 104 (server, the notifier): several reminders due at once on one phone went out as one summary.
  notification_summary_sent: z.strictObject({ todos: z.int().min(0).max(1000), plans: z.int().min(0).max(1000) }),
  // Spec 073: a formatted note shown (once per event page or reminder drawer), a link in a note
  // tapped (its scheme, never the address), and a note the parser couldn't read (never its text).
  note_viewed_formatted: z.strictObject({ entity: NoteEntity, has_bold: z.boolean(), has_link: z.boolean(), has_list: z.boolean(), has_checklist: z.boolean(), has_table: z.boolean() }),
  note_link_opened: z.strictObject({ entity: NoteEntity, scheme: z.enum(['http', 'https', 'mailto']) }),
  note_parse_failed: z.strictObject({ entity: NoteEntity }),
  // Spec 074: a notes toolbar button changed the text (never the text or a link's address).
  note_format_applied: z.strictObject({ entity: NoteEntity, format: z.enum(['bold', 'link', 'bullet', 'number', 'check']), action: z.enum(['add', 'remove']) }),
  // Spec 075: a checklist item in a note ticked or unticked from the event page or reminder drawer,
  // once saved: how many items the note has and how many are ticked now.
  note_checklist_toggled: z.strictObject({
    entity: NoteEntity,
    checked: z.boolean(),
    items_total: z.number().int().min(1),
    items_checked: z.number().int().min(0),
  }),
  // Spec 076: a person picked a language (Menu › Language), or went back to the device's.
  language_changed: z.strictObject({ language: LanguageSetting }),
  // Spec 080: the Founders' circle invite shown (once per app open at most), "Not now" (the
  // household's count, the first hides it for good), a join and a join refused because the circle is full,
  // and leaving from Settings › Family (whole days since joining).
  founders_invite_shown: z.strictObject({ places_left: z.int().min(0), source: z.enum(['app_open', 'settings']) }),
  founders_invite_dismissed: z.strictObject({ dismissal_count: z.int().min(1).max(2) }),
  founders_joined: z.strictObject({ places_left: z.int().min(0) }),
  founders_join_full: z.strictObject({}),
  founders_left: z.strictObject({ days_in_circle: z.int().min(0) }),
  // Spec 084: onboarding. `path`: create, join, or join from a link; `step` names a screen
  // (design/flows.md › Onboarding). Never names: the colour is the palette key.
  onboarding_started: z.strictObject({ path: OnboardingPath }),
  onboarding_step_viewed: z.strictObject({ path: OnboardingPath, step: OnboardingStepKey }),
  onboarding_step_completed: z.strictObject({ path: OnboardingPath, step: OnboardingStepKey, skipped: z.boolean(), seconds_on_step: z.int().min(0) }),
  onboarding_family_created: z.strictObject({ has_family_name: z.boolean() }),
  onboarding_joined: z.strictObject({ via: z.enum(['code', 'link']), as_managed_member: z.boolean() }),
  onboarding_color_chosen: z.strictObject({ path: OnboardingPath, color: MemberColor, was_preselected: z.boolean(), free_count: z.int().min(0).max(8) }),
  onboarding_completed: z.strictObject({
    path: OnboardingPath,
    total_seconds: z.int().min(0),
    assistant_connected: z.boolean(),
    founders: z.boolean().optional(),
    invites_sent: z.int().min(0),
  }),
  // Spec 085: the Settings step, pre-filled from the device. `language` is the device's language
  // code (kept even when there's no translation yet); a change is counted once, on "Looks good".
  onboarding_defaults_detected: z.strictObject({
    language: LanguageCode,
    time_format: z.enum(['24h', '12h']),
    units: z.enum(['metric', 'imperial']),
    week_start: z.enum(['monday', 'sunday']),
    store_profile: z.enum(['eu', 'us']),
    platform: z.enum(['web', 'ios']),
  }),
  onboarding_default_changed: z.strictObject({
    field: z.enum(['language', 'time_format', 'units', 'week_start', 'store_profile']),
    from: DefaultValue,
    to: DefaultValue,
  }),
  // Spec 087: the Assistant step. Selected when "Connect {name}" is tapped (`preselected`: the one
  // the step picked, the family's on join); connected when the check finds it; skipped by Skip or
  // "I'll do it later in Settings".
  onboarding_assistant_selected: z.strictObject({ assistant: KnownAssistant, path: OnboardingPath, preselected: z.boolean() }),
  onboarding_assistant_connected: z.strictObject({ assistant: KnownAssistant, path: OnboardingPath }),
  onboarding_assistant_skipped: z.strictObject({ path: OnboardingPath, how: z.enum(['skip', 'later']) }),
  // Spec 088: the Plan step (create only). `spots_left`: the Founders' circle places left when the
  // step opened (null when they couldn't be read: the choice isn't offered). `track`: what the
  // family is on after the choice (standard when the circle filled up first).
  onboarding_plan_viewed: z.strictObject({ spots_left: z.int().min(0).nullable() }),
  onboarding_plan_chosen: z.strictObject({ track: z.enum(['standard', 'founders']), spots_left: z.int().min(0).nullable() }),
  // Spec 081 (server events, sent by the notifier): a check-in created for a founder household,
  // its sets as `feature.scenario` (keys only, never answers) and its questions before the closing
  // one; or a household due one with no set left to ask.
  checkin_created: z.strictObject({
    sets: z.array(z.string().regex(/^[a-z_]{1,40}\.(heavy|light|lapsed|never_used)$/)).min(1).max(2),
    question_count: z.int().min(1).max(5),
    source: z.enum(['auto', 'override']),
  }),
  checkin_skipped_nothing_left: z.strictObject({}),
  // Spec 082: the check-in form and its reminder. Question ids and types are the modules' keys,
  // never answers.
  checkin_opened: z.strictObject({ instance_id: z.uuid(), entry: z.enum(['reminder', 'push', 'email']) }),
  checkin_question_answered: z.strictObject({ question_id: CheckinQuestionId, type: CheckinQuestionType }),
  checkin_question_skipped: z.strictObject({ question_id: CheckinQuestionId }),
  checkin_closed_early: z.strictObject({ answered: z.int().min(0), total: z.int().min(1) }),
  checkin_sent: z.strictObject({ answered: z.int().min(0), total: z.int().min(1), duration_s: z.int().min(0) }),
  checkin_skipped: z.strictObject({}),
  checkin_snoozed: z.strictObject({ option: ReminderSnoozeOption }),
  // Spec 083: the check-in email (server events, sent by the notifier: Resend took it, or someone
  // used its "Stop check-in emails"), and the app admin's override (sets as `feature.scenario`).
  checkin_email_sent: z.strictObject({ instance_id: z.uuid() }),
  checkin_email_unsubscribed: z.strictObject({}),
  admin_checkin_sent_now: z.strictObject({ forced_sets: z.array(z.string().regex(/^[a-z_]{1,40}\.(heavy|light|lapsed|never_used)$/)).max(12) }),
  admin_checkin_reset: z.strictObject({}),
  // Spec 090: the website (ourcocon.com), cookieless and anonymous. A main button was clicked, and
  // the contact endpoint confirmed it sent a message (the topic only, never the message or address).
  site_cta_clicked: z.strictObject({
    cta: z.enum(['app_store', 'web', 'connect_assistant', 'get_the_app']),
    page: z.enum(['home', 'support', 'contact', 'privacy', 'terms', 'not_found']),
  }),
  site_contact_sent: z.strictObject({ topic: ContactTopic }),
  // Spec 095: the free period and the subscription. The paywall shown (or an assistant refused while
  // read-only), a purchase the server verified and a subscription Apple ended (server events), Restore
  // purchases, the owner's reminder email (notifier), and an app admin's free plan.
  // Spec 102: `surface` is where the app showed it, the Plan page or the Plan sheet; none from an assistant.
  paywall_viewed: z.strictObject({ source: z.enum(['trial_end', 'settings', 'blocked_write', 'banner', 'assistant']), surface: PlanSurface.optional() }),
  subscription_started: z.strictObject({ days_into_free_time: z.int().min(0), environment: z.enum(['production', 'sandbox']) }),
  subscription_ended: z.strictObject({ reason: z.enum(['expired', 'refunded', 'revoked']) }),
  restore_purchases_tapped: z.strictObject({ found: z.boolean(), surface: PlanSurface }),
  // Spec 102: Manage subscription tapped (the subscriber, on the iPhone).
  plan_manage_opened: z.strictObject({}),
  // Spec 103: Help & feedback. `help_message_sent` once the function confirmed sending (never the
  // message); `app_details`: "Include app details" was on.
  help_opened: z.strictObject({}),
  help_message_sent: z.strictObject({ topic: z.enum(['problem', 'idea', 'question']), app_details: z.boolean() }),
  help_link_opened: z.strictObject({ link: z.enum(['connect', 'faq', 'data', 'rate']) }),
  trial_reminder_sent: z.strictObject({ track: z.enum(['standard', 'founders']) }),
  admin_free_plan_set: z.strictObject({ for_good: z.boolean(), removed: z.boolean() }),
  // Spec 105: Lists. Never a list's name or what's in it. `list_searched` once the search settles
  // (800 ms), with how many lists it found; `list_edited` when the editor's ✓ saves a classic list.
  list_created: z.strictObject({ type: ListType, visibility: ListVisibility }),
  list_opened: z.strictObject({ type: ListKind, from: z.enum(['tab', 'search', 'home', 'link', 'recipes']) }),
  list_searched: z.strictObject({ results: z.int().min(0), filter: ListFilter }),
  list_pinned: z.strictObject({ type: ListKind }),
  list_unpinned: z.strictObject({ type: ListKind }),
  list_edited: z.strictObject({ from: z.enum(['long_press', 'settings', 'edit_bar']), checklists: z.enum(['0', '1', 'many']) }),
  list_item_added: z.strictObject({ type: ListType }),
  list_deleted: z.strictObject({ type: ListType }),
  list_restored: z.strictObject({ type: ListType }),
  // Spec 114: recipe lists. `recipe_list_filled` on Create list, or Save in Choose recipes (`all`: every
  // recipe is in it); `lists`: how many it's now in; `from_followed`: a list it follows (spec 115).
  recipe_list_filled: z.strictObject({ count: z.int().min(0), all: z.boolean(), auto_add: z.boolean(), from: z.enum(['new_list', 'list']) }),
  recipe_list_auto_changed: z.strictObject({ on: z.boolean() }),
  recipe_added_to_list: z.strictObject({ lists: z.int().min(1) }),
  recipes_list_picked: z.strictObject({ choice: z.enum(['all', 'ours', 'list']), from_followed: z.boolean() }),
  // Spec 106: a list shared by link (never its name or what's in it). `list_shared_opened` is sent by
  // the share endpoint, once per guest (a random id their browser keeps), with no person.
  list_share_created: z.strictObject({ type: ListType, duration: z.enum(['1h', 'today', 'week', 'none']), access: LinkAccess, presentation: SheetPresentation }),
  list_share_changed: z.strictObject({ type: ListType, duration: z.enum(['1h', 'today', 'week', 'none']).optional(), access: LinkAccess.optional() }),
  list_share_stopped: z.strictObject({ type: ListType, hours_active: z.int().min(0) }),
  list_shared_opened: z.strictObject({ type: ListType }),
  // Spec 117: a guest's change through the link (server, once per guest per hour, with no person and never
  // what they wrote), and the family's Undo.
  shared_list_edited: z.strictObject({ type: ListType, action: z.enum(['add', 'edit', 'delete', 'text']) }),
  shared_list_edit_undone: z.strictObject({ type: ListType }),
  // Spec 120: a list another cocon shared, added to this one and taken out again; and our own recipes put in it.
  shared_list_joined: z.strictObject({ type: ListType }),
  shared_list_left: z.strictObject({ type: ListType }),
  shared_list_recipes_added: z.strictObject({ count: z.int().min(1), from: z.enum(['list', 'recipe']) }),
  // Spec 107: gift lists (never a shop link, a gift's name or a payment handle).
  gift_added: z.strictObject({ from_link: z.boolean(), filled: z.array(z.enum(['photo', 'name', 'price'])), photo: z.enum(['shop', 'own', 'none']) }),
  gift_preview_failed: z.strictObject({ reason: GiftPreviewFailure }),
  gift_list_settings_changed: z.strictObject({ field: z.enum(['name', 'visibility', 'gift_mode', 'event_date', 'layout', 'surprise', 'chip_in', 'delivery_address', 'delivery_phone', 'closed']) }),
  chip_in_way_added: z.strictObject({ app: ChipInApp, kind: z.enum(['fill', 'link', 'copy']) }),
  chip_in_way_removed: z.strictObject({ app: ChipInApp, kind: z.enum(['fill', 'link', 'copy']) }),
  // Spec 108 (server, the shared-list endpoint, with no person): a guest on a gift list's page. Never
  // a name, an amount, a contact or a gift. `gift_claim_released` with `family` is sent by the app.
  gift_claimed: z.strictObject({ case: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]) }),
  gift_claim_confirmed: z.strictObject({}),
  gift_claim_released: z.strictObject({ reason: z.enum(['guest', 'expired', 'family']) }),
  gift_chip_in_sent: z.strictObject({ kind: z.enum(['fill', 'link', 'copy']), share: ChipInShare }),
  gift_tell_sent: z.strictObject({ has_message: z.boolean() }),
  // Spec 109: Movies & series. Never a title, a name or a search.
  title_added: z.strictObject({ kind: TitleKind, from: z.enum(['search', 'person']) }),
  title_watched: z.strictObject({ from: z.enum(['row', 'page', 'other_day']) }),
  title_trailer_opened: z.strictObject({}),
  titles_filtered: z.strictObject({ count: z.int().min(0).max(4) }),
  // Spec 112: lists to follow. Never a list's name, its maker or a search. Spec 119: one kind's page; `question`:
  // picked in "What are you looking for?", `lists_row`: the Lists tab was already filtered on it.
  follow_lists_opened: z.strictObject({ from: z.enum(['question', 'lists_row', 'new_list']), kind: PublicListType }),
  follow_list_viewed: z.strictObject({ source: ListSource, type: PublicListType }),
  list_followed: z.strictObject({ source: ListSource, type: PublicListType }),
  list_unfollowed: z.strictObject({ source: ListSource, type: PublicListType }),
  list_copied: z.strictObject({ source: ListSource, type: PublicListType, from: z.enum(['preview', 'settings']) }),
  follow_title_added: z.strictObject({ source: ListSource }),
  list_made_public: z.strictObject({ type: PublicListType }),
  list_made_private: z.strictObject({ type: PublicListType }),
  // Spec 118: a followed list's own switch, and (server, the notifier) one notification sent, with how many items it told about.
  list_news_changed: z.strictObject({ on: z.boolean() }),
  list_news_sent: z.strictObject({ type: PublicListType, count: z.int().min(1) }),
  list_reported: z.strictObject({ source: ListSource, type: PublicListType }),
  // Spec 115: other families' recipes (never a recipe's name or its maker). `from`: before saving, on
  // a followed one, or the + in a list or in More recipes.
  public_recipe_saved: z.strictObject({ from: z.enum(['preview', 'followed', 'list', 'more']) }),
  public_recipe_reported: z.strictObject({}),
  public_maker_hidden: z.strictObject({}),
  public_maker_shown: z.strictObject({}),
  // Spec 116: More recipes. Never the search's words. `recipes` and `lists`: how many it found.
  more_recipes_opened: z.strictObject({ from: z.enum(['button', 'no_match']) }),
  more_recipes_searched: z.strictObject({ query_length: z.int().min(1), recipes: z.int().min(0), lists: z.int().min(0) }),
  public_recipe_viewed: z.strictObject({ from: z.enum(['popular', 'search', 'list']) }),
} as const;

export type EventName = keyof typeof events;
export type EventProps<E extends EventName> = z.infer<(typeof events)[E]>;

/**
 * Spec 063: sent with every app event (PostHog super properties). The window's layout tier and the
 * kind of device, never anything about the person; spec 076 adds the language the app is in.
 */
export const superProperties = z.strictObject({
  layout_tier: z.enum(['compact', 'medium', 'expanded']),
  device_class: z.enum(['phone', 'tablet', 'desktop']),
  language: AppLanguage,
}).partial();
export type SuperProperties = z.infer<typeof superProperties>;

/** Where validated events go: PostHog in the app and MCP server, nothing in tests and local dev. */
export interface AnalyticsTransport {
  capture(event: string, props: Record<string, unknown>): void;
  identify(userId: string): void;
  group(type: 'family', id: string): void;
  reset(): void;
  /** Adds properties to every later event (the app only; the MCP server has none). */
  register?(props: Record<string, unknown>): void;
}

export interface Tracker {
  track<E extends EventName>(event: E, props: EventProps<E>): void;
  /** Signed-in users are identified by user id only, with their family as a group. */
  identify(userId: string, familyId: string | null): void;
  /** On sign-out, so the next person on this device starts fresh. Also ends a `pause`. */
  reset(): void;
  /** Spec 093 FR-007: sends nothing more (and forgets who it identified) until `reset`. For review accounts. */
  pause(): void;
  /** Sets super properties, keeping the others; they stay through `reset`. */
  register(props: SuperProperties): void;
}

const noopTransport: AnalyticsTransport = {
  capture: () => undefined,
  identify: () => undefined,
  group: () => undefined,
  reset: () => undefined,
};

export function createTracker(transport: AnalyticsTransport | null): Tracker {
  const out = transport ?? noopTransport;
  let supers: SuperProperties | null = null;
  let paused = false;
  return {
    track(event, props) {
      const schema = events[event] as z.ZodType | undefined;
      if (!schema) throw new Error(`Unknown analytics event: ${String(event)}`);
      const valid = schema.parse(props) as Record<string, unknown>;
      if (!paused) out.capture(event, valid);
    },
    identify(userId, familyId) {
      if (paused) return;
      out.identify(z.uuid().parse(userId));
      if (familyId) out.group('family', z.uuid().parse(familyId));
    },
    reset() {
      paused = false;
      out.reset();
      // PostHog's reset drops super properties; the window and device haven't changed.
      if (supers) out.register?.(supers);
    },
    register(props) {
      supers = superProperties.parse({ ...supers, ...props });
      out.register?.(supers);
    },
    pause() {
      if (paused) return;
      paused = true;
      out.reset();
    },
  };
}

/** Events a shared page (specs 019 and 072) or the website (spec 090) sends. Never identified. */
export const anonymousEvents = [
  'shared_recipe_viewed',
  'shared_units_toggled',
  'shared_groceries_viewed',
  'shared_grocery_added',
  'shared_grocery_ticked',
  'shared_grocery_removed',
  'site_cta_clicked',
  'site_contact_sent',
] as const satisfies readonly EventName[];
export type AnonymousEventName = (typeof anonymousEvents)[number];

/** Sends events with no person attached: its transport must never identify anyone. */
export interface AnonymousTransport {
  capture(event: string, props: Record<string, unknown>): void;
}

export interface AnonymousTracker {
  track<E extends AnonymousEventName>(event: E, props: EventProps<E>): void;
}

/**
 * The shared page's tracker (spec 019). Only the anonymous events, validated like the others; the
 * app's transport is a separate PostHog client that keeps no identity.
 */
export function createAnonymousTracker(transport: AnonymousTransport | null): AnonymousTracker {
  return {
    track(event, props) {
      if (!(anonymousEvents as readonly string[]).includes(event)) throw new Error(`Not an anonymous event: ${String(event)}`);
      const schema = events[event] as z.ZodType;
      transport?.capture(event, schema.parse(props) as Record<string, unknown>);
    },
  };
}
