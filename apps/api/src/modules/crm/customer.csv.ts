import { BadRequestException } from '@nestjs/common';

export type CustomerCsvRow = {
  fullName: string;
  mobile: string;
  email?: string;
  consent: boolean;
};

export type CustomerCsvError = { row: number; message: string };

const headers = ['fullName', 'mobile', 'email', 'consent'] as const;
const formulaPattern = /^[=+\-@]/;

function parseLine(line: string): string[] {
  const values: string[] = [];
  let value = '';
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (char === '"') {
      if (quoted && line[i + 1] === '"') {
        value += '"';
        i += 1;
      } else quoted = !quoted;
    } else if (char === ',' && !quoted) {
      values.push(value);
      value = '';
    } else value += char;
  }
  if (quoted) throw new Error('Unclosed quoted CSV field.');
  values.push(value);
  return values;
}

function csvCell(value: unknown): string {
  const text = String(value ?? '');
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function rejectFormula(value: string): void {
  if (formulaPattern.test(value.trim())) throw new Error('Formula-like values are not allowed.');
}

export function parseCustomerCsv(csv: string): {
  rows: CustomerCsvRow[];
  errors: CustomerCsvError[];
} {
  const lines = csv
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((line) => line.trim() !== '');
  if (!lines.length) throw new BadRequestException('CSV must include a header row.');
  let header: string[];
  try {
    header = parseLine(lines[0] ?? '').map((value) => value.trim());
  } catch (error) {
    throw new BadRequestException((error as Error).message);
  }
  if (header.join(',') !== headers.join(','))
    throw new BadRequestException(`CSV headers must be ${headers.join(',')}.`);
  if (lines.length - 1 > 5000)
    return { rows: [], errors: [{ row: 5001, message: 'CSV exceeds the maximum of 5,000 rows.' }] };

  const rows: CustomerCsvRow[] = [];
  const errors: CustomerCsvError[] = [];
  for (let index = 1; index < lines.length; index += 1) {
    const rowNumber = index + 1;
    try {
      const values = parseLine(lines[index] ?? '');
      if (values.length !== headers.length) throw new Error('Expected four CSV columns.');
      values.forEach(rejectFormula);
      const fullName = values[0]?.trim() ?? '';
      const mobile = values[1]?.trim() ?? '';
      const email = values[2]?.trim() ?? '';
      const consent = values[3]?.trim() ?? '';
      if (!fullName || mobile.length < 7 || mobile.length > 24)
        throw new Error('Full name and a valid mobile number are required.');
      if (email && !/^\S+@\S+\.\S+$/.test(email)) throw new Error('Email is invalid.');
      if (!['true', 'false'].includes(consent.toLowerCase()))
        throw new Error('Consent must be true or false.');
      rows.push({
        fullName,
        mobile,
        ...(email ? { email: email.toLowerCase() } : {}),
        consent: consent.toLowerCase() === 'true',
      });
    } catch (error) {
      errors.push({ row: rowNumber, message: (error as Error).message });
    }
  }
  return { rows, errors };
}

export function customerCsvExport(rows: CustomerCsvRow[]): string {
  return (
    [
      headers.join(','),
      ...rows.map((row) =>
        [row.fullName, row.mobile, row.email ?? '', row.consent].map(csvCell).join(','),
      ),
    ].join('\n') + '\n'
  );
}
