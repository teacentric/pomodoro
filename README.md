# Дзвінок

Таймер занять (помодоро) із задачами з Todoist. Відкривається на GitHub Pages і встановлюється в Chrome як застосунок (значок із хвилинами на панелі завдань).

Todoist-токен вводиться на сторінці й зберігається лише в браузері.

## Сайд-квести
Press **Q** during a lesson (or the flag button, also in the mini window), type the thought that pulls you away, press Enter. The timer keeps going and the list stays hidden until the break or a pause. Then each item can be marked done, sent to the Todoist inbox or thrown away. Items older than 7 days disappear. The list lives in this browser only (`fp_quests`).

## «Передати» (phone)
`/send/` is a separate small app for the phone: text, links, screenshots and files go to your own Telegram through your bot. Install it from Chrome on Android (⋮ → «Додати на головний екран» / «Встановити застосунок»); it then appears in the system «Поділитися» menu. Bot setup is behind the gear; the token stays in that browser only.

## Нотатки в Notion
The «Передати» panel has a switch: **Telegram / Нотатки / Світ**. In «Нотатки» and «Світ» a text note goes to a Notion database instead of Telegram. The note is kept in the browser and the box clears at once; a queue delivers it in the background and retries when offline. The panel also lists the latest notes.

A browser page can't call the Notion API, so notes go through a small Google Apps Script web app: `notion-relay/notes_relay.gs`. Setup steps are in the script header and in Settings → «Нотатки в Notion». «Світ» uses a second Notion integration in the other workspace (`WORLD_TOKEN`, `WORLD_DB`). Files and pictures still go only to Telegram.

## Витрата
The fourth tab, «Витрата», records a manual expense or income in the Personal OS spreadsheet, in place of AppSheet. It takes an amount, Витрата/Надходження, a category from `category_rules`, a date and an optional note. The same relay writes one `ledger` row with source `manual`, Direction and amount_in, and keeps the row's `category_final` and `Type` formulas. Setup: add `SHEET_ID` to the script properties, paste the new `notes_relay.gs`, then Deploy → Manage deployments → ✏️ → New version.
