# 110 — Places: photos and places on a map

**Status**: Ready · **Depends on**: 105 (lists), 106 (share links, public shell), 014 (photo upload pattern), 065 (sheets), 067 (list beside detail)

A **Places** list is one map holding two kinds of things: **photos** (round pins, from the photo's own location and date, grouped into trips) and **places** (dark pins with a category icon: restaurant, shop, activity, other). A trip can be shared on its own. Layout and copy: `design/ui/OC-Lists.md` § Places (binding), sources `OC-Places`, `OC-Places-Wide`, `OC-PlacesAddPhotos`, `OC-PlacesAddPhotosMissing`, `OC-PlaceAdd`, `OC-PlaceAddPin`, `OC-PlacesTrip`, `OC-PlacesShared`, `OC-PlacesTripShared`.

## Functional requirements

- **FR-001 Tables.** `place_trips` (`list_id`, `name`, `starts_on`, `ends_on` (from its photos), stamps), `place_photos` (`list_id`, `trip_id` nullable, `path` (storage), `taken_at` timestamptz nullable with `taken_at_has_time`, `lat`, `lng`, `place_label`, `caption`, `added_by`, `deleted_at`, stamps) and `places` (`list_id`, `trip_id` nullable, `name`, `kind` `restaurant` | `shop` | `activity` | `other`, `lat`, `lng`, `address`, `note`, `provider_id` nullable, stamps). Storage bucket `place-photos`, family-scoped like recipe photos.
- **FR-002 Map.** Apple Maps on both platforms we ship: native MapKit on iPhone (`react-native-maps` with the Apple provider) and MapKit JS on the web (token from Gabriel's Apple developer account; free within 250 000 map views and 25 000 service calls a day). Everything goes through one `MapView` component in `packages/ui` (props: region, pins, clusters, onPress, onPinPress) so a future Android app can use Google Maps inside it with no screen changes. Native code: **a new iPhone build is needed** (CLAUDE.md › Releasing). Pins: photos as round thumbnails (clustered with a count when they overlap), places as dark pins with the kind's icon.
- **FR-003 Places page.** Per `OC-Places`: full-screen map, TopBar (back, Share, List settings), chips All · Photos · Restaurants · Shops · Activities, two buttons "Add place" (white) and "Add photos" (dark), and a bottom sheet with tabs **Trips · {n}** and **Places · {n}**: trips as cards ("Lisbon & Sintra" / "Oct 2026 · 30 photos · 6 places"), places as rows ("Taberna da Rua" / "Restaurant · Lisbon"). Tapping a trip opens it (FR-007); a place opens its card on the map.
- **FR-004 Add photos.** Per `OC-PlacesAddPhotos`: pick photos (multi-select). For each, date and location come from the photo's EXIF (read on the device before upload). Found: "From the photo" with "Found in the photo · {date, time}. Drag the pin to adjust." Not found (`OC-PlacesAddPhotosMissing`): banner "This photo doesn’t say where or when it was taken. Add them below." with "Where was it taken?" (From photo · Where I am · Search, plus "Or tap anywhere on the map to drop the pin."), "When" (date) and "Time" (optional). Then Caption (optional), "Add to a trip" (existing trips · No trip · New trip), "Add {n} photos".
- **FR-005 Photo files.** Before upload: resized to 2 048 px on the long side, JPEG, **with EXIF removed** from the file (location and date are saved in the row instead). Thumbnails generated like recipe photos.
- **FR-006 Add a place.** Per `OC-PlaceAdd`: "Search places" (restaurants, shops, activities and addresses) through a new Edge Function `places-search` calling the **Apple Maps Server API** (search and autocomplete, biased to the map's area; key from Gabriel's Apple developer account, kept as a Supabase secret; it shares the daily quota with MapKit JS), results cached 30 days; or tap the map to drop a pin (`OC-PlaceAddPin`: "Dropped pin · {nearest street}", "Drag the pin to move it. Nothing to search for: just name it."). Fields: Name, Kind (Restaurant · Shop · Activity · Other, filled from the search's category, changeable), Note (optional). "Save place".
- **FR-007 Trip page.** Per `OC-PlacesTrip`: the trip's map, title, "{dates} · {n} photos · {n} places", a "Shared by link" pill when shared, Share and Trip settings in the top bar (rename, dates, delete trip: photos stay in the list), "By place · All photos" switch, photos grouped by place and day, places with "Directions" (opens Apple Maps / Google Maps / the device's default), "Add photos to this trip".
- **FR-008 Sharing.** Share on the list shares the whole map; Share on a trip shares that trip only (106 `trip_id`). Both always view-only: the sheet hides the permission switch. Public views (`OC-PlacesShared`, `OC-PlacesTripShared`) on the 106 shell: the same map, chips and Trips/Places sheet (or the trip), "Directions" per place, no add buttons, no settings, footer "View only · shared until {date} · Made with Our Cocon". Photo files are served through short-lived signed URLs from the endpoint.
- **FR-009 Wide.** Per `OC-Places-Wide`: map on the right, the Trips/Places panel on the left, the two add buttons on the map.
- **FR-010 Search in Lists.** Lists search matches place names, addresses, trip names and captions.
- **FR-011 Location permission.** "Where I am" asks for location only when tapped (when-in-use), with the existing permission copy pattern; denied → the option shows "Location is off for Our Cocon" with a link to Settings.
- **FR-012 Copy and languages.** en/fr/es; place names from search are never translated.

## Success criteria

- **SC-001** A stored photo file has no EXIF block (test on upload output).
- **SC-002** A photo with GPS and date lands on the right spot and day without any typing.
- **SC-003** A shared trip link shows only that trip's photos and places; the list's other trips are not in the response (endpoint test).
- **SC-004** Search for "taberna" near Lisbon returns restaurants within 2 s; a second identical search is served from the cache.
- **SC-005** The Apple Maps Server API key never appears in the app bundle or a response (the MapKit JS token is public by design and limited to ourcocon.com origins).

## Tracking (PostHog)

| Event | When | Properties |
| --- | --- | --- |
| `place_photos_added` | Add {n} photos | `count`, `with_location` (int), `with_date` (int), `trip` (existing, new, none) |
| `place_added` | Save place | `kind`, `from` (search, pin) |
| `places_filtered` | a chip | `filter` |
| `place_directions_opened` | Directions | `from` (app, shared) |

No coordinates, place names or captions are sent.

## Warnings and errors

- Upload fails for some photos: "{n} photos couldn't be added. Try again." with Retry; the others are saved.
- Place search unavailable: "Couldn't search places right now. Drop a pin instead."
- Over Apple's daily quota: same message; pins still work.

## Decisions

- Map and place search from Apple on iPhone and the web (free with the developer account at our scale; results shown on Apple's own map, so no terms question). Google Maps inside the same `MapView` if an Android app comes. *(Gabriel, 2026-12-16, after comparing Apple, Google and Mapbox)*
- Photos resized to 2 048 px with EXIF stripped; date and location kept in the database. *(default accepted)*
- Places links are always view-only. *(design call)*

## Changelog

- 2026-12-15: Written from the Lists design hand-off (cocon-lists-handoff-20261215).
