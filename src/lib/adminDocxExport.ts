import JSZip from 'jszip';

export type ColumnAlign = 'left' | 'center' | 'right';
export type PageOrientation = 'portrait' | 'landscape';

export interface AdminTableColumn {
  id: string;
  label: string;
  align: ColumnAlign;
  widthPercent?: number;
}

export interface AdminTableRow {
  id: string;
  cells: string[];
  isSummary?: boolean;
}

export interface AdminReportDocument {
  superiorAgency: string; // Cơ quan chủ quản (vd: ỦY BAN NHÂN DÂN XÃ CHÂU HƯNG)
  issuingAgency: string; // Cơ quan ban hành (vd: PHÒNG KINH TẾ VÀ NÔNG NGHIỆP)
  documentNumber: string; // Số: .../BC-PKT
  locationDate: string; // Châu Hưng, ngày ... tháng ... năm 2026
  documentType: string; // BÁO CÁO
  subject: string; // Trích yếu nội dung báo cáo
  recipientLine: string; // Kính gửi: ...
  openingText: string; // Phần lời dẫn / nhận định chung
  tableTitle: string; // Tiêu đề bảng số liệu (tùy chọn)
  columns: AdminTableColumn[];
  rows: AdminTableRow[];
  closingText: string; // Kiến nghị / đề xuất / kết luận
  distributionList: string[]; // Nơi nhận
  signerAuthority: string; // Quyền hạn người ký (vd: KT. TRƯỞNG PHÒNG)
  signerTitle: string; // Chức vụ người ký (vd: TRƯỞNG PHÒNG)
  signerName: string; // Họ và tên người ký
  orientation: PageOrientation;
  fileNameBase: string;
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function buildRun(
  text: string,
  options: {
    sizeHalfPt?: number; // e.g., 26 = 13pt, 28 = 14pt, 24 = 12pt
    bold?: boolean;
    italic?: boolean;
  } = {}
): string {
  const sz = options.sizeHalfPt ?? 26;
  const rPrParts = [
    '<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman" w:eastAsia="Times New Roman"/>',
    options.bold ? '<w:b/><w:bCs/>' : '',
    options.italic ? '<w:i/><w:iCs/>' : '',
    `<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>`,
  ].filter(Boolean);

  return `<w:r><w:rPr>${rPrParts.join('')}</w:rPr><w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r>`;
}

function buildParagraph(
  runsXml: string,
  options: {
    align?: 'left' | 'center' | 'right' | 'both';
    spaceBefore?: number;
    spaceAfter?: number;
    line?: number;
    firstLineIndent?: number;
  } = {}
): string {
  const jc = options.align ? `<w:jc w:val="${options.align}"/>` : '';
  const before = options.spaceBefore ?? 0;
  const after = options.spaceAfter ?? 60;
  const line = options.line ?? 276; // 1.15 spacing
  const ind = options.firstLineIndent
    ? `<w:ind w:firstLine="${options.firstLineIndent}"/>`
    : '';
  return `<w:p><w:pPr>${jc}<w:spacing w:before="${before}" w:after="${after}" w:line="${line}" w:lineRule="auto"/>${ind}</w:pPr>${runsXml}</w:p>`;
}

/**
 * Generates a true coaxial-centered Word DrawingML Line Shape (wps:wsp)
 * with VML (v:line) fallback — strictly NO underline (<w:u>) or border hacks.
 */
function buildCenteredShapeLineParagraph(
  shapeId: number,
  widthPt: number,
  strokePt: number,
  spaceBefore = 40,
  spaceAfter = 60
): string {
  const widthEmu = Math.round(widthPt * 12700);
  const strokeEmu = Math.round(strokePt * 12700);
  const heightEmu = Math.max(12700, strokeEmu);

  const shapeXml = `
    <w:r>
      <mc:AlternateContent>
        <mc:Choice Requires="wps">
          <w:drawing>
            <wp:inline distT="0" distB="0" distL="0" distR="0">
              <wp:extent cx="${widthEmu}" cy="${heightEmu}"/>
              <wp:effectExtent l="0" t="0" r="0" b="0"/>
              <wp:docPr id="${shapeId}" name="AdminLineShape_${shapeId}"/>
              <wp:cNvGraphicFramePr/>
              <a:graphic>
                <a:graphicData uri="http://schemas.microsoft.com/office/word/2010/wordprocessingShape">
                  <wps:wsp>
                    <wps:cNvCnPr/>
                    <wps:spPr>
                      <a:xfrm>
                        <a:off x="0" y="0"/>
                        <a:ext cx="${widthEmu}" cy="0"/>
                      </a:xfrm>
                      <a:prstGeom prst="line">
                        <a:avLst/>
                      </a:prstGeom>
                      <a:ln w="${strokeEmu}">
                        <a:solidFill>
                          <a:srgbClr val="000000"/>
                        </a:solidFill>
                      </a:ln>
                    </wps:spPr>
                    <wps:bodyPr/>
                  </wps:wsp>
                </a:graphicData>
              </a:graphic>
            </wp:inline>
          </w:drawing>
        </mc:Choice>
        <mc:Fallback>
          <w:pict>
            <v:line id="VmlAdminLine_${shapeId}" style="position:relative;width:${widthPt}pt;height:0pt" from="0pt,0pt" to="${widthPt}pt,0pt" strokecolor="#000000" strokeweight="${strokePt}pt"/>
          </w:pict>
        </mc:Fallback>
      </mc:AlternateContent>
    </w:r>`;

  return `<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="${spaceBefore}" w:after="${spaceAfter}" w:line="240" w:lineRule="auto"/></w:pPr>${shapeXml}</w:p>`;
}

function buildMultilineParagraphs(
  text: string,
  options: {
    sizeHalfPt?: number;
    align?: 'left' | 'center' | 'right' | 'both';
    firstLineIndent?: number;
  } = {}
): string {
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length === 0) return '';
  return lines
    .map((line) =>
      buildParagraph(buildRun(line, { sizeHalfPt: options.sizeHalfPt ?? 26 }), {
        align: options.align ?? 'both',
        spaceBefore: 40,
        spaceAfter: 80,
        line: 276,
        firstLineIndent: options.firstLineIndent ?? 567, // 1.0 cm Decree 30 indent
      })
    )
    .join('');
}

function buildDataTable(
  columns: AdminTableColumn[],
  rows: AdminTableRow[],
  usableWidthTwips: number
): string {
  if (columns.length === 0) return '';

  const totalSpecified = columns.reduce((s, c) => s + (c.widthPercent || 0), 0);
  const colWidths = columns.map((c) => {
    const share =
      totalSpecified > 0 && c.widthPercent
        ? c.widthPercent / totalSpecified
        : 1 / columns.length;
    return Math.max(550, Math.round(usableWidthTwips * share));
  });

  const tblGrid = `<w:tblGrid>${colWidths
    .map((w) => `<w:gridCol w:w="${w}"/>`)
    .join('')}</w:tblGrid>`;

  const borderDef = '<w:top w:val="single" w:sz="4" w:space="0" w:color="000000"/><w:left w:val="single" w:sz="4" w:space="0" w:color="000000"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="000000"/><w:right w:val="single" w:sz="4" w:space="0" w:color="000000"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="000000"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="000000"/>';

  const headerRow = `<w:tr><w:trPr><w:tblHeader/><w:cantSplit/></w:trPr>${columns
    .map(
      (col, idx) => `
      <w:tc>
        <w:tcPr>
          <w:tcW w:w="${colWidths[idx]}" w:type="dxa"/>
          <w:shd w:val="clear" w:color="auto" w:fill="F1F5F9"/>
          <w:vAlign w:val="center"/>
          <w:tcMar><w:top w:w="90" w:type="dxa"/><w:bottom w:w="90" w:type="dxa"/><w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tcMar>
        </w:tcPr>
        ${buildParagraph(buildRun(col.label, { sizeHalfPt: 22, bold: true }), {
          align: 'center',
          spaceBefore: 0,
          spaceAfter: 0,
          line: 240,
        })}
      </w:tc>`
    )
    .join('')}</w:tr>`;

  const dataRows = rows
    .map((row) => {
      const cellsXml = columns
        .map((col, idx) => {
          const val = row.cells[idx] ?? '';
          const align =
            col.align === 'right'
              ? 'right'
              : col.align === 'center'
              ? 'center'
              : 'left';
          return `
            <w:tc>
              <w:tcPr>
                <w:tcW w:w="${colWidths[idx]}" w:type="dxa"/>
                ${
                  row.isSummary
                    ? '<w:shd w:val="clear" w:color="auto" w:fill="F8FAFC"/>'
                    : ''
                }
                <w:vAlign w:val="center"/>
                <w:tcMar><w:top w:w="70" w:type="dxa"/><w:bottom w:w="70" w:type="dxa"/><w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tcMar>
              </w:tcPr>
              ${buildParagraph(
                buildRun(val, { sizeHalfPt: 22, bold: Boolean(row.isSummary) }),
                {
                  align,
                  spaceBefore: 0,
                  spaceAfter: 0,
                  line: 240,
                }
              )}
            </w:tc>`;
        })
        .join('');
      return `<w:tr><w:trPr><w:cantSplit/></w:trPr>${cellsXml}</w:tr>`;
    })
    .join('');

  return `
    <w:tbl>
      <w:tblPr>
        <w:tblW w:w="${usableWidthTwips}" w:type="dxa"/>
        <w:jc w:val="center"/>
        <w:tblBorders>${borderDef}</w:tblBorders>
        <w:tblLayout w:type="fixed"/>
      </w:tblPr>
      ${tblGrid}
      ${headerRow}
      ${dataRows}
    </w:tbl>`;
}

export async function exportAdminReportToDocx(
  docData: AdminReportDocument
): Promise<void> {
  const isLandscape = docData.orientation === 'landscape';
  // A4 dimensions in twips (1 mm = 56.6929 twips)
  const pageWidth = isLandscape ? 16838 : 11906;
  const pageHeight = isLandscape ? 11906 : 16838;
  // Decree 30/2020/NĐ-CP standard margins: Top 20mm, Bottom 20mm, Left 30mm, Right 15mm (Portrait)
  const marginTop = 1134; // 20mm
  const marginBottom = 1134; // 20mm
  const marginLeft = isLandscape ? 1134 : 1701; // 20mm landscape, 30mm portrait
  const marginRight = isLandscape ? 1134 : 850; // 20mm landscape, 15mm portrait
  const usableWidth = pageWidth - marginLeft - marginRight;

  const leftHeaderW = Math.round(usableWidth * 0.43);
  const rightHeaderW = usableWidth - leftHeaderW;

  const noBorders =
    '<w:tblBorders><w:top w:val="none" w:sz="0" w:space="0" w:color="auto"/><w:left w:val="none" w:sz="0" w:space="0" w:color="auto"/><w:bottom w:val="none" w:sz="0" w:space="0" w:color="auto"/><w:right w:val="none" w:sz="0" w:space="0" w:color="auto"/><w:insideH w:val="none" w:sz="0" w:space="0" w:color="auto"/><w:insideV w:val="none" w:sz="0" w:space="0" w:color="auto"/></w:tblBorders>';

  // 1. Official 2-column Coaxial Centered Header Table with True Shape Underlines
  const headerTableXml = `
    <w:tbl>
      <w:tblPr>
        <w:tblW w:w="${usableWidth}" w:type="dxa"/>
        <w:jc w:val="center"/>
        ${noBorders}
        <w:tblLayout w:type="fixed"/>
      </w:tblPr>
      <w:tblGrid>
        <w:gridCol w:w="${leftHeaderW}"/>
        <w:gridCol w:w="${rightHeaderW}"/>
      </w:tblGrid>
      <w:tr>
        <w:trPr><w:cantSplit/></w:trPr>
        <w:tc>
          <w:tcPr>
            <w:tcW w:w="${leftHeaderW}" w:type="dxa"/>
            <w:vAlign w:val="top"/>
          </w:tcPr>
          ${
            docData.superiorAgency.trim()
              ? buildParagraph(
                  buildRun(docData.superiorAgency.trim().toUpperCase(), {
                    sizeHalfPt: 24,
                    bold: false,
                  }),
                  { align: 'center', spaceBefore: 0, spaceAfter: 20, line: 240 }
                )
              : ''
          }
          ${buildParagraph(
            buildRun(docData.issuingAgency.trim().toUpperCase(), {
              sizeHalfPt: 24,
              bold: true,
            }),
            { align: 'center', spaceBefore: 0, spaceAfter: 20, line: 240 }
          )}
          ${buildCenteredShapeLineParagraph(101, 108, 0.75, 20, 80)}
          ${buildParagraph(
            buildRun(docData.documentNumber.trim(), {
              sizeHalfPt: 26,
              bold: false,
            }),
            { align: 'center', spaceBefore: 20, spaceAfter: 0, line: 240 }
          )}
        </w:tc>
        <w:tc>
          <w:tcPr>
            <w:tcW w:w="${rightHeaderW}" w:type="dxa"/>
            <w:vAlign w:val="top"/>
          </w:tcPr>
          ${buildParagraph(
            buildRun('CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM', {
              sizeHalfPt: 24,
              bold: true,
            }),
            { align: 'center', spaceBefore: 0, spaceAfter: 20, line: 240 }
          )}
          ${buildParagraph(
            buildRun('Độc lập - Tự do - Hạnh phúc', {
              sizeHalfPt: 26,
              bold: true,
            }),
            { align: 'center', spaceBefore: 0, spaceAfter: 20, line: 240 }
          )}
          ${buildCenteredShapeLineParagraph(102, 152, 1.0, 20, 80)}
          ${buildParagraph(
            buildRun(docData.locationDate.trim(), {
              sizeHalfPt: 26,
              italic: true,
            }),
            { align: 'center', spaceBefore: 20, spaceAfter: 0, line: 240 }
          )}
        </w:tc>
      </w:tr>
    </w:tbl>`;

  // 2. Document Title & Subject (Coaxial centered + Shape line, NO underline)
  const titleBlockXml = `
    ${buildParagraph(
      buildRun(docData.documentType.trim().toUpperCase(), {
        sizeHalfPt: 28,
        bold: true,
      }),
      { align: 'center', spaceBefore: 240, spaceAfter: 40, line: 240 }
    )}
    ${buildParagraph(
      buildRun(docData.subject.trim(), {
        sizeHalfPt: 26,
        bold: true,
      }),
      { align: 'center', spaceBefore: 0, spaceAfter: 40, line: 260 }
    )}
    ${buildCenteredShapeLineParagraph(103, 130, 0.75, 20, 180)}
  `;

  // 3. Recipient line (Kính gửi)
  const recipientXml = docData.recipientLine.trim()
    ? buildParagraph(
        buildRun(docData.recipientLine.trim(), { sizeHalfPt: 26, bold: false }),
        { align: 'center', spaceBefore: 0, spaceAfter: 140, line: 276 }
      )
    : '';

  // 4. Opening body text
  const openingXml = buildMultilineParagraphs(docData.openingText, {
    sizeHalfPt: 26,
    align: 'both',
    firstLineIndent: 567,
  });

  // 5. Table Title + Data Table
  const tableTitleXml = docData.tableTitle.trim()
    ? buildParagraph(
        buildRun(docData.tableTitle.trim(), { sizeHalfPt: 26, bold: true }),
        { align: 'center', spaceBefore: 160, spaceAfter: 100, line: 240 }
      )
    : '';
  const dataTableXml = buildDataTable(docData.columns, docData.rows, usableWidth);

  // 6. Closing text
  const closingXml = docData.closingText.trim()
    ? buildParagraph('', { spaceBefore: 80, spaceAfter: 0 }) +
      buildMultilineParagraphs(docData.closingText, {
        sizeHalfPt: 26,
        align: 'both',
        firstLineIndent: 567,
      })
    : '';

  // 7. Signature & Recipients 2-column Borderless Table
  const leftSignW = Math.round(usableWidth * 0.48);
  const rightSignW = usableWidth - leftSignW;

  const recipientsListXml = [
    buildParagraph(
      buildRun('Nơi nhận:', { sizeHalfPt: 24, bold: true, italic: true }),
      { align: 'left', spaceBefore: 0, spaceAfter: 40, line: 240 }
    ),
    ...docData.distributionList
      .filter((item) => item.trim().length > 0)
      .map((item) =>
        buildParagraph(
          buildRun(item.trim().startsWith('-') ? item.trim() : `- ${item.trim()}`, {
            sizeHalfPt: 22,
          }),
          { align: 'left', spaceBefore: 0, spaceAfter: 20, line: 240 }
        )
      ),
  ].join('');

  const signatureBlockXml = [
    docData.signerAuthority.trim()
      ? buildParagraph(
          buildRun(docData.signerAuthority.trim().toUpperCase(), {
            sizeHalfPt: 26,
            bold: true,
          }),
          { align: 'center', spaceBefore: 0, spaceAfter: 20, line: 240 }
        )
      : '',
    docData.signerTitle.trim()
      ? buildParagraph(
          buildRun(docData.signerTitle.trim().toUpperCase(), {
            sizeHalfPt: 26,
            bold: true,
          }),
          { align: 'center', spaceBefore: 0, spaceAfter: 40, line: 240 }
        )
      : '',
    buildParagraph(buildRun('', { sizeHalfPt: 26 }), {
      align: 'center',
      spaceBefore: 0,
      spaceAfter: 720, // Signature space
      line: 240,
    }),
    docData.signerName.trim()
      ? buildParagraph(
          buildRun(docData.signerName.trim(), {
            sizeHalfPt: 26,
            bold: true,
          }),
          { align: 'center', spaceBefore: 0, spaceAfter: 0, line: 240 }
        )
      : '',
  ].join('');

  const footerTableXml = `
    ${buildParagraph('', { spaceBefore: 160, spaceAfter: 0 })}
    <w:tbl>
      <w:tblPr>
        <w:tblW w:w="${usableWidth}" w:type="dxa"/>
        <w:jc w:val="center"/>
        ${noBorders}
        <w:tblLayout w:type="fixed"/>
      </w:tblPr>
      <w:tblGrid>
        <w:gridCol w:w="${leftSignW}"/>
        <w:gridCol w:w="${rightSignW}"/>
      </w:tblGrid>
      <w:tr>
        <w:trPr><w:cantSplit/></w:trPr>
        <w:tc>
          <w:tcPr><w:tcW w:w="${leftSignW}" w:type="dxa"/><w:vAlign w:val="top"/></w:tcPr>
          ${recipientsListXml}
        </w:tc>
        <w:tc>
          <w:tcPr><w:tcW w:w="${rightSignW}" w:type="dxa"/><w:vAlign w:val="top"/></w:tcPr>
          ${signatureBlockXml}
        </w:tc>
      </w:tr>
    </w:tbl>`;

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document
  xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
  xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
  xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"
  xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
  xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"
  xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"
  xmlns:v="urn:schemas-microsoft-com:vml"
  xmlns:o="urn:schemas-microsoft-com:office:office"
  mc:Ignorable="wps">
  <w:body>
    ${headerTableXml}
    ${titleBlockXml}
    ${recipientXml}
    ${openingXml}
    ${tableTitleXml}
    ${dataTableXml}
    ${closingXml}
    ${footerTableXml}
    <w:sectPr>
      <w:pgSz w:w="${pageWidth}" w:h="${pageHeight}"${
        isLandscape ? ' w:orient="landscape"' : ''
      }/>
      <w:pgMar w:top="${marginTop}" w:right="${marginRight}" w:bottom="${marginBottom}" w:left="${marginLeft}" w:header="708" w:footer="708" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const documentRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault>
      <w:rPr>
        <w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman" w:eastAsia="Times New Roman"/>
        <w:sz w:val="26"/>
        <w:szCs w:val="26"/>
        <w:lang w:val="vi-VN"/>
      </w:rPr>
    </w:rPrDefault>
    <w:pPrDefault>
      <w:pPr>
        <w:spacing w:after="60" w:line="276" w:lineRule="auto"/>
      </w:pPr>
    </w:pPrDefault>
  </w:docDefaults>
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
  </w:style>
</w:styles>`;

  const zip = new JSZip();
  zip.file('[Content_Types].xml', contentTypesXml);
  zip.file('_rels/.rels', rootRelsXml);
  zip.file('word/_rels/document.xml.rels', documentRelsXml);
  zip.file('word/styles.xml', stylesXml);
  zip.file('word/document.xml', documentXml);

  const blob = await zip.generateAsync({
    type: 'blob',
    mimeType:
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${docData.fileNameBase}.docx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
