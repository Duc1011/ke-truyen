const fs = require('node:fs');
const path = require('node:path');

function errorText(text, limit) {
  if (typeof text !== 'string') return undefined;
  return text.replace(/https?:\/\/[^\s<>"'\x60]+/gi, value => {
    const url = URL.parse(value);
    return url ? url.origin + url.pathname : value.split(/[?#]/, 1)[0];
  }).replace(/(["'])(?:[a-z]:[\\/]|\\\\|\/(?:Users|home)\/)[^"'\r\n]+\1/gi, '$1[đường dẫn trên máy]$1')
    .slice(0, limit);
}

function logger(directory) {
  const current = path.join(directory, 'ke-truyen.log');
  const limit = 1024 * 1024;

  function write(level, context, details = {}) {
    try {
      fs.mkdirSync(directory, { recursive: true });
      const url = URL.parse(details.url || '');
      const location = url && /^https?:$/.test(url.protocol) ? url.origin + url.pathname : undefined;
      const failure = details.error;
      const code = /^[A-Z0-9_]{1,45}$/.test(failure?.code || '') ? failure.code : undefined;
      const name = errorText(failure?.name, 80);
      const message = errorText(failure?.message, 200);
      const line = JSON.stringify({ time: new Date().toISOString(), level, context, location, code, name, message }) + '\n';
      const bytes = fs.statSync(current, { throwIfNoEntry: false })?.size || 0;
      if (bytes + Buffer.byteLength(line) > limit) {
        fs.rmSync(current + '.2', { force: true });
        if (fs.existsSync(current + '.1')) fs.renameSync(current + '.1', current + '.2');
        fs.renameSync(current, current + '.1');
      }
      fs.appendFileSync(current, line);
    } catch {
      // Logging must not stop the reader if storage is unavailable.
      console.error('Không ghi được nhật ký Kệ Truyện.');
    }
  }

  return {
    info: (context, details) => write('info', context, details),
    warn: (context, details) => write('warn', context, details),
    error: (context, details) => write('error', context, details),
  };
}

module.exports = { logger };
