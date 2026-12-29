# Design

How Pantry should look and behave. For how it is built, see [ARCHITECTURE.md](ARCHITECTURE.md).

## Who it is for

Someone standing in a kitchen or a store, holding a phone in one hand and food in the other. They may never have
used Grocy. They want to record one thing and move on.

## Principles

1. **Phone first.** Every screen must work at 320 px wide without scrolling sideways. Larger screens get more room,
   not more features.
2. **One question at a time.** Everyday actions are short wizards. Never a long scrolling form.
3. **Good defaults.** Fill in the usual amount, date and place, so most wizards can be saved from the first step.
4. **Forgive mistakes.** Offer Undo wherever Grocy can undo. Ask for confirmation only when it cannot.
5. **Explain in place.** An "i" button sits beside anything a newcomer might not understand.
6. **Never make people reload.** Screens update themselves, and saved data shows while fresh data loads.

## Rules for forms

| Situation | Use | Component |
| --- | --- | --- |
| Everyday action: add, use, move, plan, create a product | Wizard, one question per step | `Wizard` |
| Editing master data, under Manage or from its own page | One long form | `EntityForm` |
| Permanent deletion | Short confirmation that names the thing | `Confirm` |

In a wizard:

- The title of a step is a question or a plain label: "How much?", "Where will you keep it?".
- Hide steps that do not apply, such as "Which one?" when there is only one.
- "Save now" is available on every step as soon as all steps are valid.
- Show errors next to the field and say what is possible: "There is only 1 pack."
- If saving fails, the wizard stays open with everything still filled in.

## Choosing a date

Picking dates must be easy. Always use `DateField`, never the browser's `<input type="date">`.

- The field is a large button showing the date and how far away it is.
- It opens a **full-screen calendar, centred on the screen**.
- Shortcuts come first and depend on the purpose: "1 year" and "Never" for food, "Tomorrow" for plans,
  "Yesterday" for things that already happened.
- Keep shortcuts few enough to share one line at 320 px.
- One tap on a shortcut or day chooses it and closes the calendar.
- Arrows move by month and by year (the year arrows are left out on the narrowest screens). The week starts on the
  day usual for the device's language.
- Tapping the header zooms out to months, then years, then decades, and the arrows then move by one year, decade or
  century. Only a day or a shortcut chooses a date.

## Layout

| Width | Behaviour |
| --- | --- |
| Up to 699 px | Bottom tab bar. Short sheets rise from the bottom; wizards fill the screen. |
| From 700 px | Sheets become centred windows. The calendar stays full screen, with larger days. |
| From 900 px | The tab bar becomes a side rail listing every destination. |

The tab bar holds Home, Stock, Scan, Shopping and More. Scan is raised in the middle, as the most used action
and the easiest to reach with either thumb. Parts switched off in Grocy disappear from the navigation.

Page content is at most 720 px wide. Leave room for notches and home indicators with `--safe-t` and `--safe-b`.

## Look

White enamelware with a cobalt rim: clean surfaces, one strong blue, and colour kept for meaning.

| Token | Light | Dark | Used for |
| --- | --- | --- | --- |
| `--bg` | `#f3f5fa` | `#0d1224` | Page |
| `--surface` | `#fff` | `#171e36` | Cards, sheets, fields |
| `--ink` | `#141b34` | `#edf0fb` | Text |
| `--muted` | `#59627f` | `#a3acca` | Secondary text |
| `--line` | `#dce1ee` | `#2b3555` | Borders |
| `--brand` | `#2340c4` | `#93a6ff` | Main action, selection, links |
| `--ok` | `#17734b` | `#6fd6a5` | Fine |
| `--warn` | `#8a5300` | `#ffc766` | Look at this soon |
| `--bad` | `#b3202e` | `#ff9aa2` | Not safe, failed, or deletes something |

`--ok`, `--warn`, `--bad` and `--brand` each have a `-soft` version for backgrounds. Always use the tokens, never
raw colours, so light and dark both work. The camera view is the one exception, as it is always dark. The theme follows the device unless changed in Settings.

- **Type:** Instrument Sans, served by the app. Body text is 16 px, which also stops iPhones zooming into fields.
  Digits are equal width so amounts line up.
- **Shape:** corners are 14 px on cards (`--radius`), 12 px on buttons and fields, 22 px on sheets.
- **Icons:** Lucide, always with a text label or an `aria-label`.
- **Motion:** brief (120 to 450 ms) and tied to something that happened: a page or row arriving, a wizard step,
  a press, a selection, a stamp landing, a toast, a count changing, a barcode accepted. Each plays once and never
  loops (the loading placeholder is the one exception). Only transform and opacity move, and the page itself never
  gets a transform. Lists animate on mount, so a refetch does not replay them. Everything turns off when the device
  asks for reduced motion, including the sheet backdrop.

### The date stamp

The signature element is a stamp like the one printed on a package, showing days left. Its colours carry safety
information, so keep their meaning exact:

| Colour | Meaning |
| --- | --- |
| Green | Plenty of time |
| Amber | Close to its date, or past a "best before" date: check it, it is often still fine |
| Red | Past an "expires on" date: do not eat it |
| Dashed grey | Never expires |

Red must never be used for a "best before" date. Doing so would teach people to throw away good food, or to
ignore red.

## Writing

- Plain words: "Use", "Place", "Store", not "Consume", "Location", "Shopping location".
- Say what happened: "Used 1 pack of Milk", not "Success".
- Say what to do next: "Grocy is not answering. Check that it is running."
- Buttons name the action: "Delete", "Put away", "Sign out". Avoid "OK" and "Submit".
- Sentence case. No exclamation marks, no blame.

Help texts live in `src/lib/help.ts`. Each has a title and one to three short paragraphs. Use
`<Info topic="..." />` to show one. The Help page lists them all, so a text is written only once.

## Every screen must handle

- **Loading:** grey placeholders, only when there is no saved data to show.
- **Empty:** say so, and offer the next step when there is one.
- **Failed:** say why, with "Try again". `Loaded` covers loading and failure for lists.
- **Offline:** show saved data under the offline banner.
- **Long names and large text:** wrap; never cut off a name or push a button off the screen.

## Accessibility

- Touch targets are at least 44 px high; main buttons and fields are 48 px (`--tap`). Calendar days become
  narrower than 44 px on the smallest phones, but stay 48 px high.
- Colour is never the only signal: stamps show a number, and status text says the same in words.
- Text contrast is at least 4.5:1 in both themes, except faded days outside the current month.
- Dialogs use the browser's `<dialog>`, which keeps focus inside and closes with Escape or Android's back button.
- Messages are announced through a live region that also works inside open dialogs.

## Checklist for a new screen

- [ ] Works at 320, 375 and 1280 px, in light and dark
- [ ] Can be used with one thumb, and by keyboard alone
- [ ] Follows the form and date rules above
- [ ] Has an "i" button for anything not obvious
- [ ] Offers Undo, or asks first if it cannot be undone
- [ ] Handles loading, empty, failed and offline
