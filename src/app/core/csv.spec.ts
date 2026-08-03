import { describe, expect, it } from 'vitest';
import { csvFilename, toCsv, type CsvColumn } from './csv';

interface Row {
  name: string;
  admin: boolean;
  score: number | null;
  note?: string;
}

const COLUMNS: CsvColumn<Row>[] = [
  { header: 'name', value: (r) => r.name },
  { header: 'admin', value: (r) => r.admin },
  { header: 'score', value: (r) => r.score },
  { header: 'note', value: (r) => r.note },
];

describe('toCsv', () => {
  it('writes a header row even with no data', () => {
    expect(toCsv<Row>([], COLUMNS)).toBe('name,admin,score,note');
  });

  it('renders booleans and numbers without quoting', () => {
    const csv = toCsv([{ name: '@a:b', admin: true, score: -40 }], COLUMNS);
    expect(csv.split('\r\n')[1]).toBe('@a:b,true,-40,');
  });

  it('renders null and undefined as empty cells, not the strings', () => {
    const csv = toCsv([{ name: '@a:b', admin: false, score: null }], COLUMNS);
    const cells = csv.split('\r\n')[1].split(',');
    expect(cells[2]).toBe('');
    expect(cells[3]).toBe('');
    expect(csv).not.toContain('null');
    expect(csv).not.toContain('undefined');
  });

  it('quotes and escapes a value containing a comma, quote or newline', () => {
    const csv = toCsv(
      [{ name: '@a:b', admin: false, score: 0, note: 'spam, then said "hi"\nand left' }],
      COLUMNS,
    );
    expect(csv).toContain('"spam, then said ""hi""\nand left"');
  });

  it('separates records with CRLF', () => {
    const csv = toCsv(
      [
        { name: '@a:b', admin: false, score: 1 },
        { name: '@c:d', admin: true, score: 2 },
      ],
      COLUMNS,
    );
    expect(csv.split('\r\n')).toHaveLength(3);
  });

  it('cannot be used to inject an extra column via an unescaped comma', () => {
    const csv = toCsv([{ name: 'a,b,c', admin: false, score: 0 }], COLUMNS);
    // One logical row, still four fields — the comma stays inside its cell.
    expect(csv.split('\r\n')[1]).toBe('"a,b,c",false,0,');
  });
});

describe('csvFilename', () => {
  it('includes the prefix and the date', () => {
    expect(csvFilename('users', new Date(Date.UTC(2026, 7, 3)))).toBe('axe-users-2026-08-03.csv');
  });
});
