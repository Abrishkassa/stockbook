# Amharic i18n, PHASE 1: infrastructure and string extraction (FRONTEND ONLY)

Branch: amharic-i18n (create from up-to-date main after nav-fix is merged).
Objective reminder: Stockbook exists to make money. Read SKILL.md at the repo root in full first; its rules win.

## Working rules
- Always run from C:\Users\FALCON COMPUTERS\Desktop\stockbook (capital D). Delete web/.next before the final build.
- Frontend only: no backend changes, no migrations.
- NO new packages. Build a tiny in-house i18n; do not install next-intl or any i18n library.
- No browser automation. Do not read anything outside this repository folder.
- Plan of at most 10 lines, then build. Commit after each part. Never push, never merge, no stored credentials.
- Final report at most 15 lines.

## If you are RESUMING after a crash or usage limit
Do not redo finished work and do not start new parts yet. First report in at most 12 lines, judged from the code and tests and not from memory:
1. git status and git log -5 --oneline.
2. Which of items 1 to 10 below are done, partly done, or not started.
3. Any half-converted file: components still importing the old lib/strings.ts, or calling dictionary functions that no longer exist.
4. Real results of npm run lint, typecheck, test and build (delete web/.next first), including failures.
Then continue from the first unfinished item.

## GOAL
The whole web app can display English or Amharic. In this phase Amharic is EMPTY and falls back to English. The owner will have the Amharic translated and reviewed later. DO NOT WRITE ANY AMHARIC YOURSELF, with one exception: the money suffix in item 6.

## PART 1: BUILD

1. **Structure.** Restructure lib/strings.ts into lib/i18n/:
   - types.ts: the Strings type derived from the English dictionary.
   - en.ts: complete English dictionary.
   - am.ts: a DeepPartial of Strings, initially empty apart from the money suffix, with a comment.
   - index.ts: getStrings(locale) that merges am over en, so a missing Amharic key falls back to English.
   Locale is "en" | "am". TypeScript must fail the build if am.ts contains a key that does not exist in en.ts.

2. **Templates, not functions.** Replace function-valued strings (for example `(amount) => \`Overdue ${amount}\``) with templates that have named placeholders ("Overdue {amount}") and a small fmt(template, values) helper. Translators must be able to reorder words, so never build a sentence from concatenated pieces in a component. Avoid plural logic; use patterns like "Products: {count}".

3. **Locale selection.**
   - Cookie stockbook_lang ("en" default, "am"), read on the server.
   - POST /api/lang route handler (no auth needed) that validates the value and sets the cookie for one year, SameSite=Lax, path /.
   - A language switch "English | አማርኛ" in the user chip menu and on the login page (this is the only other Amharic text allowed, because it is the language's own name and must be readable before switching). After switching, refresh the page.
   - Set `<html lang="am">` when Amharic.
   - Server components call getStrings(locale); pass strings or the locale to client components through props or a small context provider. No component may import the dictionary directly any more.

4. **Font and layout.**
   - When the locale is "am", load Noto Sans Ethiopic through next/font/google (built into Next.js, not a package) and put it first in the font stack, with Nirmala UI as the fallback. Use line-height 1.5 for Amharic.
   - Amharic text is often longer and taller. Remove fixed widths and fixed heights on buttons, pills, tabs, table headers and menu rows; use min-height, min-width, padding and wrapping instead, without breaking the approved Signal layout. The sidebar stays 240px, and long labels wrap or truncate with a title attribute.

5. **API messages.** Backend errors arrive as { code, message, field? } in English. Add a map from every error code the web app handles to a strings key, and show the localized text when it exists, falling back to the backend message. Do not change the backend.

6. **Formatting.**
   - Numbers keep Western digits (0-9) with thousands separators.
   - Money shows "{amount} ETB" in English and "{amount} ብር" in Amharic. This ONE word is the only Amharic you may write (put it in am.ts as strings.money.suffix). CSV exports keep "ETB".
   - Dates stay Gregorian; month names come from Intl with the am-ET locale when Amharic.
   - Sorting and search use localeCompare with the active locale and must work with Amharic text.

7. **Do NOT translate** user-entered data (product names, customer names, notes, references), the business name, codes, units typed by users, or the brand "Stockbook".

8. **Export for translation.**
   - docs/i18n/en-strings.json: a FLAT key-to-text object (keys like "nav.stock.title") generated from en.ts by any method that needs no new package (for example a one-off script run by node or vitest; commit the script). Comment-free JSON that can be pasted into a chat.
   - docs/i18n/README.md: how to add a language and how to run the export.

9. **Tests (vitest, no server).**
   - fmt() with reordered placeholders.
   - Fallback behaviour (empty am falls back to en).
   - Every key present in am.ts exists in en.ts.
   - All placeholders in an am string match the English placeholders (passes trivially while am is empty).
   - The /api/lang route validates the locale.
   - Error-code mapping falls back to the backend message.
   - A scan that fails if a user-visible string literal is left hardcoded in the navigation, today, stock, sale, customers, collections, invoices, payments, settings and login components. List any exceptions explicitly.

10. **SKILL.md.** Add a short "i18n rules" section: no hardcoded UI text; templates with named placeholders; no fixed widths on text containers. Commit this as its own commit.

## NOT in this phase
Any Amharic text except the money suffix and the language name; the Ethiopian calendar; a per-user language stored on the server; right-to-left support; translating backend messages; Ge'ez numerals.

## FINAL REPORT
What changed; real lint, typecheck, test and build output; the number of keys in en-strings.json; any strings you could not extract and why; what is NOT done; and a click-test list:
- Switch language on the login page and in the user menu.
- A reload keeps the choice.
- English everywhere still looks exactly as before.
- In Amharic mode the money suffix and month names change and everything else falls back to English.
