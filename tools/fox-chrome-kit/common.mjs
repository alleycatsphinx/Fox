import { URL } from 'node:url';

// Never permit a debugging agent to attach to an unrelated Chrome tab.
// The optional FOX_CHROME_URL is an explicit, operator-provided additional target.
export function allowedFoxUrl(text, custom = process.env.FOX_CHROME_URL) {
  let u;
  try { u = new URL(text); } catch { return false; }
  if (!['http:', 'https:'].includes(u.protocol)) return false;
  if (u.username || u.password) return false;
  const local = (u.hostname === '127.0.0.1' || u.hostname === 'localhost') &&
    ['1337', '8410', '5173'].includes(u.port);
  const publicFox = u.protocol === 'https:' &&
    u.hostname === 'fox.secantastronomy.com' && !u.port;
  if (local || publicFox) return true;
  if (!custom) return false;
  try {
    const chosen = new URL(custom);
    return u.origin === chosen.origin &&
      (u.pathname === chosen.pathname || u.pathname.startsWith(chosen.pathname.endsWith('/') ? chosen.pathname : chosen.pathname + '/'));
  } catch { return false; }
}

export function checkMouse(value) {
  const x = Number(value?.x), y = Number(value?.y);
  if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x > 16000 || y > 16000) {
    throw new Error('Mouse coordinates must be finite CSS pixels in [0,16000]');
  }
  const button = value.button ?? 'left';
  if (!['left', 'right', 'middle'].includes(button)) throw new Error('Unsupported mouse button');
  return {x, y, button};
}

export function checkKey(value) {
  const key = value?.key;
  if (typeof key !== 'string' || key.length < 1 || key.length > 30 || /[\u0000-\u001f]/.test(key)) {
    throw new Error('Key must be a short printable key name');
  }
  const named = {
    Space: ' ', ArrowLeft: 'ArrowLeft', ArrowRight: 'ArrowRight',
    ArrowUp: 'ArrowUp', ArrowDown: 'ArrowDown', Escape: 'Escape',
    Enter: 'Enter', Tab: 'Tab', Backspace: 'Backspace', Shift: 'Shift',
  };
  if (key.length !== 1 && !(key in named)) throw new Error('Unsupported key name');
  return named[key] ?? key;
}

export function summarizeTarget(tab) {
  return { id: tab.id, title: tab.title, url: tab.url, type: tab.type };
}
