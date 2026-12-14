// Screen code. State lives in `project`; each tab is redrawn from it.
(function () {
  'use strict';
  const { sortKey, sortByTime, formatTime, parseList } = window.CallSheet;
  const M = window.Model;
  const AI = window.AI;
  const wide = window.matchMedia('(min-width: 900px)');
  const STORE = 'callsheet.v2';
  const $ = (id) => document.getElementById(id);

  const TEXT = {
    en: { title: 'Call Sheet', day: 'Day', call: 'General call', wrap: 'Pack-up', location: 'Location', hospital: 'Nearest hospital', notes: 'Notes', schedule: 'Schedule', cast: 'Cast', crew: 'Crew', scene: 'Sc.', next: 'next day', map: 'Open map', none: 'Nothing added yet', who: 'Who are you?', everyone: 'Show everything', myCall: 'Your call', myScenes: 'Your scenes', noScenes: 'No scenes linked to you', up: 'NEXT', INT: 'INT', EXT: 'EXT', DAY: 'DAY', NIGHT: 'NIGHT' },
    ml: { title: 'കോൾ ഷീറ്റ്', day: 'ദിവസം', call: 'ജനറൽ കോൾ', wrap: 'പാക്കപ്പ്', location: 'ലൊക്കേഷൻ', hospital: 'അടുത്തുള്ള ആശുപത്രി', notes: 'കുറിപ്പുകൾ', schedule: 'ഷെഡ്യൂൾ', cast: 'അഭിനേതാക്കൾ', crew: 'ക്രൂ', scene: 'സീൻ', next: 'അടുത്ത ദിവസം', map: 'മാപ്പ് തുറക്കുക', none: 'ഒന്നും ചേർത്തിട്ടില്ല', who: 'നിങ്ങൾ ആരാണ്?', everyone: 'എല്ലാം കാണിക്കുക', myCall: 'നിങ്ങളുടെ കോൾ', myScenes: 'നിങ്ങളുടെ സീനുകൾ', noScenes: 'നിങ്ങൾക്ക് സീനുകൾ ചേർത്തിട്ടില്ല', up: 'അടുത്തത്', INT: 'അകം', EXT: 'പുറം', DAY: 'പകൽ', NIGHT: 'രാത്രി' },
  };

  const SAMPLE = {
    title: 'മഴയത്ത് (sample)',
    days: [{
      day: '4', date: '2026-12-18', location: 'Fort Kochi', call: '06:00', wrap: '18:30',
      hospital: 'Add the nearest hospital and its number', notes: 'Carry rain covers.',
      cast: [
        { id: 'anu', name: 'Anu Mathew', role: 'Meera', time: '05:30' },
        { id: 'rahul', name: 'Rahul Nair', role: 'Sunny', time: '06:30' },
        { id: 'babu', name: 'Babu K.', role: 'Tea shop owner', time: '07:15' },
      ],
      scenes: [
        { no: '12', time: '07:30', set: 'INT', when: 'DAY', desc: 'ചായക്കട: മീരയും സണ്ണിയും ആദ്യം കാണുന്നു', cast: ['anu', 'rahul', 'babu'] },
        { no: '15A', time: '10:45', set: 'EXT', when: 'DAY', desc: 'Church road walk and talk', cast: ['anu', 'rahul'] },
        { no: '21', time: '17:00', set: 'EXT', when: 'DAY', desc: 'Boat jetty: Meera waits for the last ferry', cast: ['anu'] },
      ],
      crew: [
        { dept: 'Camera', name: 'Vineeth', time: '05:45' },
        { dept: 'Make-up', name: 'Shaji', time: '05:00' },
      ],
      breaks: [{ label: 'Breakfast', time: '08:30' }, { label: 'Lunch', time: '13:00' }],
    }],
  };

  // Each editor field: [key, label, input type]
  const FIELDS = {
    cast: [['name', 'Name', 'text'], ['role', 'Character', 'text'], ['time', 'Call time', 'time'], ['phone', 'Phone', 'tel']],
    crew: [['dept', 'Department', 'text'], ['name', 'Name', 'text'], ['time', 'Call time', 'time'], ['phone', 'Phone', 'tel']],
    breaks: [['label', 'Break', 'text'], ['time', 'Time', 'time']],
    scenes: [['no', 'Scene no.', 'text'], ['time', 'Time', 'time'], ['set', 'Int / Ext', ['', 'INT', 'EXT']], ['when', 'Day / Night', ['', 'DAY', 'NIGHT']], ['desc', 'Short description', 'text']],
  };

  const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
  const write = (k, v) => { try { localStorage.setItem(k, v); return true; } catch { return false; } };
  const loadSaved = () => {
    try { return M.cleanProject(JSON.parse(read(STORE))); } catch { return M.cleanProject(null); }
  };

  let project = loadSaved();
  let current = 0;       // index of the shoot day being edited
  let tab = 'day';
  let shared = null;     // { title, day } when opened from a link
  let viewer = '';       // cast id for the "my call" view
  let lang = read(STORE + '.lang') === 'ml' ? 'ml' : 'en';
  let chat = [];         // AI conversation, kept only while the page is open
  let pending = null;    // an AI change waiting for "Apply"
  let undo = null;       // the day as it was before the last AI change
  let includePhones = false;

  const day = () => (shared ? shared.day : project.days[current]);
  const title = () => (shared ? shared.title : project.title);
  const say = (message) => { $('status').textContent = message; };
  function save() {
    if (!write(STORE, JSON.stringify(project))) say('This browser is not saving data. Download a backup.');
    renderSide();
  }

  // On laptops the sheet is shown beside the editor and updates as you type.
  function renderSide() {
    const show = wide.matches && !shared && tab !== 'sheet';
    document.body.classList.toggle('split', show);
    $('side').replaceChildren(...(show ? [preview()] : []));
  }

  // Text is always added as text, never as HTML.
  function el(tag, props = {}, ...children) {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children.filter((c) => c !== null && c !== undefined && c !== false));
    return node;
  }
  const button = (text, onclick, className = '') => el('button', { type: 'button', textContent: text, onclick, className });
  const card = (heading, ...children) => el('div', { className: 'card' }, heading && el('h2', { textContent: heading }), ...children);

  function field(target, [key, label, type], after) {
    let input;
    if (Array.isArray(type)) {
      input = el('select', {}, ...type.map((v) => el('option', { value: v, textContent: v || '-' })));
    } else if (type === 'area') {
      input = el('textarea', { rows: 2 });
    } else {
      input = el('input', { type });
    }
    input.value = target[key] || '';
    input.addEventListener('input', () => { target[key] = input.value; save(); if (after) after(); });
    return el('label', { className: 'f-' + key }, el('span', { textContent: label }), input);
  }

  function listCard(heading, kind, extra) {
    const rows = day()[kind];
    const items = rows.map((row, i) => {
      const remove = button('Remove', () => {
        rows.splice(i, 1);
        if (kind === 'cast') day().scenes.forEach((s) => { s.cast = s.cast.filter((id) => id !== row.id); });
        save();
        render();
      }, 'danger small');
      return el('div', { className: 'item' },
        el('div', { className: 'grid' }, ...FIELDS[kind].map((f) => field(row, f))),
        extra && extra(row), remove);
    });
    const add = button('+ Add', () => {
      const row = Object.fromEntries(M.LISTS[kind].map((k) => [k, '']));
      if (kind === 'cast') row.id = M.newId();
      if (kind === 'scenes') row.cast = [];
      rows.push(row);
      save();
      render();
      const all = $('view').querySelectorAll(`[data-list="${kind}"] .item`);
      all[all.length - 1].querySelector('input').focus();
    }, 'add');
    const node = card(heading, ...items, add);
    node.dataset.list = kind;
    return node;
  }

  // Tap a name to put that actor in the scene.
  function castChips(scene) {
    if (!day().cast.length) return el('p', { className: 'hint', textContent: 'Add cast under People to link them to scenes.' });
    return el('div', { className: 'chips' }, ...day().cast.map((c) => {
      const chip = button(c.role || c.name || '?', () => {
        scene.cast = scene.cast.includes(c.id) ? scene.cast.filter((id) => id !== c.id) : [...scene.cast, c.id];
        chip.ariaPressed = String(scene.cast.includes(c.id));
        save();
      });
      chip.ariaPressed = String(scene.cast.includes(c.id));
      return chip;
    }));
  }

  function dayTab() {
    const d = day();
    return [
      card('Shoot day',
        field(project, ['title', 'Film title', 'text']),
        el('div', { className: 'grid' },
          field(d, ['date', 'Date', 'date'], renderDayList), field(d, ['day', 'Day no.', 'text'], renderDayList),
          field(d, ['call', 'General call', 'time']), field(d, ['wrap', 'Pack-up', 'time'])),
        field(d, ['location', 'Location', 'text']),
        field(d, ['hospital', 'Nearest hospital and number', 'text']),
        field(d, ['notes', 'Notes', 'area'])),
      listCard('Breaks', 'breaks'),
      card('Backup',
        el('p', { className: 'hint', textContent: 'Your work is saved only in this browser. Keep a backup file.' }),
        el('div', { className: 'actions' },
          button('Download backup', () => download('call-sheet-backup.json', JSON.stringify(project), 'application/json')),
          button('Restore backup', restore),
          button('Load sample', () => replaceProject(SAMPLE, 'Replace everything with the sample?')),
          button('Clear all', () => replaceProject(null, 'Delete all days?'), 'danger'))),
    ];
  }

  function scenesTab() {
    const paste = el('textarea', { rows: 6, placeholder: '12 - Meera reaches the tea shop - 7:30 AM\nCast\nAnu Mathew as Meera 6:00 AM' });
    const fill = button('Add to sheet', () => {
      const { scenes, cast, skipped } = parseList(paste.value);
      const d = day();
      d.cast.push(...cast.map((c) => ({ ...c, phone: '', id: M.newId() })));
      d.scenes.push(...scenes.map((s) => ({ ...s, set: '', when: '', cast: [] })));
      M.autoLink(d);
      save();
      render();
      say(`Added ${scenes.length} scene(s) and ${cast.length} cast.` + (skipped.length ? ` Could not read: ${skipped.join(' | ')}` : ' Check times and cast.'));
    });
    return [
      listCard('Scenes', 'scenes', castChips),
      el('details', { className: 'card' }, el('summary', { textContent: 'Paste a list to fill the sheet' }),
        el('p', { className: 'hint', textContent: 'One item per line, with AM/PM or 24-hour time. Names in a description are linked to the scene.' }),
        paste, fill),
    ];
  }

  function formatDate(iso) {
    const date = new Date(iso + 'T00:00:00');
    if (!iso || Number.isNaN(date.getTime())) return '--';
    return new Intl.DateTimeFormat(lang === 'ml' ? 'ml-IN' : 'en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(date);
  }

  function timeLabel(time) {
    const key = sortKey(time, day().call);
    return formatTime(time) + (key !== Infinity && key >= 1440 ? ` (${TEXT[lang].next})` : '');
  }

  const phoneLink = (phone) => phone && el('a', { href: 'tel:' + phone.replace(/[^\d+]/g, ''), textContent: phone });

  function row(time, heading, lines, className = '') {
    return el('li', { className }, el('time', { textContent: timeLabel(time) }),
      el('div', {}, el('b', { textContent: heading }), ...lines.filter(Boolean).map((l) => el('span', {}, l))));
  }

  function block(heading, rows) {
    return el('div', { className: 'block' }, el('h3', { textContent: heading }),
      rows.length ? el('ol', {}, ...rows) : el('p', { className: 'hint', textContent: TEXT[lang].none }));
  }

  // The first scene or break still to come, only on the shoot date itself.
  function nextItem(items) {
    const d = day();
    if (!d.date) return null;
    const minutes = (Date.now() - new Date(d.date + 'T00:00:00').getTime()) / 60000;
    if (minutes < 0 || minutes > 36 * 60) return null;
    return items.find((i) => i.time && sortKey(i.time, d.call) >= minutes) || null;
  }

  function sceneRow(s, upcoming) {
    const t = TEXT[lang];
    const names = day().cast.filter((c) => s.cast.includes(c.id)).map((c) => c.role || c.name).join(', ');
    const heading = [`${t.scene} ${s.no}`, t[s.set], t[s.when]].filter(Boolean).join(' · ') + (s === upcoming ? `  ◀ ${t.up}` : '');
    return row(s.time, heading, [s.desc, names], s === upcoming ? 'now' : '');
  }

  function preview() {
    const t = TEXT[lang];
    const d = day();
    const me = d.cast.find((c) => c.id === viewer);
    const items = sortByTime([...d.scenes.map((s) => ({ time: s.time, scene: s })), ...d.breaks.map((b) => ({ time: b.time, pause: b }))], 'time', d.call);
    const upcoming = nextItem(items);
    const fact = (label, value, extra, big) => el('div', {}, el('dt', { textContent: label }), el('dd', { className: big ? 'big' : '' }, value || '--', extra));
    const map = d.location && el('a', { className: 'no-print', textContent: t.map, target: '_blank', rel: 'noopener', href: 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(d.location) });

    const parts = [
      el('div', { className: 'slate' },
        el('p', { textContent: t.title + (d.day ? ` · ${t.day} ${d.day}` : '') }),
        el('h1', { textContent: title() || t.title }),
        el('p', { textContent: formatDate(d.date) })),
    ];
    if (me) {
      const mine = M.scenesFor(d, me.id);
      parts.push(el('div', { className: 'mine' },
        el('h3', { textContent: `${t.myCall}: ${me.name}` }),
        el('p', { className: 'huge', textContent: timeLabel(me.time || d.call) }),
        el('h3', { textContent: t.myScenes }),
        mine.length ? el('ol', {}, ...mine.map((s) => sceneRow(s))) : el('p', { textContent: t.noScenes })));
    }
    parts.push(el('dl', { className: 'facts' },
      fact(t.call, formatTime(d.call), null, true), fact(t.wrap, d.wrap && timeLabel(d.wrap), null, true),
      fact(t.location, d.location, map), fact(t.hospital, d.hospital)));
    if (d.notes) parts.push(el('div', { className: 'block' }, el('h3', { textContent: t.notes }), el('p', { className: 'notes', textContent: d.notes })));
    if (!me) {
      parts.push(
        block(t.schedule, items.map((i) => (i.scene ? sceneRow(i.scene, upcoming && upcoming.scene) : row(i.time, i.pause.label, [], 'pause')))),
        block(t.cast, sortByTime(d.cast, 'time', d.call).map((c) => row(c.time, c.name, [c.role, phoneLink(c.phone)]))));
      if (d.crew.length) parts.push(block(t.crew, sortByTime(d.crew, 'time', d.call).map((c) => row(c.time, c.dept || c.name, [c.dept && c.name, phoneLink(c.phone)]))));
    }
    return el('article', { id: 'preview' }, ...parts);
  }

  // Phone numbers are left out of links unless the sender asks for them.
  async function shareUrl(forId) {
    const d = shared || includePhones ? day() : AI.withoutPhones(day());
    const code = await M.encodeShare(title(), d);
    return `${location.origin}${location.pathname}#s=${code}` + (forId ? `&me=${forId}` : '');
  }

  async function share() {
    const url = await shareUrl(viewer);
    try {
      if (navigator.share) return await navigator.share({ title: title() || 'Call sheet', url });
      await navigator.clipboard.writeText(url);
      say('Link copied.');
    } catch (error) {
      if (error.name !== 'AbortError') prompt('Copy this link:', url);
    }
  }

  // The WhatsApp text for the whole group, or for one person.
  async function message(person, isCast) {
    const t = TEXT[lang];
    const d = day();
    const lines = [`🎬 *${title() || t.title}*` + (d.day ? ` - ${t.day} ${d.day}` : ''), formatDate(d.date), `📍 ${d.location || '--'}`, ''];
    const scene = (s) => `• ${timeLabel(s.time)} - ${t.scene} ${s.no}: ${s.desc}`;
    if (person) {
      lines.push(`${person.name}, ${t.myCall}: *${timeLabel(person.time || d.call)}*`);
      if (isCast) lines.push(...M.scenesFor(d, person.id).map(scene));
    } else {
      lines.push(`${t.call}: *${formatTime(d.call)}*`, ...sortByTime(d.scenes, 'time', d.call).map(scene));
      if (d.wrap) lines.push(`${t.wrap}: ${timeLabel(d.wrap)}`);
    }
    if (d.notes) lines.push('', d.notes);
    lines.push('', await shareUrl(person && isCast ? person.id : ''));
    return lines.join('\n');
  }

  // A wa.me number needs the country code; 10-digit numbers are taken as Indian.
  function waUrl(phone, text) {
    let number = (phone || '').replace(/\D/g, '');
    if (number.length === 10) number = '91' + number;
    return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
  }

  // Remembers what was sent, so a later change shows "send again".
  function fingerprint() {
    const text = JSON.stringify([title(), AI.withoutPhones(day())]);
    let hash = 0;
    for (let i = 0; i < text.length; i++) hash = (hash * 31 + text.charCodeAt(i)) | 0;
    return String(hash);
  }
  const sentLog = () => { try { return JSON.parse(read(STORE + '.sent')) || {}; } catch { return {}; } };

  // Real links (not window.open) so phones and pop-up blockers allow them.
  function sendRow(label, detail, person, isCast) {
    const id = `${day().date}:${person ? person.id || `${person.dept}:${person.name}` : 'group'}`;
    const now = fingerprint();
    const state = el('span', { className: 'state' });
    const link = el('a', { className: 'btn wa', target: '_blank', rel: 'noopener', textContent: 'Send' });
    const mark = () => {
      const before = sentLog()[id];
      state.textContent = !before ? '' : before === now ? '✓ Opened in WhatsApp' : '⚠ Changed, send again';
    };
    message(person, isCast).then((text) => { link.href = waUrl(person && person.phone, text); });
    link.addEventListener('click', () => { write(STORE + '.sent', JSON.stringify({ ...sentLog(), [id]: now })); setTimeout(mark); });
    mark();
    return el('li', { className: 'send' }, el('div', {}, el('b', { textContent: label }), el('small', { textContent: detail }), state), link);
  }

  function whatsappCard() {
    const d = day();
    const detail = (p) => `${timeLabel(p.time || d.call)} · ${p.phone || 'pick contact in WhatsApp'}`;
    const phones = el('input', { type: 'checkbox', checked: includePhones });
    phones.addEventListener('change', () => { includePhones = phones.checked; render(); });
    return card('Send on WhatsApp',
      el('label', { className: 'check' }, phones, el('span', { textContent: 'Include phone numbers in links (anyone with the link can see them)' })),
      el('ul', { className: 'sendlist' },
        sendRow('Unit group', 'Full schedule', null, false),
        ...d.cast.map((c) => sendRow(c.name || c.role || 'Cast', detail(c), c, true)),
        ...d.crew.map((c) => sendRow(c.name || c.dept || 'Crew', detail(c), c, false))),
      el('p', { className: 'hint', textContent: 'Each button opens WhatsApp with the message ready. You press send there.' }));
  }

  const toBase64 = (file) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve({ type: file.type, data: reader.result.split(',')[1] });
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });

  async function runAI(request, file) {
    const keys = savedKeys();
    if (!keys.length) return say('Paste your API key in the box above and press Save key.');
    if (!request && !file) return say('Type a request or choose a photo.');
    if (file && file.size > 4 * 1024 * 1024) return say('That photo is over 4 MB. Use a smaller one.');
    const target = current;
    const before = day();
    chat.push({ who: 'You', text: request || 'Photo of a schedule' });
    chat.push({ who: 'AI', text: 'Thinking…', busy: true });
    pending = null;
    render();
    try {
      const answer = await AI.ask({ keys, day: before, request: request || 'Add everything in this photo to the sheet.', image: file && await toBase64(file) });
      chat[chat.length - 1] = { who: 'AI', text: answer.reply || 'Done.' };
      if (answer.day) {
        const next = AI.merge(before, answer.day);
        const changes = AI.describe(before, next);
        if (changes.length) pending = { index: target, before: JSON.stringify(before), next, changes };
      }
    } catch (error) {
      chat[chat.length - 1] = { who: 'AI', text: error instanceof TypeError ? 'No connection. Check your internet.' : error.message };
    }
    render();
  }

  function applyPending() {
    if (JSON.stringify(project.days[pending.index]) !== pending.before) {
      pending = null;
      render();
      return say('The sheet changed since you asked. Please ask again.');
    }
    undo = { index: pending.index, day: project.days[pending.index], after: JSON.stringify(pending.next) };
    project.days[pending.index] = pending.next;
    current = pending.index;
    pending = null;
    save();
    render();
    say('Applied. Check the sheet before sending.');
  }

  // Undo only if nothing was edited by hand since, so no work is lost.
  function undoAI() {
    const safe = JSON.stringify(project.days[undo.index]) === undo.after;
    if (safe) { project.days[undo.index] = undo.day; current = undo.index; }
    undo = null;
    save();
    render();
    say(safe ? 'Undone.' : 'You edited the sheet after that change, so it was not undone.');
  }

  const savedKeys = () => AI.parseKeys(read(STORE + '.key'));

  function storeKeys(keys) {
    if (!write(STORE + '.key', keys.join('\n'))) return say('This browser would not save the key. Turn off private mode.');
    render();
  }

  function keyCard() {
    const keys = savedKeys();
    const input = el('input', { type: 'password', id: 'apiKey', placeholder: 'Paste your API key here', autocomplete: 'off' });
    const add = () => {
      const fresh = AI.parseKeys(input.value);
      if (!fresh.length) return say('Paste a key first.');
      storeKeys([...new Set([...keys, ...fresh])]);
      say('Key saved. Press Test to check it.');
    };
    input.addEventListener('keydown', (event) => { if (event.key === 'Enter') add(); });

    const list = keys.map((key, i) => {
      const result = el('small', { className: 'state', role: 'status' });
      return el('li', { className: 'send' },
        el('div', {}, el('b', { textContent: `Key ${i + 1}: ••••${key.slice(-4)}` }), result),
        el('div', { className: 'keybuttons' },
          button('Test', async () => { result.textContent = 'Testing…'; result.textContent = await AI.testKey(key); }),
          button('Remove', () => storeKeys(keys.filter((k) => k !== key)), 'danger')));
    });

    return card('API key',
      el('label', {}, el('span', { textContent: 'Gemini API key' }), input),
      el('div', { className: 'actions' }, button('Save key', add, 'primary')),
      list.length > 0 && el('ul', { className: 'sendlist' }, ...list),
      el('p', { className: 'hint' }, 'Get a free key at ',
        el('a', { href: 'https://aistudio.google.com/apikey', target: '_blank', rel: 'noopener', textContent: 'Google AI Studio' }),
        '. Keys stay in this browser and are sent only to Google. You can save more than one; the next is used if one fails. On the free tier Google may use what you send, so leave out confidential story details.'));
  }

  function aiTab() {
    const box = el('textarea', { rows: 4, placeholder: 'Paste a WhatsApp schedule, or ask: move scene 12 to 9 AM' });
    const photo = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp' });
    const send = button('Ask AI', () => runAI(box.value.trim(), photo.files[0]), 'primary');
    send.disabled = chat.some((m) => m.busy);
    const ideas = ['Check this schedule for problems', 'Add lunch at 1 PM and pack-up at 6 PM', 'ഇന്നത്തെ ഷെഡ്യൂൾ ചുരുക്കി പറയൂ'];
    return [
      keyCard(),
      card('AI helper',
        el('div', { className: 'chips' }, ...ideas.map((i) => button(i, () => { box.value = i; box.focus(); }))),
        ...chat.map((m) => el('p', { className: 'msg ' + (m.who === 'You' ? 'you' : 'ai'), textContent: m.text })),
        pending && el('div', { className: 'proposal' },
          el('h3', { textContent: 'Suggested changes (nothing is changed yet)' }),
          el('ul', {}, ...pending.changes.map((c) => el('li', { textContent: c }))),
          el('div', { className: 'actions' }, button('Apply', applyPending, 'primary'), button('Discard', () => { pending = null; render(); }))),
        undo && !pending && button('Undo last AI change', undoAI),
        box,
        el('label', {}, el('span', { textContent: 'Or a photo of a written schedule' }), photo),
        send),
    ];
  }

  function download(name, text, type) {
    const url = URL.createObjectURL(new Blob([text], { type }));
    el('a', { href: url, download: name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function restore() {
    const input = el('input', { type: 'file', accept: '.json,application/json' });
    input.addEventListener('change', async () => {
      try {
        const data = JSON.parse(await input.files[0].text());
        if (!Array.isArray(data.days)) throw new Error('not a backup');
        replaceProject(data, 'Replace your current work with this backup?');
      } catch {
        say('That file is not a call sheet backup.');
      }
    });
    input.click();
  }

  function replaceProject(data, question) {
    if (!confirm(question)) return;
    project = M.cleanProject(data);
    current = 0;
    chat = [];
    pending = undo = null;
    viewer = '';
    save();
    render();
  }

  function sheetTab() {
    const d = day();
    const me = d.cast.find((c) => c.id === viewer);
    const picker = el('select', {}, el('option', { value: '', textContent: TEXT[lang].everyone }),
      ...d.cast.map((c) => el('option', { value: c.id, textContent: c.name || c.role || '?' })));
    picker.value = me ? viewer : '';
    picker.addEventListener('change', () => { viewer = picker.value; render(); });

    const warnings = shared ? [] : M.findWarnings(d);
    const actions = el('div', { className: 'actions no-print' },
      button('Share link', share, 'primary'),
      me && button('Add to calendar', () => {
        const file = M.calendarFile(title(), d, me);
        if (file) download('call-time.ics', file, 'text/calendar');
        else say('A date and a call time are needed for the calendar.');
      }),
      button('Print / PDF', () => window.print()),
      shared && button('Edit a copy', editCopy));

    return [
      warnings.length > 0 && el('details', { className: 'card warn no-print', open: warnings.length < 5 },
        el('summary', { textContent: `⚠ ${warnings.length} thing(s) to check` }),
        el('ul', {}, ...warnings.map((w) => el('li', { textContent: w })))),
      d.cast.length > 0 && el('label', { className: 'no-print' }, el('span', { textContent: TEXT[lang].who }), picker),
      preview(),
      actions,
      !shared && whatsappCard(),
    ];
  }

  // Adds the shared day to the viewer's own work; nothing is overwritten.
  function editCopy() {
    const saved = loadSaved();
    const blank = JSON.stringify(saved.days) === JSON.stringify(M.cleanProject(null).days);
    project = M.cleanProject({ title: shared.title || saved.title, days: blank ? [shared.day] : [...saved.days, shared.day] });
    current = project.days.length - 1;
    shared = null;
    save();
    history.replaceState(null, '', location.pathname);
    $('banner').hidden = true;
    tab = 'day';
    render();
  }

  function renderDayList() {
    const select = $('daySelect');
    select.replaceChildren(...project.days.map((d, i) => el('option', { value: i, textContent: `Day ${d.day || i + 1}${d.date ? ' · ' + d.date : ''}` })));
    select.value = current;
    $('deleteDay').disabled = project.days.length === 1;
  }

  function render() {
    const views = { day: dayTab, scenes: scenesTab, ai: aiTab, people: () => [listCard('Cast', 'cast'), listCard('Crew', 'crew')], sheet: sheetTab };
    const name = shared ? 'sheet' : tab;
    $('editorNav').hidden = Boolean(shared);
    if (!shared) renderDayList();
    document.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
    $('lang').textContent = lang === 'ml' ? 'English' : 'മലയാളം';
    $('view').replaceChildren(...views[name]().filter(Boolean));
    renderSide();
    say('');
  }

  async function start() {
    const match = /^#s=([^&]+)(?:&me=([\w-]+))?$/.exec(location.hash);
    shared = match ? await M.decodeShare(match[1]) : null;
    viewer = (shared && match[2]) || '';
    $('banner').hidden = !location.hash;
    $('banner').textContent = shared
      ? 'Shared call sheet. Ask the sender for a new link if plans change.'
      : 'That link is broken or incomplete. Ask the sender to share it again.';
    render();
  }

  document.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { tab = b.dataset.tab; render(); scrollTo(0, 0); }));
  $('daySelect').addEventListener('change', (e) => { current = Number(e.target.value); viewer = ''; chat = []; pending = null; render(); });
  $('addDay').addEventListener('click', () => {
    project.days.push(M.nextDay(project.days[project.days.length - 1]));
    current = project.days.length - 1;
    save();
    tab = 'day';
    render();
  });
  $('deleteDay').addEventListener('click', () => {
    if (!confirm('Delete this shoot day?')) return;
    project.days.splice(current, 1);
    pending = undo = null;
    current = Math.max(0, current - 1);
    save();
    render();
  });
  $('lang').addEventListener('click', () => { lang = lang === 'en' ? 'ml' : 'en'; write(STORE + '.lang', lang); render(); });
  window.addEventListener('hashchange', start);
  wide.addEventListener('change', render);
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
  start();
})();
