# Фокус-помодоро

Помодоро-таймер із задачами з Todoist. Відкривається на GitHub Pages і встановлюється в Chrome як застосунок (значок із хвилинами на панелі завдань).

Todoist-токен вводиться на сторінці й зберігається лише в браузері.

## «Передати» (phone)
`/send/` is a separate small app for the phone: text, links, screenshots and files go to your own Telegram through your bot. Install it from Chrome on Android (⋮ → «Додати на головний екран» / «Встановити застосунок»); it then appears in the system «Поділитися» menu. Bot setup is behind the gear; the token stays in that browser only.

## Нотатки в Notion
The «Передати» panel has a switch: **Telegram / Нотатки / Світ**. In «Нотатки» and «Світ» a text note goes to a Notion database instead of Telegram. The note is kept in the browser and the box clears at once; a queue delivers it in the background and retries when offline. The panel also lists the latest notes.

A browser page can't call the Notion API, so notes go through a small Google Apps Script web app: `notion-relay/notes_relay.gs`. Setup steps are in the script header and in Settings → «Нотатки в Notion». «Світ» uses a second Notion integration in the other workspace (`WORLD_TOKEN`, `WORLD_DB`). Files and pictures still go only to Telegram.
