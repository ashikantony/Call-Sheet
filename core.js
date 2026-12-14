// Time sorting and the pasted-list reader. No DOM access.
(function (root) {
  'use strict';

  // A time more than this far before the general call is read as "after midnight".
  const EARLY_WINDOW = 4 * 60;

  function toMinutes(time) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(time || '');
    if (!m || +m[1] > 23 || +m[2] > 59) return null;
    return +m[1] * 60 + +m[2];
  }

  // Night shoots cross midnight: with an 18:00 call, 01:00 comes after 23:00.
  function sortKey(time, generalCall) {
    const t = toMinutes(time);
    if (t === null) return Infinity; // rows without a time go last
    const call = toMinutes(generalCall);
    return call !== null && t < call - EARLY_WINDOW ? t + 24 * 60 : t;
  }

  function sortByTime(rows, field, generalCall) {
    return [...rows].sort((a, b) => {
      const x = sortKey(a[field], generalCall);
      const y = sortKey(b[field], generalCall);
      return x === y ? 0 : x < y ? -1 : 1;
    });
  }

  function formatTime(time) {
    const t = toMinutes(time);
    if (t === null) return '--';
    const h = Math.floor(t / 60);
    const m = String(t % 60).padStart(2, '0');
    return `${h % 12 || 12}:${m} ${h < 12 ? 'AM' : 'PM'}`;
  }

  // Finds the last time written in a line: "7:30 AM", "14:00", "6pm".
  function findTime(line) {
    const pattern = /\b(\d{1,2})(?:[:.](\d{2})\s*([ap]\.?m\b\.?)?|\s*([ap]\.?m\b\.?))/gi;
    let found = null;
    for (const m of line.matchAll(pattern)) {
      let h = +m[1];
      const min = +(m[2] || 0);
      const half = (m[3] || m[4] || '').toLowerCase()[0];
      if (min > 59 || h > 23 || (half && (h < 1 || h > 12))) continue;
      if (half) h = (h % 12) + (half === 'p' ? 12 : 0);
      found = {
        time: `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`,
        rest: line.slice(0, m.index) + ' ' + line.slice(m.index + m[0].length),
      };
    }
    return found;
  }

  const trimPunctuation = (s) => s.replace(/^[\s,|:;\-–—]+|[\s,|:;@\-–—]+$/g, '').replace(/\s+/g, ' ');

  // Rule-based reader for a pasted list. It is not AI.
  function parseList(text) {
    const result = { scenes: [], cast: [], skipped: [] };
    let section = 'scenes';
    for (const raw of String(text).split('\n')) {
      const line = raw.trim();
      if (!line) continue;
      const heading = /^(scenes?|cast|artists?)\s*:?$/i.exec(line);
      if (heading) {
        section = /^scene/i.test(heading[1]) ? 'scenes' : 'cast';
        continue;
      }
      const found = findTime(line);
      const time = found ? found.time : '';
      const body = trimPunctuation(found ? found.rest : line);
      const scene = /^(?:scene|sc\.?|#)?\s*(\d+[A-Za-z]?)(?:$|[\s.):,|\-–—]+)(.*)$/i.exec(body);

      if (section === 'scenes' && scene) {
        result.scenes.push({ no: scene[1], desc: trimPunctuation(scene[2]), time });
        continue;
      }
      const parts = body.split(/\s+as\s+|\s*[,|\t–—]\s*|\s+-\s+/i).map(trimPunctuation).filter(Boolean);
      if (parts.length >= 2 || (section === 'cast' && parts.length === 1)) {
        result.cast.push({ name: parts[0], role: parts.slice(1).join(', '), time });
      } else {
        result.skipped.push(line);
      }
    }
    return result;
  }

  const api = { toMinutes, sortKey, sortByTime, formatTime, findTime, parseList };
  if (typeof module !== 'undefined') module.exports = api;
  else root.CallSheet = api;
})(this);
