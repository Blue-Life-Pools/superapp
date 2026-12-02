import { strToU8, zipSync } from 'fflate';

type InvoiceCell = string | number | Date | null;
const sheetNamespace = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const officeRelationships = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const packageRelationships = 'http://schemas.openxmlformats.org/package/2006/relationships';
const xmlHeader = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const excelEpoch = Date.UTC(1899, 11, 30);
const escapeXml = (text: string) => text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

function cell(reference: string, value: InvoiceCell, header: boolean) {
  if (value == null) return '';
  if (value instanceof Date) {
    return Number.isFinite(value.getTime()) ? `<c r="${reference}" s="1"><v>${(value.getTime() - excelEpoch) / 86400000}</v></c>` : '';
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? `<c r="${reference}" s="2"><v>${value}</v></c>` : '';
  }
  return `<c r="${reference}" t="inlineStr"${header ? ' s="3"' : ''}><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
}

const styles = `<styleSheet xmlns="${sheetNamespace}">
  <numFmts count="1"><numFmt numFmtId="164" formatCode="&quot;$&quot;#,##0.00"/></numFmts>
  <fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>
  <fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>
  <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="4">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="14" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
    <xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
    <xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
  </cellXfs>
  <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

export function downloadInvoiceWorkbook(sheetName: string, fileName: string, headers: string[], rows: InvoiceCell[][]) {
  const column = (index: number) => String.fromCharCode(65 + index);
  const sheetRange = `A1:${column(headers.length - 1)}${rows.length + 1}`;
  const rowXml = [headers, ...rows].map((values, index) => {
    const row = index + 1;
    return `<row r="${row}">${values.map((value, i) => cell(`${column(i)}${row}`, value, row === 1)).join('')}</row>`;
  }).join('');
  const widths = headers.map((label, i) => `<col min="${i + 1}" max="${i + 1}" width="${label === 'Opportunity name' ? 58 : label === 'Client' ? 28 : Math.max(17, label.length + 3)}" customWidth="1"/>`).join('');
  const files = {
    '[Content_Types].xml': `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
      <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
      <Default Extension="xml" ContentType="application/xml"/>
      <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
      <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
      <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
    </Types>`,
    '_rels/.rels': `<Relationships xmlns="${packageRelationships}"><Relationship Id="rId1" Type="${officeRelationships}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `<workbook xmlns="${sheetNamespace}" xmlns:r="${officeRelationships}"><bookViews><workbookView/></bookViews><sheets><sheet name="${escapeXml(sheetName)}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships xmlns="${packageRelationships}">
      <Relationship Id="rId1" Type="${officeRelationships}/worksheet" Target="worksheets/sheet1.xml"/>
      <Relationship Id="rId2" Type="${officeRelationships}/styles" Target="styles.xml"/>
    </Relationships>`,
    'xl/styles.xml': styles,
    'xl/worksheets/sheet1.xml': `<worksheet xmlns="${sheetNamespace}">
      <dimension ref="${sheetRange}"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
      <cols>${widths}</cols><sheetData>${rowXml}</sheetData><autoFilter ref="${sheetRange}"/>
    </worksheet>`,
  };
  const content = zipSync(Object.fromEntries(Object.entries(files).map(([name, xml]) => [name, strToU8(xmlHeader + xml)])));
  const url = URL.createObjectURL(new Blob([new Uint8Array(content)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${fileName}.xlsx`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
