import {
  AlignmentType,
  Document,
  Footer,
  HeadingLevel,
  PageBreak,
  PageNumber,
  Packer,
  Paragraph,
  TableOfContents,
  TextRun,
} from "docx";
import { blocksOf, type PMNode } from "../prose";

export type ExportChapter = {
  title: string;
  depth: number;
  content: PMNode;
};

export type ExportBook = {
  title: string;
  subtitle?: string | null;
  audience?: string | null;
  chapters: ExportChapter[];
};

const HEADINGS = [
  HeadingLevel.HEADING_1,
  HeadingLevel.HEADING_2,
  HeadingLevel.HEADING_3,
] as const;

function bodyParagraphs(content: PMNode, depth: number): Paragraph[] {
  return blocksOf(content).map((b) => {
    switch (b.kind) {
      case "heading":
        return new Paragraph({
          text: b.text,
          heading: HEADINGS[Math.min(b.level, 3) - 1] ?? HeadingLevel.HEADING_3,
        });
      case "bullet":
        return new Paragraph({
          text: b.text,
          bullet: { level: Math.min(b.depth, 2) },
        });
      case "ordered":
        return new Paragraph({ text: `${b.index}. ${b.text}`, indent: { left: 360 * (b.depth + 1) } });
      case "quote":
        return new Paragraph({
          children: [new TextRun({ text: b.text, italics: true })],
          indent: { left: 480 },
          spacing: { before: 120, after: 120 },
        });
      case "code":
        return new Paragraph({
          children: [new TextRun({ text: b.text, font: "Consolas", size: 20 })],
          spacing: { before: 120, after: 120 },
        });
      case "rule":
        return new Paragraph({
          text: "＊　＊　＊",
          alignment: AlignmentType.CENTER,
          spacing: { before: 240, after: 240 },
        });
      default:
        return new Paragraph({ text: b.text, indent: { firstLine: 480 } });
    }
  });
}

export async function buildDocx(book: ExportBook): Promise<Buffer> {
  const children: Array<Paragraph | TableOfContents> = [
    new Paragraph({
      text: book.title,
      heading: HeadingLevel.TITLE,
      alignment: AlignmentType.CENTER,
      spacing: { before: 2400, after: 400 },
    }),
  ];

  if (book.subtitle) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [new TextRun({ text: book.subtitle, size: 28, color: "666666" })],
      }),
    );
  }
  if (book.audience) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 600 },
        children: [new TextRun({ text: `写给：${book.audience}`, size: 22, color: "888888" })],
      }),
    );
  }
  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [
        new TextRun({
          text: new Date().toLocaleDateString("zh-CN", { year: "numeric", month: "long" }),
          size: 22,
          color: "888888",
        }),
      ],
    }),
    new Paragraph({ children: [new PageBreak()] }),
    new Paragraph({ text: "目录", heading: HeadingLevel.HEADING_1 }),
    // 目录必须是 section 的直接子元素；页码由 Word 打开后 F9 刷新
    new TableOfContents("目录", { hyperlink: true, headingStyleRange: "1-3" }),
    new Paragraph({ children: [new PageBreak()] }),
  );

  for (const ch of book.chapters) {
    children.push(
      new Paragraph({
        text: ch.title,
        heading: HEADINGS[Math.min(ch.depth, 2)],
        pageBreakBefore: ch.depth <= 1,
      }),
    );
    children.push(...bodyParagraphs(ch.content, ch.depth));
  }

  const doc = new Document({
    creator: "写书程序",
    title: book.title,
    styles: {
      default: {
        document: {
          run: { font: { ascii: "Times New Roman", eastAsia: "宋体" }, size: 24 },
          paragraph: { spacing: { line: 360, after: 160 } },
        },
        heading1: {
          run: { font: { ascii: "Arial", eastAsia: "黑体" }, size: 36, bold: true },
          paragraph: { spacing: { before: 360, after: 200 } },
        },
        heading2: {
          run: { font: { ascii: "Arial", eastAsia: "黑体" }, size: 30, bold: true },
          paragraph: { spacing: { before: 280, after: 160 } },
        },
        heading3: {
          run: { font: { ascii: "Arial", eastAsia: "黑体" }, size: 26, bold: true },
        },
        title: {
          run: { font: { ascii: "Arial", eastAsia: "黑体" }, size: 52, bold: true },
        },
      },
    },
    sections: [
      {
        properties: {
          page: { margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 } },
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({ children: [PageNumber.CURRENT], size: 20, color: "888888" }),
                ],
              }),
            ],
          }),
        },
        children,
      },
    ],
  });

  return Packer.toBuffer(doc);
}
