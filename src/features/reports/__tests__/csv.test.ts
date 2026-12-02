import { BOM, csvField, csvNum, toCsv } from '../csv';

describe('CSV writer (RFC 4180)', () => {
  it('quotes only when needed; doubles inner quotes', () => {
    expect(csvField('plain')).toBe('plain');
    expect(csvField('a,b')).toBe('"a,b"');
    expect(csvField('say "hi"')).toBe('"say ""hi"""');
    expect(csvField('two\nlines')).toBe('"two\nlines"');
    expect(csvField('cr\rx')).toBe('"cr\rx"');
    expect(csvField('')).toBe('');
    expect(csvField(null)).toBe('');
    expect(csvField(undefined)).toBe('');
    expect(csvField(3)).toBe('3');
  });

  it('text that a spreadsheet would run as a formula gets an apostrophe; numbers do not', () => {
    expect(csvField('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(csvField('+1')).toBe("'+1");
    expect(csvField('-x')).toBe("'-x");
    expect(csvField('@cmd')).toBe("'@cmd");
    expect(csvField('=a,b')).toBe(`"'=a,b"`);
    expect(csvField(csvNum('-2.57'))).toBe('-2.57');
    expect(csvField(-3)).toBe('-3');
  });

  it('BOM first, CRLF between and after records', () => {
    expect(toCsv([['a', 'b'], [csvNum('1.00'), 'x,y']])).toBe(`${BOM}a,b\r\n1.00,"x,y"\r\n`);
  });
});
