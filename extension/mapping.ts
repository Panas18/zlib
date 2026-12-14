type MappedPayload = Record<string, Record<string, unknown>[]>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function getColumns(header: unknown): string[] {
  if (Array.isArray(header)) return header.map(String);
  if (isRecord(header)) return Object.keys(header);
  return [];
}

function mapRow(row: unknown, columns: string[]): Record<string, unknown> {
  const mapped: Record<string, unknown> = {};
  for (let index = 0; index < columns.length; index += 1) {
    const key = columns[index];
    if (Array.isArray(row) && index < row.length) {
      mapped[key] = row[index];
    } else if (isRecord(row) && key in row) {
      mapped[key] = row[key];
    }
  }
  return mapped;
}

function mapRows(data: unknown, columns: string[]): Record<string, unknown>[] {
  if (Array.isArray(data)) {
    if (data.every(isRecord) || data.some(Array.isArray)) {
      return data.map((row) => mapRow(row, columns));
    }
    if (columns.length === 1) return data.map((value) => ({ [columns[0]]: value }));
    return [mapRow(data, columns)];
  }

  if (!isRecord(data)) {
    return columns.length > 0 ? [{ [columns[0]]: data }] : [];
  }

  if (columns.length > 0 && columns.every((key) => Array.isArray(data[key]))) {
    const values = columns.map((key) => data[key]);
    const rowCount = Math.max(...values.map((column) => Array.isArray(column) ? column.length : 0));
    return Array.from({ length: rowCount }, (_, rowIndex) => {
      const row: Record<string, unknown> = {};
      columns.forEach((key, columnIndex) => {
        const column = values[columnIndex];
        if (Array.isArray(column) && rowIndex < column.length) row[key] = column[rowIndex];
      });
      return row;
    });
  }

  const hasColumnKeys = columns.some((key) => key in data);
  const values = Object.values(data);
  if (
    !hasColumnKeys &&
    values.length > 0 &&
    values.every((value) => isRecord(value) || Array.isArray(value))
  ) {
    return values.map((row) => mapRow(row, columns));
  }

  return [mapRow(data, columns)];
}

export function mapPayload(value: unknown): MappedPayload | null {
  if (!isRecord(value)) return null;
  let source = value;
  if ((!isRecord(source.headers ?? source.header) || !isRecord(source.data)) &&
      isRecord(value.payload)) {
    source = value.payload;
  }
  const headers = source.headers ?? source.header;
  const data = source.data;
  if (!isRecord(headers) || !isRecord(data)) return null;

  const mapped: MappedPayload = {};
  for (const [section, header] of Object.entries(headers)) {
    const columns = getColumns(header);
    if (columns.length > 0 && section in data) {
      mapped[section] = mapRows(data[section], columns);
    }
  }
  return Object.keys(mapped).length > 0 ? mapped : null;
}
