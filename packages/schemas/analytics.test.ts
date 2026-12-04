import { describe, expect, it, vi } from 'vitest';
import { createAnonymousTracker, createTracker, type AnalyticsTransport } from './analytics';

function fakeTransport() {
  return { capture: vi.fn(), identify: vi.fn(), group: vi.fn(), reset: vi.fn(), register: vi.fn() } satisfies AnalyticsTransport;
}

describe('createTracker', () => {
  it('sends a valid event with its props', () => {
    const t = fakeTransport();
    createTracker(t).track('app_opened', { platform: 'web', app_version: '1.0.0' });
    expect(t.capture).toHaveBeenCalledWith('app_opened', { platform: 'web', app_version: '1.0.0' });
  });

  it('rejects an unknown event', () => {
    const tracker = createTracker(fakeTransport());
    // @ts-expect-error unknown events don't type-check either
    expect(() => tracker.track('recipe_text', {})).toThrow(/Unknown analytics event/);
  });

  it('rejects extra props, so user content cannot be sent', () => {
    const t = fakeTransport();
    const props = { platform: 'web', app_version: '1.0.0', name: 'Gabriel' } as never;
    expect(() => createTracker(t).track('app_opened', props)).toThrow();
    expect(t.capture).not.toHaveBeenCalled();
  });

  it('rejects a wrong platform', () => {
    const props = { platform: 'android', app_version: '1.0.0' } as never;
    expect(() => createTracker(fakeTransport()).track('app_opened', props)).toThrow();
  });

  it('identifies by user id with the family as a group', () => {
    const t = fakeTransport();
    const user = '0b7c6a52-6d0f-4c55-9b0e-3c7e8a1f2d44';
    const family = '5f3e2d1c-0b9a-4876-9543-210fedcba987';
    createTracker(t).identify(user, family);
    expect(t.identify).toHaveBeenCalledWith(user);
    expect(t.group).toHaveBeenCalledWith('family', family);
  });

  it('refuses to identify by anything but an id', () => {
    expect(() => createTracker(fakeTransport()).identify('gabriel@example.com', null)).toThrow();
  });

  it('sends tab_selected with the tab and the navigation only', () => {
    const t = fakeTransport();
    createTracker(t).track('tab_selected', { tab: 'groceries', nav: 'rail' });
    expect(t.capture).toHaveBeenCalledWith('tab_selected', { tab: 'groceries', nav: 'rail' });
  });

  it('rejects an unknown tab or navigation', () => {
    expect(() => createTracker(fakeTransport()).track('tab_selected', { tab: 'settings', nav: 'bar' } as never)).toThrow();
    expect(() => createTracker(fakeTransport()).track('tab_selected', { tab: 'home', nav: 'drawer' } as never)).toThrow();
    expect(() => createTracker(fakeTransport()).track('tab_selected', { tab: 'home' } as never)).toThrow();
  });

  it('does nothing without a transport', () => {
    expect(() => createTracker(null).track('app_opened', { platform: 'ios', app_version: '1' })).not.toThrow();
  });

  it('sends the spec 003 events with only their typed props', () => {
    const t = fakeTransport();
    const tracker = createTracker(t);
    tracker.track('signed_up', { method: 'google' });
    tracker.track('invite_accepted', { days_since_sent: 2 });
    tracker.track('family_deleted', { member_count: 3 });
    tracker.track('family_created', {});
    tracker.track('signed_in', { method: 'apple' });
    expect(t.capture.mock.calls).toEqual([
      ['signed_up', { method: 'google' }],
      ['invite_accepted', { days_since_sent: 2 }],
      ['family_deleted', { member_count: 3 }],
      ['family_created', {}],
      ['signed_in', { method: 'apple' }],
    ]);
  });

  it('refuses names or emails on the spec 003 events', () => {
    const tracker = createTracker(fakeTransport());
    expect(() => tracker.track('family_created', { name: 'The Demanges' } as never)).toThrow();
    expect(() => tracker.track('signed_in', { method: 'facebook' } as never)).toThrow();
    expect(() => tracker.track('invite_accepted', { days_since_sent: 1.5 })).toThrow();
  });

  it('sends the spec 086 invite events, and no code or token', () => {
    const t = fakeTransport();
    const tracker = createTracker(t);
    tracker.track('invite_created', { source: 'onboarding', auto_renewed: false });
    tracker.track('invite_shared', { method: 'copy_link', source: 'settings' });
    tracker.track('invite_lookup', { result: 'rate_limited', via: 'code' });
    expect(t.capture).toHaveBeenCalledTimes(3);
    expect(() => tracker.track('invite_lookup', { result: 'found', via: 'code', code: '482917' } as never)).toThrow();
    expect(() => tracker.track('invite_sent' as never, {} as never)).toThrow();
  });

  it('sends nothing while paused for a review account, until sign-out (spec 093 SC-004)', () => {
    const t = fakeTransport();
    const tracker = createTracker(t);
    tracker.pause();
    tracker.identify('0b9f3c1e-2a4d-4e5f-8a6b-7c8d9e0f1a2b', '1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f');
    tracker.track('recipes_searched', { query_length: 4, result_count: 1 });
    expect(t.identify).not.toHaveBeenCalled();
    expect(t.group).not.toHaveBeenCalled();
    expect(t.capture).not.toHaveBeenCalled();
    expect(t.reset).toHaveBeenCalledTimes(1);
    tracker.reset();
    tracker.track('recipes_searched', { query_length: 4, result_count: 1 });
    expect(t.capture).toHaveBeenCalledTimes(1);
  });

  it('resets on sign-out', () => {
    const t = fakeTransport();
    createTracker(t).reset();
    expect(t.reset).toHaveBeenCalled();
  });

  it('sends spec 006 search and open events without the query text', () => {
    const t = fakeTransport();
    const tracker = createTracker(t);
    tracker.track('recipes_searched', { query_length: 4, result_count: 1 });
    tracker.track('recipe_opened', { from: 'search' });
    expect(t.capture).toHaveBeenCalledWith('recipes_searched', { query_length: 4, result_count: 1 });
    expect(() => tracker.track('recipes_searched', { query_length: 4, result_count: 1, query: 'leek' } as never)).toThrow();
  });

  it('sends recipe_filters_applied with group keys only (spec 007)', () => {
    const t = fakeTransport();
    createTracker(t).track('recipe_filters_applied', { filter_keys: ['months', 'time', 'added_by'], result_count: 4 });
    expect(t.capture).toHaveBeenCalledWith('recipe_filters_applied', { filter_keys: ['months', 'time', 'added_by'], result_count: 4 });
    const tracker = createTracker(fakeTransport());
    expect(() => tracker.track('recipe_filters_applied', { filter_keys: ['french'], result_count: 1 } as never)).toThrow();
    expect(() => tracker.track('recipe_filters_applied', { filter_keys: [], result_count: 1, cuisines: ['french'] } as never)).toThrow();
  });

  it('sends servings_changed and variant_selected with numbers only (spec 008)', () => {
    const t = fakeTransport();
    const tracker = createTracker(t);
    tracker.track('servings_changed', { from: 6, to: 9 });
    tracker.track('variant_selected', { variant_count: 2 });
    expect(t.capture).toHaveBeenCalledWith('servings_changed', { from: 6, to: 9 });
    expect(t.capture).toHaveBeenCalledWith('variant_selected', { variant_count: 2 });
    expect(() => tracker.track('servings_changed', { from: 6, to: 0 })).toThrow();
    expect(() => tracker.track('variant_selected', { variant_count: 1, name: 'Vegetarian' } as never)).toThrow();
  });

  it('sends the timer events with numbers and enums only (spec 010)', () => {
    const t = fakeTransport();
    const tracker = createTracker(t);
    tracker.track('timer_started', { from: 'step' });
    tracker.track('timer_adjusted', { delta_min: -1 });
    tracker.track('timer_finished', {});
    tracker.track('step_timer_started', { step_index: 1 });
    expect(t.capture).toHaveBeenCalledWith('timer_started', { from: 'step' });
    expect(t.capture).toHaveBeenCalledWith('timer_adjusted', { delta_min: -1 });
    expect(t.capture).toHaveBeenCalledWith('timer_finished', {});
    expect(t.capture).toHaveBeenCalledWith('step_timer_started', { step_index: 1 });
    expect(() => tracker.track('timer_started', { from: 'cook' } as never)).toThrow();
    expect(() => tracker.track('timer_finished', { label: 'Blind bake' } as never)).toThrow();
    expect(() => tracker.track('timer_adjusted', { delta_min: 0.5 })).toThrow();
  });

  it('sends quick timers from the panel and step jumps with numbers only (spec 066)', () => {
    const t = fakeTransport();
    const tracker = createTracker(t);
    tracker.track('timer_started', { from: 'quick_panel', minutes: 5 });
    tracker.track('cook_step_jump', { source: 'step_list', from: 2, to: 5 });
    expect(t.capture).toHaveBeenCalledWith('timer_started', { from: 'quick_panel', minutes: 5 });
    expect(t.capture).toHaveBeenCalledWith('cook_step_jump', { source: 'step_list', from: 2, to: 5 });
    expect(() => tracker.track('timer_started', { from: 'quick_panel', minutes: 0 })).toThrow();
    expect(() => tracker.track('cook_step_jump', { source: 'next', from: 1, to: 2 } as never)).toThrow();
    expect(() => tracker.track('cook_step_jump', { source: 'bars', from: 0, to: 2 })).toThrow();
  });

  it('sends the calendar day picks and filter source with enums only (spec 070)', () => {
    const t = fakeTransport();
    const tracker = createTracker(t);
    tracker.track('calendar_day_selected', { view: 'month', source: 'grid' });
    tracker.track('calendar_member_filter_changed', { members_visible: 4, source: 'chips' });
    expect(t.capture).toHaveBeenCalledWith('calendar_day_selected', { view: 'month', source: 'grid' });
    expect(t.capture).toHaveBeenCalledWith('calendar_member_filter_changed', { members_visible: 4, source: 'chips' });
    expect(() => tracker.track('calendar_day_selected', { view: 'day', source: 'swipe' } as never)).toThrow();
    expect(() => tracker.track('calendar_day_selected', { view: 'day', source: 'grid', date: '2026-10-25' } as never)).toThrow();
    expect(() => tracker.track('calendar_member_filter_changed', { members_visible: 4 } as never)).toThrow();
  });

  it('sends the pill and Timers screen events with a count only (spec 011)', () => {
    const t = fakeTransport();
    const tracker = createTracker(t);
    tracker.track('timer_pill_tapped', { timer_count: 2 });
    tracker.track('timers_screen_opened', { timer_count: 0 });
    expect(t.capture).toHaveBeenCalledWith('timer_pill_tapped', { timer_count: 2 });
    expect(t.capture).toHaveBeenCalledWith('timers_screen_opened', { timer_count: 0 });
    expect(() => tracker.track('timer_pill_tapped', { timer_count: 0 })).toThrow();
    expect(() => tracker.track('timers_screen_opened', { timer_count: 1, label: 'Blind bake' } as never)).toThrow();
  });

  it('validates the cooking-mode events (spec 012)', () => {
    const t = fakeTransport();
    const tracker = createTracker(t);
    tracker.track('cooking_started', { step_count: 6 });
    tracker.track('cook_finished', { status: 'done', cancel_reason: null, steps_seen: 6, minutes: 42 });
    tracker.track('cooking_exited', { at_step: 3, step_count: 6 });
    expect(t.capture).toHaveBeenCalledWith('cooking_started', { step_count: 6 });
    expect(t.capture).toHaveBeenCalledWith('cook_finished', { status: 'done', cancel_reason: null, steps_seen: 6, minutes: 42 });
    expect(t.capture).toHaveBeenCalledWith('cooking_exited', { at_step: 3, step_count: 6 });
    expect(() => tracker.track('cooking_started', { step_count: 0 })).toThrow();
    expect(() => tracker.track('cooking_exited', { at_step: 0, step_count: 6 })).toThrow();
    expect(() => tracker.track('cook_finished', { status: 'done', cancel_reason: null, steps_seen: 6, minutes: 1.5 })).toThrow();
    expect(() => tracker.track('cooking_started', { step_count: 6, recipe: 'Quiche' } as never)).toThrow();
    expect(() => tracker.track('cook_screen_awake_toggled' as never, { on: false } as never)).toThrow();
  });
});

describe('grocery recipe card events (spec 022)', () => {
  it('sends counts and servings, never the recipe', () => {
    const t = fakeTransport();
    const tracker = createTracker(t);
    tracker.track('grocery_recipe_removed', { item_count: 7 });
    tracker.track('grocery_recipe_servings_changed', { from: 4, to: 8 });
    expect(t.capture).toHaveBeenCalledWith('grocery_recipe_removed', { item_count: 7 });
    expect(t.capture).toHaveBeenCalledWith('grocery_recipe_servings_changed', { from: 4, to: 8 });
    expect(() => tracker.track('grocery_recipe_removed', { item_count: 0 })).toThrow();
    expect(() => tracker.track('grocery_recipe_servings_changed', { from: 4, to: 51 })).toThrow();
    expect(() => tracker.track('grocery_recipe_removed', { item_count: 2, recipe: 'Quiche' } as never)).toThrow();
  });
});

describe('spec 051 events', () => {
  it('sends ids, steps and minutes, never names', () => {
    const t = fakeTransport();
    const tracker = createTracker(t);
    tracker.track('cook_started', { recipe_id: '00000000-0000-4000-8000-0000000000e1', resumed_existing: false });
    tracker.track('cook_resumed', { from: 'list', step: 3 });
    tracker.track('cook_finished', { status: 'cancelled', cancel_reason: 'user', steps_seen: 3, minutes: 12 });
    tracker.track('recipe_edit_opened', { from: 'top_bar' });
    tracker.track('my_units_changed', { system: 'imperial' });
    expect(t.capture).toHaveBeenCalledTimes(5);
    expect(() => tracker.track('cook_started', { recipe_id: 'Leek & bacon quiche', resumed_existing: false } as never)).toThrow();
    expect(() => tracker.track('cook_resumed', { from: 'search', step: 3 } as never)).toThrow();
  });
});

describe('spec 067 events', () => {
  it('sends where a recipe opened from and the step number, nothing else', () => {
    const t = fakeTransport();
    const tracker = createTracker(t);
    tracker.track('recipe_opened', { from: 'split_list' });
    tracker.track('cook_started_from_step', { step: 4 });
    expect(t.capture).toHaveBeenCalledTimes(2);
    expect(() => tracker.track('cook_started_from_step', { step: 0 })).toThrow();
    expect(() => tracker.track('cook_started_from_step', { step: 2, name: 'Blind bake' } as never)).toThrow();
  });
});

describe('spec 013 events', () => {
  it('sends the converter units, and nothing else', () => {
    const t = fakeTransport();
    const tracker = createTracker(t);
    tracker.track('unit_converter_used', { from_unit: 'ml', to_unit: 'cup', presentation: 'card' });
    tracker.track('kitchen_scale_toggled', { on: false });
    tracker.track('units_toggled', { system: 'imperial', presentation: 'popover' });
    tracker.track('scaled_by_ingredient', { presentation: 'sheet' });
    expect(t.capture).toHaveBeenCalledTimes(4);
    // Spec 065: how the sheet showed, one of three.
    expect(() => tracker.track('scaled_by_ingredient', { presentation: 'drawer' } as never)).toThrow();
    expect(() => tracker.track('scaled_by_ingredient', {} as never)).toThrow();
    expect(() => tracker.track('unit_converter_used', { from_unit: 'stone', to_unit: 'cup' } as never)).toThrow();
    expect(() => tracker.track('scaled_by_ingredient', { ingredient: 'Bacon' } as never)).toThrow();
  });
});

describe('spec 014 events', () => {
  it('sends the form facts, and never the recipe', () => {
    const t = fakeTransport();
    const tracker = createTracker(t);
    tracker.track('recipe_created', { source: 'app', has_photo: true, advanced_mode: false });
    tracker.track('recipe_edited', { section: 'details' });
    expect(t.capture).toHaveBeenCalledWith('recipe_created', { source: 'app', has_photo: true, advanced_mode: false });
    expect(t.capture).toHaveBeenCalledWith('recipe_edited', { section: 'details' });
    expect(() => tracker.track('recipe_created', { source: 'claude', has_photo: false, advanced_mode: false } as never)).toThrow();
    expect(() => tracker.track('recipe_edited', { section: 'photos' } as never)).toThrow();
    expect(() => tracker.track('recipe_created', { source: 'app', has_photo: false, advanced_mode: false, name: 'Quiche' } as never)).toThrow();
  });
});

describe('spec 073 events', () => {
  it('says which formats a note uses and the scheme of a link, never the note or the address', () => {
    const t = fakeTransport();
    const tracker = createTracker(t);
    const viewed = { entity: 'reminder', has_bold: true, has_link: false, has_list: true, has_checklist: true, has_table: false } as const;
    tracker.track('note_viewed_formatted', viewed);
    tracker.track('note_link_opened', { entity: 'event', scheme: 'https' });
    tracker.track('note_parse_failed', { entity: 'event' });
    expect(t.capture).toHaveBeenCalledWith('note_viewed_formatted', viewed);
    expect(t.capture).toHaveBeenCalledWith('note_link_opened', { entity: 'event', scheme: 'https' });
    expect(t.capture).toHaveBeenCalledWith('note_parse_failed', { entity: 'event' });
    expect(() => tracker.track('note_link_opened', { entity: 'event', scheme: 'https', url: 'https://a.fr' } as never)).toThrow();
    expect(() => tracker.track('note_link_opened', { entity: 'event', scheme: 'javascript' } as never)).toThrow();
    expect(() => tracker.track('note_parse_failed', { entity: 'recipe' } as never)).toThrow();
  });
});

describe('spec 074 events', () => {
  it('says which format a toolbar button added or removed, and nothing typed', () => {
    const t = fakeTransport();
    const tracker = createTracker(t);
    tracker.track('note_format_applied', { entity: 'reminder', format: 'check', action: 'add' });
    expect(t.capture).toHaveBeenCalledWith('note_format_applied', { entity: 'reminder', format: 'check', action: 'add' });
    expect(() => tracker.track('note_format_applied', { entity: 'event', format: 'italic', action: 'add' } as never)).toThrow();
    expect(() => tracker.track('note_format_applied', { entity: 'event', format: 'link', action: 'add', url: 'https://a.fr' } as never)).toThrow();
  });
});

describe('spec 075 events', () => {
  it('counts a note checklist after a tick, never its items', () => {
    const t = fakeTransport();
    const tracker = createTracker(t);
    const toggled = { entity: 'reminder', checked: true, items_total: 3, items_checked: 2 } as const;
    tracker.track('note_checklist_toggled', toggled);
    expect(t.capture).toHaveBeenCalledWith('note_checklist_toggled', toggled);
    expect(() => tracker.track('note_checklist_toggled', { ...toggled, label: 'Onion' } as never)).toThrow();
    expect(() => tracker.track('event_checklist_ticked' as never, {} as never)).toThrow();
  });
});

describe('spec 015 events', () => {
  it('says whether a row came from a paste, and never what it says', () => {
    const t = fakeTransport();
    const tracker = createTracker(t);
    tracker.track('ingredient_line_added', { parsed: true });
    expect(t.capture).toHaveBeenCalledWith('ingredient_line_added', { parsed: true });
    expect(() => tracker.track('ingredient_line_added', { parsed: true, name: 'Leeks' } as never)).toThrow();
  });

  it('sends the share link events with a day count only (spec 019)', () => {
    const t = fakeTransport();
    const tracker = createTracker(t);
    tracker.track('share_link_created', { presentation: 'card' });
    tracker.track('share_link_stopped', { days_active: 3 });
    expect(t.capture).toHaveBeenCalledWith('share_link_stopped', { days_active: 3 });
    expect(() => tracker.track('share_link_created', { recipe: 'Quiche' } as never)).toThrow();
    expect(() => tracker.track('share_link_stopped', { days_active: -1 })).toThrow();
  });

  it('sends grocery events with counts and origins only (spec 020)', () => {
    const t = fakeTransport();
    const tracker = createTracker(t);
    tracker.track('grocery_item_added', { from: 'app' });
    tracker.track('grocery_item_ticked', {});
    tracker.track('done_items_cleared', { count: 3 });
    tracker.track('clear_done_undone', { count: 3 });
    expect(t.capture).toHaveBeenCalledWith('done_items_cleared', { count: 3 });
    expect(() => tracker.track('grocery_item_added', { from: 'app', name: 'Lemons' } as never)).toThrow();
    expect(() => tracker.track('grocery_item_ticked', { item: 'Lemons' } as never)).toThrow();
    expect(() => tracker.track('done_items_cleared', { count: 0 })).toThrow();
  });

  it('sends the store profile and nothing else (spec 021)', () => {
    const t = fakeTransport();
    const tracker = createTracker(t);
    tracker.track('store_profile_changed', { profile: 'eu' });
    expect(t.capture).toHaveBeenCalledWith('store_profile_changed', { profile: 'eu' });
    expect(() => tracker.track('store_profile_changed', { profile: 'uk' } as never)).toThrow();
    expect(() => tracker.track('store_profile_changed', { profile: 'us', family: 'Demange' } as never)).toThrow();
  });

  it('sends what the device said and each default changed, never anything typed (spec 085)', () => {
    const t = fakeTransport();
    const tracker = createTracker(t);
    tracker.track('onboarding_defaults_detected', { language: 'de', time_format: '24h', units: 'metric', week_start: 'monday', store_profile: 'eu', platform: 'web' });
    tracker.track('onboarding_default_changed', { field: 'time_format', from: '24h', to: '12h' });
    expect(t.capture).toHaveBeenCalledWith('onboarding_default_changed', { field: 'time_format', from: '24h', to: '12h' });
    expect(() => tracker.track('onboarding_default_changed', { field: 'time_format', from: '24h', to: 'Dinner at 7' } as never)).toThrow();
    expect(() => tracker.track('onboarding_defaults_detected', { language: 'English', time_format: '24h', units: 'metric', week_start: 'monday', store_profile: 'eu', platform: 'web' } as never)).toThrow();
  });

  it('sends the Assistant step by assistant key, never anything else (spec 087)', () => {
    const t = fakeTransport();
    const tracker = createTracker(t);
    tracker.track('onboarding_assistant_selected', { assistant: 'claude', path: 'join', preselected: true });
    tracker.track('onboarding_assistant_connected', { assistant: 'gemini', path: 'create' });
    tracker.track('onboarding_assistant_skipped', { path: 'link', how: 'later' });
    expect(t.capture).toHaveBeenCalledWith('onboarding_assistant_skipped', { path: 'link', how: 'later' });
    expect(() => tracker.track('onboarding_assistant_connected', { assistant: 'Our Cocon', path: 'create' } as never)).toThrow();
  });

  it('sends counts only when adding from a recipe (spec 022)', () => {
    const t = fakeTransport();
    const tracker = createTracker(t);
    tracker.track('groceries_added_from_recipe', { ingredient_count: 5, unticked_count: 3, presentation: 'card' });
    expect(t.capture).toHaveBeenCalledWith('groceries_added_from_recipe', { ingredient_count: 5, unticked_count: 3, presentation: 'card' });
    expect(() => tracker.track('groceries_added_from_recipe', { ingredient_count: 0, unticked_count: 8, presentation: 'card' })).toThrow();
    expect(() => tracker.track('groceries_added_from_recipe', { ingredient_count: 1, unticked_count: 0, presentation: 'card', recipe: 'Quiche' } as never)).toThrow();
  });
});

describe('createAnonymousTracker (spec 019)', () => {
  it('sends only the shared page events, validated', () => {
    const t = { capture: vi.fn() };
    const tracker = createAnonymousTracker(t);
    tracker.track('shared_recipe_viewed', {});
    tracker.track('shared_units_toggled', { system: 'imperial' });
    expect(t.capture).toHaveBeenCalledWith('shared_units_toggled', { system: 'imperial' });
    expect(() => tracker.track('shared_units_toggled', { system: 'cups' } as never)).toThrow();
    expect(() => tracker.track('share_link_created' as never, {} as never)).toThrow();
  });

  it('does nothing without a transport', () => {
    expect(() => createAnonymousTracker(null).track('shared_recipe_viewed', {})).not.toThrow();
  });
});

// Spec 063: the layout tier and device class go with every event, and survive sign-out.
describe('super properties', () => {
  it('registers only the layout tier and device class', () => {
    const t = fakeTransport();
    createTracker(t).register({ layout_tier: 'medium', device_class: 'tablet' });
    expect(t.register).toHaveBeenCalledWith({ layout_tier: 'medium', device_class: 'tablet' });
    const extra = { layout_tier: 'medium', device_class: 'tablet', name: 'Gabriel' } as never;
    expect(() => createTracker(t).register(extra)).toThrow();
    expect(() => createTracker(t).register({ layout_tier: 'huge', device_class: 'tablet' } as never)).toThrow();
  });

  it('registers them again after a reset', () => {
    const t = fakeTransport();
    const tracker = createTracker(t);
    tracker.reset();
    expect(t.register).not.toHaveBeenCalled();
    tracker.register({ layout_tier: 'compact', device_class: 'phone' });
    tracker.reset();
    expect(t.reset).toHaveBeenCalledTimes(2);
    expect(t.register).toHaveBeenLastCalledWith({ layout_tier: 'compact', device_class: 'phone' });
    expect(t.register).toHaveBeenCalledTimes(2);
  });

  it('works with a transport that has no super properties (the MCP server)', () => {
    const { register: _, ...t } = fakeTransport();
    expect(() => createTracker(t).register({ layout_tier: 'expanded', device_class: 'desktop' })).not.toThrow();
  });
});
