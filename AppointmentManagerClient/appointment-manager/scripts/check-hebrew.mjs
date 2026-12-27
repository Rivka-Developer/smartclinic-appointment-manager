// בודק שאין טקסט עברי בקוד מחוץ למילונים (core/i18n). הערות מוסרות לפני הבדיקה.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const root = new URL('../src/app/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const decodedRoot = decodeURIComponent(root);
const HEB = /[\u0590-\u05FF]/;
// המילונים, ושירות הלוח העברי (אותיות לספירת ימים ושנים – לא טקסט ממשק)
const ALLOW = [`core${sep}i18n${sep}`, `core${sep}services${sep}hebrew-calendar.service.ts`];

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|html)$/.test(name) && !name.endsWith('.spec.ts')) out.push(p);
  }
  return out;
}

// מחליף הערות ברווחים (שומר שורות כדי שמספרי השורות יישארו נכונים)
function stripComments(src, isHtml) {
  const blank = (m) => m.replace(/[^\n]/g, ' ');
  if (isHtml) return src.replace(/<!--[\s\S]*?-->/g, blank);
  let out = '';
  let i = 0;
  while (i < src.length) {
    const c = src[i], n = src[i + 1];
    if (c === '/' && n === '/') {
      const end = src.indexOf('\n', i);
      const stop = end === -1 ? src.length : end;
      out += blank(src.slice(i, stop)); i = stop;
    } else if (c === '/' && n === '*') {
      const end = src.indexOf('*/', i + 2);
      const stop = end === -1 ? src.length : end + 2;
      out += blank(src.slice(i, stop)); i = stop;
    } else if (c === '"' || c === "'" || c === '`') {
      let j = i + 1;
      while (j < src.length && src[j] !== c) { if (src[j] === '\\') j++; j++; }
      out += src.slice(i, j + 1); i = j + 1;
    } else { out += c; i++; }
  }
  // הערות CSS בתוך styles של קומפוננטה (נמצאות בתוך מחרוזת)
  return out.replace(/\/\*[\s\S]*?\*\//g, blank);
}

let found = 0;
for (const file of walk(decodedRoot)) {
  const rel = relative(decodedRoot, file);
  if (ALLOW.some((a) => rel.startsWith(a))) continue;
  const lines = stripComments(readFileSync(file, 'utf8'), file.endsWith('.html')).split('\n');
  lines.forEach((line, idx) => {
    if (HEB.test(line)) { found++; console.log(`${rel}:${idx + 1}: ${line.trim()}`); }
  });
}
if (found) { console.error(`\n${found} lines with Hebrew outside the dictionaries`); process.exit(1); }
console.log('No Hebrew outside the dictionaries');
