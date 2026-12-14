// Data model, checks, share links and calendar files. No DOM access.
(function (root) {
  'use strict';
  const C = typeof module !== 'undefined' ? require('./core.js') : root.CallSheet;

  const DAY_FIELDS = ['day', 'date', 'location', 'call', 'wrap', 'hospital', 'notes'];
  const LISTS = {
    scenes: ['no', 'time', 'set', 'when', 'desc'],
    cast: ['id', 'name', 'role', 'time', 'phone'],
    crew: ['dept', 'name', 'time', 'phone'],
    breaks: ['label', 'time'],
  };

  const newId = () => Math.random().toString(36).slice(2, 8);
  const str = (v) => (typeof v === 'string' ? v.slice(0, 500) : '');
  const pick = (obj, keys) => Object.fromEntries(keys.map((k) => [k, str(obj && obj[k])]));
  const array = (v, max) => (Array.isArray(v) ? v.slice(0, max) : []);

  // Data from links, backups and storage is untrusted: rebuild it field by field.
  function cleanDay(data) {
    const day = pick(data, DAY_FIELDS);
    for (const [name, keys] of Object.entries(LISTS)) {
      day[name] = array(data && data[name], 200).map((row) => pick(row, keys));
    }
    day.cast.forEach((c) => { c.id = c.id || newId(); });
    const ids = new Set(day.cast.map((c) => c.id));
    day.scenes.forEach((s, i) => {
      s.cast = array(data.scenes[i] && data.scenes[i].cast, 200).filter((id) => ids.has(id));
    });
    return day;
  }

  function cleanProject(data) {
    const days = array(data && data.days, 60).map(cleanDay);
    return { title: str(data && data.title), days: days.length ? days : [cleanDay({ day: '1' })] };
  }

  // Next shoot day: same people and location, new scenes.
  function nextDay(day) {
    const copy = cleanDay(day);
    const number = parseInt(day.day, 10);
    copy.day = Number.isNaN(number) ? '' : String(number + 1);
    if (day.date) {
      const date = new Date(day.date + 'T00:00:00Z');
      date.setUTCDate(date.getUTCDate() + 1);
      copy.date = date.toISOString().slice(0, 10);
    }
    copy.scenes = [];
    return copy;
  }

  // Links scenes to cast when the description mentions the character or actor.
  function autoLink(day) {
    for (const scene of day.scenes) {
      for (const person of day.cast) {
        const found = [person.role, person.name].some((word) => {
          if (!word || word.length < 2) return false;
          const safe = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          return new RegExp(`(?<![\\p{L}\\p{M}])${safe}(?![\\p{L}\\p{M}])`, 'iu').test(scene.desc);
        });
        if (found && !scene.cast.includes(person.id)) scene.cast.push(person.id);
      }
    }
  }

  // Problems an assistant director would want to catch before sending the sheet.
  function findWarnings(day) {
    const out = [];
    const key = (t) => C.sortKey(t, day.call);
    if (!day.date) out.push('Shoot date is missing.');
    if (!day.location) out.push('Location is missing.');
    if (!day.call) out.push('General call time is missing.');
    const seen = new Set();
    for (const s of day.scenes) {
      const label = `Sc. ${s.no || '?'}`;
      if (s.no && seen.has(s.no.toUpperCase())) out.push(`${label} is listed twice.`);
      seen.add(s.no.toUpperCase());
      if (!s.time) out.push(`${label} has no time.`);
      if (s.time && day.wrap && key(s.time) >= key(day.wrap)) out.push(`${label} starts at or after pack-up.`);
      for (const c of day.cast.filter((p) => s.cast.includes(p.id))) {
        const who = c.name || 'A cast member';
        if (!c.time) out.push(`${who} is in ${label} but has no call time.`);
        else if (s.time && key(c.time) > key(s.time) - 30) {
          out.push(`${who} is called at ${C.formatTime(c.time)}, under 30 minutes before ${label} (${C.formatTime(s.time)}).`);
        }
      }
    }
    if (day.scenes.some((s) => s.cast.length)) {
      for (const c of day.cast) {
        if (!day.scenes.some((s) => s.cast.includes(c.id))) out.push(`${c.name || 'A cast member'} is called but is in no scene.`);
      }
    }
    return [...new Set(out)];
  }

  const scenesFor = (day, id) => C.sortByTime(day.scenes.filter((s) => s.cast.includes(id)), 'time', day.call);

  // Links: "z." is compressed, "j." is plain (for browsers without CompressionStream).
  const toBase64 = (bytes) => {
    let binary = '';
    bytes.forEach((b) => (binary += String.fromCharCode(b)));
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  };
  const fromBase64 = (text) =>
    Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  const pipe = async (bytes, stream) =>
    new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());

  async function encodeShare(title, day) {
    const bytes = new TextEncoder().encode(JSON.stringify({ title, ...day }));
    if (typeof CompressionStream === 'undefined') return 'j.' + toBase64(bytes);
    return 'z.' + toBase64(await pipe(bytes, new CompressionStream('deflate-raw')));
  }

  async function decodeShare(text) {
    try {
      if (text.length > 60000) return null;
      let bytes = fromBase64(text.slice(2));
      if (text.startsWith('z.')) bytes = await pipe(bytes, new DecompressionStream('deflate-raw'));
      else if (!text.startsWith('j.')) return null;
      const data = JSON.parse(new TextDecoder().decode(bytes));
      return data && typeof data === 'object' ? { title: str(data.title), day: cleanDay(data) } : null;
    } catch {
      return null;
    }
  }

  // A calendar file for one person's call, in local ("floating") time.
  function calendarFile(title, day, person) {
    const minutes = C.sortKey(person.time || day.call, day.call);
    if (!day.date || minutes === Infinity) return null;
    const stamp = (m) => new Date(Date.parse(day.date + 'T00:00:00Z') + m * 60000)
      .toISOString().replace(/[-:]/g, '').slice(0, 15);
    const escape = (s) => s.replace(/[\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');
    const scenes = scenesFor(day, person.id).map((s) => `Sc. ${s.no} ${C.formatTime(s.time)} ${s.desc}`);
    return [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//call-sheet//EN', 'BEGIN:VEVENT',
      `UID:${person.id}-${day.date}@call-sheet`,
      `DTSTAMP:${stamp(0)}Z`,
      `DTSTART:${stamp(minutes)}`,
      `DTEND:${stamp(minutes + 60)}`,
      `SUMMARY:${escape(`Call: ${title || 'Shoot'} - ${person.name}`)}`,
      `LOCATION:${escape(day.location)}`,
      `DESCRIPTION:${escape(scenes.join('\n'))}`,
      'BEGIN:VALARM', 'TRIGGER:-PT1H', 'ACTION:DISPLAY', 'DESCRIPTION:Call time', 'END:VALARM',
      'END:VEVENT', 'END:VCALENDAR',
    ].join('\r\n');
  }

  const api = { LISTS, newId, cleanDay, cleanProject, nextDay, autoLink, findWarnings, scenesFor, encodeShare, decodeShare, calendarFile };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Model = api;
})(this);
