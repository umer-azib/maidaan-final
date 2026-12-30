import React from "react";
import { Text, View } from "../theme/Primitives";
import { parseAssistantMarkdown } from "../../utils/assistantMarkdown";
import type { AssistantInlinePart } from "../../utils/assistantMarkdown";

interface AssistantMarkdownTextProps {
  text: string;
  color?: string;
  /** Larger text for a full-width chat. */
  fontSize?: number;
}

function InlineParts({
  parts,
  color,
  fontSize,
}: {
  parts: AssistantInlinePart[];
  color: string;
  fontSize?: number;
}) {
  return (
    <Text style={{ color, ...(fontSize ? { fontSize } : {}) }} className="text-sm leading-6">
      {parts.map((part, index) => (
        <Text
          key={`${index}-${part.text}`}
          style={{
            color,
            fontWeight: part.bold ? "700" : "400",
            fontStyle: part.italic ? "italic" : "normal",
            fontFamily: part.code ? "monospace" : undefined,
          }}
        >
          {part.text}
        </Text>
      ))}
    </Text>
  );
}

export function AssistantMarkdownText({
  text,
  color = "#FFFFFF",
  fontSize,
}: AssistantMarkdownTextProps) {
  const blocks = parseAssistantMarkdown(text);

  return (
    <View className="gap-2">
      {blocks.map((block, index) => {
        if (block.type === "rule") {
          return (
            <View
              key={`rule-${index}`}
              className="my-1 border-t border-white/[0.14]"
            />
          );
        }

        if (block.type === "heading") {
          const headingSize = (block.level <= 2 ? 17 : block.level === 3 ? 15 : 14) + (fontSize ? fontSize - 14 : 0);
          return (
            <Text
              key={`heading-${index}`}
              accessibilityRole="header"
              style={{ color, fontSize: headingSize, fontWeight: "700" }}
              className="leading-6"
            >
              {block.parts.map((part, partIndex) => (
                <Text
                  key={`${partIndex}-${part.text}`}
                  style={{
                    color,
                    fontWeight: "700",
                    fontStyle: part.italic ? "italic" : "normal",
                  }}
                >
                  {part.text}
                </Text>
              ))}
            </Text>
          );
        }

        if (block.type === "list-item") {
          return (
            <View key={`list-${index}`} className="flex-row items-start">
              <Text style={{ color, ...(fontSize ? { fontSize } : {}) }} className="mr-2 text-sm leading-6">
                {block.marker}
              </Text>
              <View className="flex-1">
                <InlineParts parts={block.parts} color={color} fontSize={fontSize} />
              </View>
            </View>
          );
        }

        return (
          <InlineParts
            key={`paragraph-${index}`}
            parts={block.parts}
            color={color}
            fontSize={fontSize}
          />
        );
      })}
    </View>
  );
}
