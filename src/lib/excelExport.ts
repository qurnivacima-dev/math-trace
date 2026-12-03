export interface ExcelSheet {
  name: string;
  rows: Record<string, unknown>[];
}

export async function downloadExcelWorkbook(
  sheets: ExcelSheet[],
  filename: string,
): Promise<void> {
  const ExcelJS = (await import('exceljs')).default;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'MATH:TRACE';
  workbook.created = new Date();

  for (const sheetDef of sheets) {
    const worksheet = workbook.addWorksheet(sheetDef.name.slice(0, 31));
    const headers = Array.from(
      new Set(sheetDef.rows.flatMap((row) => Object.keys(row))),
    );

    if (headers.length === 0) {
      worksheet.addRow(['Info']);
      worksheet.addRow(['Belum ada data']);
    } else {
      worksheet.addRow(headers);
      for (const row of sheetDef.rows) {
        worksheet.addRow(headers.map((header) => row[header] ?? ''));
      }
    }

    worksheet.views = [{ state: 'frozen', ySplit: 1 }];
    worksheet.getRow(1).font = { bold: true };
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
