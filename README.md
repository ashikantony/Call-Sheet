# Call Sheet

Call sheets for film shoots, made with the Malayalam film industry in mind.

**Live app:** ADD_YOUR_LINK_HERE

## Features
- **My call:** pick your name to see your call time and your scenes. Send each actor a personal link.
- **Checks before sending:** late call times, repeated scene numbers, missing times, cast in no scene.
- Several shoot days; "Next day" copies the people and location.
- Scenes with INT/EXT, DAY/NIGHT and cast; breaks, pack-up, crew and nearest hospital.
- Night shoots that cross midnight stay in order. The next item is highlighted on the shoot day.
- **AI helper** (Google Gemini): paste a schedule or add a photo, ask for changes or questions. Changes are shown first, applied only when you accept, and can be undone.
- **WhatsApp:** a ready message for the unit group and for each person, with their call, scenes and link.
- Laptop layout with a live preview beside the editor.
- Add your call to a calendar, print or save as PDF.
- English / Malayalam headings, dark mode, works offline after the first visit.
- Paste a list to add scenes and cast without any key (rule-based).
- Backup and restore. No sign-in and no server.

## Files
| File | Job |
|---|---|
| `core.js` | Time order, time formatting, list reader |
| `model.js` | Data cleaning, checks, share links, calendar file |
| `app.js` | Screens |
| `ai.js` | AI request, answer and change summary |
| `sw.js` | Offline copy |
| `test/` | Tests (the AI tests use a fake service) |

## Run
Serve the folder, for example `python3 -m http.server`, and open `http://localhost:8000`. Tests (Node 18 or newer): `npm test`

## AI helper setup
1. Create a free key at https://aistudio.google.com/apikey
2. Open the ✨ AI tab, paste the key in the API key box, press Save key, then Test. You can save several keys.

Each user adds their own key. It stays in their browser and is never in this repository or in share links. Phone numbers are not sent to the AI. The request includes the rest of the current day's sheet, and Google may use free-tier data, so leave out confidential details.

## Good to know
- A link is a snapshot of one day. After a change, send a new link.
- The sheet is stored inside the link. **Anyone who has it can read it.** Phone numbers are left out unless you tick the box. A personal link opens that person's view but still contains the whole sheet.
- WhatsApp buttons open a prepared message; you press send. The app cannot confirm delivery.
- Data is saved in one browser only, so keep a backup.
- A time more than 4 hours before the general call counts as the next day.
- Automatic cast linking matches whole words, so it can miss Malayalam names with suffixes.
