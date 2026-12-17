# Coding guidelines

_Last updated: 8 December 2026 (Phase 6B)_

How code is written in this repository. The structure and the reasons behind it are in
[architecture.md](architecture.md); standing instructions for AI-assisted work are in [CLAUDE.md](../CLAUDE.md).

## General

- TypeScript `strict` everywhere; avoid `any`. `noUnusedLocals` and `noUnusedParameters` are on, so
  `npm run typecheck` reports dead code.
- **No new npm packages or technologies** without explaining why and getting agreement first.
- Types used by both apps live in `packages/shared-types/src/`. After changing them run `npm run build:types`.
- Amounts are whole rupees (numbers). Dates are `YYYY-MM-DD`; timestamps ISO 8601. "Today" and month boundaries use
  India time in the API (`common/dates.ts`).
- UI text and docs are in plain British English ("colour", "cancelled"). Keep subtitles, hints and badges to a few
  words.
- Comments explain *why*, not *what*.

## API (`apps/api`)

| Concern | Rule |
| --- | --- |
| Module | One Nest module per business area in `src/modules/<module>/`, imported in `AppModule`. |
| Data | One repository per collection, extending `JsonRepository`. Services never touch files. Reuse other modules' repositories and ids; never copy records between modules. |
| Validation | Request schemas with the in-house `validate()` / `ValidationPipe` (`<module>.schema.ts`), typed against the shared model. |
| Business rules | In the service, or as pure functions in `<module>.calculations.ts` / `<module>.rules.ts` so they can be unit-tested. |
| Permissions | Every route has `@RequirePermissions('<resource>:<action>')`, or is listed in `test/route-permissions.spec.ts` as public or signed-in-only. Deletes and approvals are Administrator-only. |
| Responses | `ok(data)` and `list(items)` from `common/http/responses.ts`; 204 for deletes. |
| Errors | `ValidationException.forField(field, message)` for a 400 on one field; `FieldConflictException` for a 409 (duplicates, state conflicts). Messages are written for end users. Never return stack traces; the global filter logs them. |
| Status changes | Only through the owner's actions (e.g. a vehicle's `allotted`/`sold` only via Sales). Schemas for edits do not accept status fields that actions own. |
| Derived values | Work them out on read (balances, payment status, stock state); do not store them. |

## Web (`apps/web`)

Read `apps/web/AGENTS.md` before Next.js work: Next.js 16 differs from older versions.

| Need | Use |
| --- | --- |
| Pages | `src/app/<module>/…` with a module layout containing a `SubNav`. |
| Components | `src/components/<module>/`; shared pieces in `components/ui/`. No business logic in components. |
| Layout classes | `components/ui/Records.module.css` (`filters`, `list`, `listItem`, `grid`, `detail`, …) and the tokens in `app/globals.css`. CSS Modules only; no UI library. |
| API calls | Functions in `lib/api/<module>.ts`. Only `lib/api/client.ts` calls `fetch`. |
| Loading data | `useApiQuery` + `AsyncContent` (loading, error with retry, empty). |
| Phones | Under 640 px. Style differences go in CSS (`max-width: 639.98px`); use `usePhone()` only where the structure differs (lists, filters, order of an overview), and never draw both versions at once. Overviews put what needs attention first, then figures, then charts. Rows of chips get `data-swipe` and `useSwipeStrip`. Group a form's fields with `FieldGroup` when it has more than about three. |
| Forms | `useForm` with rules; `TextField`, `SelectField`, `TextAreaField`, and `RupeeField` for amounts (grouped the Indian way while typing; the form value stays plain digits). API field errors appear under the field. Long forms group fields under small headings (`group`, `groupTitle`); in a popup the `formActions` row, with any running total (`formTotal`), stays in view. |
| Form boxes | Every form opens in a `Modal` (centred, over the page, wherever the user has scrolled). "New …" forms are components with an optional `onClose`; list buttons open them in place and the `/new` route shows the list with the box open. Exceptions: sign-in and the attendance register. |
| Confirmations | `const confirm = useConfirm();` then `if (!(await confirm({ title, message, confirmLabel, tone: 'danger' }))) return;`. Never `window.confirm`. |
| Page header | `PageHeader`. On pages with a sub-tab pass `tabbed`: the tab is the title and the count takes its place. `actions` holds the page's one solid button (floats above the bottom bar on phones); pass `inBar` on a section's own page, whose name phones show in the top bar; `period` holds `PeriodSwitch` (a dropdown: Today / This week / This month / Custom dates), always at the right-hand end. |
| Detail pages | `NextStep` near the top carries the one solid button: the action the record needs now. Name, one badge and one reference in `titleRow`; Edit as a quiet button; cancel and delete in a `RowMenu` ("⋯"). |
| Add buttons | `Button variant="add"` (navy with a plus) for the button that opens the form for a new record: "New lead", "Add expense". `primary` (blue) is for saving, confirming and the next step; small add buttons inside a record's cards stay `secondary`. |
| Page buttons | `ActionBar` puts a page's buttons in one row: at the right of the title line on wider screens, a full-width bar above the bottom bar on phones. On wider screens nothing else may float in the bottom right corner (on phones the chat button is in the top bar): the chat button is there. Used by Finance (the overview and each invoice) in place of header buttons, `NextStep` buttons and the `RowMenu`. Render it only when at least one button is allowed. |
| Filters inside a card | `CardTabs` with counts; `useOpenTab` opens the first choice with records. |
| Vehicle colours | `ColourName`, `ColourList` or `VehicleName` (a small swatch before the name). |
| Navigation | Wide screens (1100 px and up): `Sidebar` (brand, sections, user menu at the foot), no top bar. Narrower: `TopBar` (brand, section tabs, user); on phones it shows the section's name and `BottomBar` has the sections (four, then "More"). Pending tasks are on the Dashboard. |
| Charts | `components/charts/` only. Use a chart when a number has parts or a trend: `SegmentedBar` (parts of a whole; `passive` inside a summary card's `visual`), `BarList` (ranks), `JourneyTrack` (one record's stages), `CollectionGauge` (paid of a total), `DayStrip` (by day). Vehicles are drawn with `CarIcon`; every `EmptyState` takes an `art` picture. Colours from `charts/palette.ts` in fixed order; status colours only for states, always labelled; text never in a series colour. |
| Summary cards | `MetricCard`: label, one big number, one line of `context`; the whole card is the link. |
| Badges vs text | `Badge` only for record status, one meaning per colour: grey not started or closed, blue under way, green done or ready, amber needs someone now, red late, wrong or lost only. In tables grey, blue and green show as a dot and a word by themselves; amber and red stay filled. Balances are never red. Counts, dates and notes are text: `Chips` (a "·"-separated line) or `Fact` (one coloured figure). |
| Task lists | `TaskList`: overdue first, a short title, one line with the due date, an action button, top few + "See all". |
| Card headers | One line, no divider: the title, its facts (`tag` on `Card`, the count on `TableCard`: "19 enquiries" with the figure in bold after a thin line, "5 overdue" in a red tag), and the card's one control on the right (a switch, or `SeeAll`: "See all 8 →"). No descriptions. Late items say how late ("9 days late"), not "Overdue". |
| Cards | `Card`; pass `flush` when the content is a table or list that should reach the edges. |
| Tables | `TableCard` + `DataTable`. `TableCard` is the one compact header: title and `count`, `filters` (a `FilterBar`, `CardTabs` or both) and the main `action` (floats above the bottom bar on phones). On a list page pass `page` (its title is the `h1`) and leave out `PageHeader`. Text on the left; amounts, counts and row actions `align: 'right'`. First column: `IdentityCell`, dark text with its reference underneath; `icon` is an `Avatar` for people or a `CarIcon` for vehicles. Codes (IDs, VINs, references) in `Code`. `isFaded` greys rows that are finished or switched off. On phones the table is a `PhoneList`: the required `phone` prop says what each row shows (`icon`, `title`, one line of `detail`, and `value` over `note` at the right), what is `late`, and how rows are grouped (`group`, `groupNote`). A row with `href` opens its record; otherwise a tap opens a sheet with every column and the row's `actions`. `summary` on `TableCard` is the key figure for the phone's summary card. |
| Filters | `FilterBar`, in the `TableCard` header. Labels are for screen readers (dates show theirs), so the "All …" placeholder must say what is filtered; on phones the first field stays and a button opens the rest in a bottom sheet (`what` names the records; `usual` is the value a filter opens on). Pass `active` and `onClear`, which show "Clear filters" at the end of the bar; pass the same `onClear` to the "no results" `EmptyState`. Filters use `ComboField` (type to narrow the options), not `SelectField`. |
| Permissions | `const { can } = useAuth()`; hide actions the role cannot use. Protect pages through `lib/navigation.ts`. |
| Formatting | From `lib/format.ts`: `formatInr` for headline money (lakh/crore), `formatDate` / `formatShortDate`, `formatNumber`, and `plural(count, 'word')` for counts in text ("1 invoice", "3 invoices"). Exact prices and balances use `rupees()` (`components/sales/shared.tsx`). |

Every screen needs loading, empty, error and validation states, and must work at 375 px wide.

## Data (`mock-data`)

- One JSON file per collection, plural kebab-case, an array of records with `id`, `createdAt`, `updatedAt`.
- Keep seed data consistent across files (see [mock-data/README.md](../mock-data/README.md)); the demo's "today"
  is 8 December 2026.
- After changing seed data, run `npm run data:reset` and restart the API.

## Tests

| Change | Add or update |
| --- | --- |
| A business rule | A unit test on the pure function (`apps/api/test/<module>.spec.ts`) |
| An endpoint | An end-to-end case in `apps/api/test/api.e2e.spec.ts`; new routes must pass `route-permissions.spec.ts` |
| A rule spanning modules | `test/integrity.ts` and `workflows.e2e.spec.ts` |
| A screen | The module's Playwright file in `e2e/`; new pages go in the `e2e/09-smoke.spec.ts` page list |
| Figures another module shows | That module's tests, saying why they changed |

Before reporting work: `npm run typecheck`, `npm test`, `npm run build`, and `npm run test:ui` (the whole suite when
shared code changed, otherwise the module's file).
