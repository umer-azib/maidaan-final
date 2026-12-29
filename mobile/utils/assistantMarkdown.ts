export interface AssistantInlinePart {
  text: string;
  bold?: boolean;
  italic?: boolean;
  code?: boolean;
}

export type AssistantMarkdownBlock =
  | { type: "heading"; level: number; parts: AssistantInlinePart[] }
  | { type: "paragraph"; parts: AssistantInlinePart[] }
  | { type: "list-item"; marker: string; parts: AssistantInlinePart[] }
  | { type: "rule" };

const INLINE_MARKDOWN = /(\*\*[^*]+\*\*|__[^_]+__|`[^`]+`|\*[^*]+\*|_[^_]+_)/g;

export function parseAssistantInline(text: string): AssistantInlinePart[] {
  const parts: AssistantInlinePart[] = [];
  let cursor = 0;

  for (const match of text.matchAll(INLINE_MARKDOWN)) {
    const token = match[0];
    const index = match.index ?? 0;
    if (index > cursor) parts.push({ text: text.slice(cursor, index) });

    if (token.startsWith("**") || token.startsWith("__")) {
      parts.push({ text: token.slice(2, -2), bold: true });
    } else if (token.startsWith("`")) {
      parts.push({ text: token.slice(1, -1), code: true });
    } else {
      parts.push({ text: token.slice(1, -1), italic: true });
    }
    cursor = index + token.length;
  }

  if (cursor < text.length) parts.push({ text: text.slice(cursor) });
  return parts.length > 0 ? parts : [{ text: "" }];
}

export function parseAssistantMarkdown(text: string): AssistantMarkdownBlock[] {
  const blocks: AssistantMarkdownBlock[] = [];
  const paragraph: string[] = [];
  const flushParagraph = () => {
    if (paragraph.length === 0) return;
    blocks.push({
      type: "paragraph",
      parts: parseAssistantInline(paragraph.join(" ")),
    });
    paragraph.length = 0;
  };

  for (const rawLine of text.replace(/\r\n?/g, "\n").split("\n")) {
    const line = rawLine.trim();
    if (!line) {
      flushParagraph();
      continue;
    }

    if (/^(?:-{3,}|_{3,}|\*{3,})$/.test(line)) {
      flushParagraph();
      blocks.push({ type: "rule" });
      continue;
    }

    const heading = line.match(/^(#{1,6})\s+(.+?)\s*#*$/);
    if (heading) {
      flushParagraph();
      blocks.push({
        type: "heading",
        level: Math.min(heading[1].length, 4),
        parts: parseAssistantInline(heading[2]),
      });
      continue;
    }

    const unordered = line.match(/^[-*+]\s+(.+)$/);
    if (unordered) {
      flushParagraph();
      blocks.push({
        type: "list-item",
        marker: "•",
        parts: parseAssistantInline(unordered[1]),
      });
      continue;
    }

    const ordered = line.match(/^(\d+)[.)]\s+(.+)$/);
    if (ordered) {
      flushParagraph();
      blocks.push({
        type: "list-item",
        marker: `${ordered[1]}.`,
        parts: parseAssistantInline(ordered[2]),
      });
      continue;
    }

    paragraph.push(line);
  }

  flushParagraph();
  return blocks;
}
