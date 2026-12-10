import { formatQ, localDate, MONTHS } from '../js/format.js';

describe('format', () => {
  it('formatQ usa quetzales, miles con coma y 2 decimales', () => {
    expect(formatQ(1234.5)).toBe('Q1,234.50');
    expect(formatQ(0)).toBe('Q0.00');
    expect(formatQ(1000000)).toBe('Q1,000,000.00');
  });

  it('formatQ pone el signo antes de la Q', () => {
    expect(formatQ(-5)).toBe('-Q5.00');
  });

  it('localDate usa la fecha local, no UTC', () => {
    expect(localDate(new Date(2026, 11, 31, 23, 59))).toBe('2026-12-31');
    expect(localDate(new Date(2026, 0, 1, 0, 1))).toBe('2026-01-01');
  });

  it('MONTHS tiene 12 meses en español', () => {
    expect(MONTHS).toHaveLength(12);
    expect(MONTHS[0]).toBe('Enero');
    expect(MONTHS[11]).toBe('Diciembre');
  });
});
