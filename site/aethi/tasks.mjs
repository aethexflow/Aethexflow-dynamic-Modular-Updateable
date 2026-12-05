/** Convert one command into a supported operation. Append only the matching data input to its payload. */
export function planCommand(command) {
  const text = command.trim();
  const normalized = text.toLowerCase();
  if (!text) throw new Error('Describe one task to continue.');

  // Media words in a sort or deduplication column are data, not editor requests.
  const mediaIntent = normalized.split(/\b(?:sort|duplicates?|dedup(?:e|licate|lication)?)(?:\s+\w+){0,2}\s+by\s+/, 1)[0];
  if (/\b(video|clip|short|reel|footage)\b/.test(mediaIntent)) {
    const duration = normalized.match(/(\d+(?:\.\d+)?)\s*(?:-\s*)?(?:s\b|sec(?:ond)?s?\b)/)?.[1];
    const format = /\b(square|1:1)\b/.test(normalized) ? 'square' : /\b(wide|landscape|16:9)\b/.test(normalized) ? 'landscape' : 'portrait';
    const title = text.match(/\b(?:title|hook)\s*:\s*["“]([^"”]+)["”]/i)?.[1]?.trim().slice(0, 65);
    return { kind: 'prepare-video', format, duration: duration && +duration > 0 ? +duration : undefined, title };
  }
  if (/\b(photo|image|png|jpe?g|webp)\b/.test(mediaIntent) && /\b(remove|cut\s*out|cutout)\b/.test(mediaIntent) && /\bbackground\b/.test(mediaIntent)) {
    return { kind: 'open-cutout' };
  }
  const dedupe = /\b(dedup(?:e|licate|lication)?|duplicates?|duplicate records)\b/.test(normalized);
  const sort = text.match(/\bsort(?:\s+\w+){0,2}\s+by\s+(?:"([^"]+)"|'([^']+)'|([\w][\w .-]*?))(?=\s+(?:and|then|ascending|descending|a-z|z-a)\b|[.!;,]|$)/i);
  const sortColumn = sort && (sort[1] || sort[2] || sort[3]).trim();
  const keyed = text.match(/\b(?:duplicates?|dedup(?:e|licate|lication)?)\s+(?:(?:contacts|rows|records)\s+)?by\b\s*/i);
  let dedupeColumn;
  if (keyed) {
    const tail = text.slice(keyed.index + keyed[0].length);
    const column = tail.match(/^(?:"([^"]+)"|'([^']+)'|([\w][\w .-]*?))(?=\s+(?:and|then)\b|[;,!]|\.?$)/i);
    if (!column) throw new Error('Name the deduplication column after “by”. Put complex column names in double quotes.');
    dedupeColumn = (column[1] || column[2] || column[3]).trim();
    if (!dedupeColumn) throw new Error('The deduplication column name is empty.');
  } else {
    const implicit = text.match(/\b(?:duplicates?|dedup(?:e|licate)?)\s+(?:contacts\s+)?(?:"([^"]+)"|'([^']+)'|(email)\b)/i);
    dedupeColumn = implicit && (implicit[1] || implicit[2] || implicit[3]);
    if (!dedupeColumn && dedupe && /\b(?:contacts|emails)\b/.test(normalized)) dedupeColumn = 'Email';
  }
  const convert = /\b(?:convert|export|output)\b.+\b(?:to|as)\s+(json|csv)\b/.exec(normalized)?.[1];
  const cleanContacts = /\bclean(?:\s+up)?\s+(?:my\s+)?contacts\b/.test(normalized);
  if (cleanContacts && dedupeColumn && dedupeColumn.toLowerCase() !== 'email') {
    throw new Error('Clean contacts by Email first, then run deduplication by the other column separately.');
  }
  if (dedupe || sortColumn || convert || cleanContacts) {
    return { kind: 'arrange-data', sortColumn, descending: /\b(?:descending|z-a)\b/.test(normalized),
      dedupe: dedupe || cleanContacts, dedupeColumn: dedupeColumn || (cleanContacts ? 'Email' : undefined), cleanContacts, convert };
  }
  throw new Error('Try a supported command such as “Sort CSV by Name”, “Clean contacts and sort by Name”, “Prepare a 9-second vertical video”, or “Remove the background from a photo”.');
}

function parseCsv(input) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  let closed = false;
  const text = input.replace(/^\uFEFF/, '');
  const finish = () => {
    row.push(field);
    // In a one-column CSV, spaces alone are a field value.
    const singleColumnValue = rows[0]?.length === 1 && field.length > 0;
    if (row.length > 1 || field.trim() || closed || singleColumnValue) rows.push(row);
    row = [];
    field = '';
    closed = false;
  };
  for (let index = 0; index < text.length; index++) {
    const character = text[index];
    if (quoted) {
      if (character === '"' && text[index + 1] === '"') { field += '"'; index++; }
      else if (character === '"') { quoted = false; closed = true; }
      else field += character;
    } else if (character === ',') {
      row.push(field); field = ''; closed = false;
    } else if (character === '\n' || character === '\r') {
      finish();
      if (character === '\r' && text[index + 1] === '\n') index++;
    } else if (closed) {
      if (character !== ' ' && character !== '\t') throw new Error('Unexpected data after a quoted CSV field.');
    } else if (character === '"') {
      if (field.trim()) throw new Error('A quote in an unquoted CSV field needs escaping.');
      field = ''; quoted = true;
    } else field += character;
  }
  if (quoted) throw new Error('The CSV has an unclosed quote.');
  finish();
  const [headers, ...records] = rows;
  if (!headers?.length || headers.some(header => !header.trim()) || new Set(headers).size !== headers.length) {
    throw new Error('The CSV needs a header row with unique, non-empty column names.');
  }
  const invalid = records.findIndex(record => record.length !== headers.length);
  if (invalid >= 0) throw new Error(`CSV record ${invalid + 1} has a different field count than the header.`);
  return { headers, records: records.map(row => Object.fromEntries(headers.map((header, index) => [header, row[index]]))) };
}

function parseData(input) {
  const text = input.trim();
  if (!text) throw new Error('Paste or choose the CSV or JSON this command should use.');
  if (!text.startsWith('[') && !text.startsWith('{')) return { ...parseCsv(input), format: 'csv' };
  let parsed;
  try {
    parsed = JSON.parse(text, (_key, value) => {
      if (typeof value === 'number' && (!Number.isFinite(value) ||
          (Number.isInteger(value) && !Number.isSafeInteger(value)))) {
        throw new RangeError('A JSON number exceeds the safe numeric range. In the original JSON, put that value in double quotes to preserve its digits, then run the task again.');
      }
      return value;
    });
  } catch (error) {
    if (error instanceof SyntaxError) throw new Error('The JSON could not be parsed. Check the syntax and try again.');
    throw error;
  }
  const records = Array.isArray(parsed) ? parsed : [parsed];
  if (records.some(record => !record || typeof record !== 'object' || Array.isArray(record))) {
    throw new Error('JSON input should contain an object or an array of objects.');
  }
  const headers = [...new Set(records.flatMap(Object.keys))];
  return { format: 'json', headers, records };
}

function textValue(value) {
  return value == null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value);
}

function columnValue(record, column) {
  return Object.hasOwn(record, column) ? record[column] : '';
}

function csvCell(value) {
  const text = textValue(value);
  const spreadsheetFormula = typeof value === 'string' && /^\s*[=+\-@]/.test(text) && !/^[+-]?\d+(?:\.\d+)?$/.test(text);
  const safe = spreadsheetFormula ? "'" + text : text;
  return '"' + safe.replace(/"/g, '""') + '"';
}

function describeColumn(headers, requested) {
  if (!requested) return undefined;
  if (headers.includes(requested)) return requested;
  const normalized = requested.trim().toLowerCase();
  const matches = headers.filter(header => header.trim().toLowerCase() === normalized);
  if (matches.length > 1) {
    throw new Error(`Column “${requested}” matches multiple headers: ${matches.map(header => JSON.stringify(header)).join(', ')}. Use the exact header name.`);
  }
  if (!matches.length) throw new Error(`Column “${requested}” was not found. Available columns: ${headers.join(', ') || 'none'}.`);
  return matches[0];
}

export function runDataTask(plan, input) {
  if (plan.kind !== 'arrange-data') throw new Error('This command does not run a data task.');
  const { headers, format, records } = parseData(input);
  const sortKey = describeColumn(headers, plan.sortColumn);
  const uniqueKey = describeColumn(headers, plan.dedupeColumn);
  const seen = new Set();
  let duplicates = 0;
  let invalid = 0;
  const outputRecords = records.flatMap(record => {
    const sourceValue = uniqueKey && textValue(columnValue(record, uniqueKey));
    const email = plan.cleanContacts ? sourceValue?.trim().toLowerCase() : undefined;
    if (plan.cleanContacts && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email ?? '')) { invalid++; return []; }
    if (!plan.dedupe) return [record];
    const key = uniqueKey ? sourceValue.trim().toLowerCase() : JSON.stringify(
      Object.keys(record).sort().map(column => [column, record[column]])
    );
    if (uniqueKey && !key) return [record];
    if (seen.has(key)) { duplicates++; return []; }
    seen.add(key);
    return [plan.cleanContacts ? { ...record, [uniqueKey]: email } : record];
  });
  if (sortKey) {
    const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
    outputRecords.sort((first, second) => {
      const a = textValue(columnValue(first, sortKey));
      const b = textValue(columnValue(second, sortKey));
      if (!a || !b) return a ? -1 : b ? 1 : 0;
      return collator.compare(a, b) * (plan.descending ? -1 : 1);
    });
  }
  const extension = plan.convert || format;
  const output = extension === 'csv'
    ? [headers.map(csvCell).join(','), ...outputRecords.map(row => headers.map(header => csvCell(columnValue(row, header))).join(','))].join('\r\n')
    : JSON.stringify(outputRecords, null, 2);
  return { extension, output, rows: outputRecords.length, duplicates, invalid };
}
