// Minimal .xlsx reader: returns the first sheet as an array of rows (arrays of string | number | null).
import { unzipSync, strFromU8 } from 'fflate';

const MAX_UNZIPPED = 300 * 1024 * 1024;
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

const decode = (s) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (whole, e) => {
    if (e[0] === '#') {
      const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1));
      return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
    return ENTITIES[e] ?? whole;
  });

const textOf = (xml) => {
  let out = '';
  for (const m of xml.matchAll(/<t(?:\s[^>]*)?>([^<]*)<\/t>/g)) out += decode(m[1]);
  return out;
};

const columnIndex = (ref) => {
  let n = 0;
  for (const ch of ref) {
    if (ch < 'A' || ch > 'Z') break;
    n = n * 26 + ch.charCodeAt(0) - 64;
  }
  return n - 1;
};

function firstSheetPath(files) {
  const workbook = files['xl/workbook.xml'] && strFromU8(files['xl/workbook.xml']);
  const rels = files['xl/_rels/workbook.xml.rels'] && strFromU8(files['xl/_rels/workbook.xml.rels']);
  const id = workbook?.match(/<sheet\s[^>]*r:id="([^"]+)"/)?.[1];
  if (id && rels) {
    for (const [tag] of rels.matchAll(/<Relationship\s[^>]*>/g)) {
      if (tag.includes(`Id="${id}"`)) {
        const target = tag.match(/Target="([^"]+)"/)?.[1];
        if (target) return target.startsWith('/') ? target.slice(1) : `xl/${target}`;
      }
    }
  }
  return 'xl/worksheets/sheet1.xml';
}

export function readXlsx(buffer) {
  let total = 0;
  const files = unzipSync(new Uint8Array(buffer), {
    filter: (f) => {
      if (!/^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[^/]+\.xml)$/.test(f.name)) return false;
      total += f.originalSize;
      if (total > MAX_UNZIPPED) throw new Error('File is too large');
      return true;
    },
  });
  const sheet = files[firstSheetPath(files)];
  if (!sheet) throw new Error('No sheet found');

  const shared = [];
  if (files['xl/sharedStrings.xml']) {
    for (const m of strFromU8(files['xl/sharedStrings.xml']).matchAll(/<si(?:\s[^>]*)?>([\s\S]*?)<\/si>|<si\s*\/>/g)) {
      shared.push(m[1] ? textOf(m[1]) : '');
    }
  }

  const rows = [];
  for (const row of strFromU8(sheet).matchAll(/<row(?:\s[^>]*?)?>([\s\S]*?)<\/row>/g)) {
    const cells = [];
    let next = 0;
    for (const c of row[1].matchAll(/<c(\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = c[1] ?? '';
      const ref = attrs.match(/\sr="([A-Z]+)\d+"/)?.[1];
      const i = ref ? columnIndex(ref) : next;
      next = i + 1;
      if (i > 500 || !c[2]) continue;
      const type = attrs.match(/\st="(\w+)"/)?.[1];
      const v = c[2].match(/<v(?:\s[^>]*)?>([^<]*)<\/v>/)?.[1];
      if (type === 's') cells[i] = shared[Number(v)] ?? '';
      else if (type === 'inlineStr') cells[i] = textOf(c[2]);
      else if (type === 'str' || type === 'd') cells[i] = decode(v ?? '');
      else if (type !== 'e' && v !== undefined) cells[i] = Number(v);
    }
    rows.push(cells);
  }
  return rows;
}
