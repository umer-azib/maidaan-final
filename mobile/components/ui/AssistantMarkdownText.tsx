import React from "react";
import { Text, View } from "../theme/Primitives";
import { parseAssistantMarkdown } from "../../utils/assistantMarkdown";
import type { AssistantInlinePart } from "../../utils/assistantMarkdown";

interface AssistantMarkdownTextProps {
  text: string;
  color?: string;
}

function InlineParts({
  parts,
  color,
}: {
  parts: AssistantInlinePart[];
  color: string;
}) {
  return (
    <Text style={{ color }} className="text-sm leading-6">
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
          const fontSize = block.level <= 2 ? 17 : block.level === 3 ? 15 : 14;
          return (
            <Text
              key={`heading-${index}`}
              accessibilityRole="header"
              style={{ color, fontSize, fontWeight: "700" }}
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
              <Text style={{ color }} className="mr-2 text-sm leading-6">
                {block.marker}
              </Text>
              <View className="flex-1">
                <InlineParts parts={block.parts} color={color} />
              </View>
            </View>
          );
        }

        return (
          <InlineParts
            key={`paragraph-${index}`}
            parts={block.parts}
            color={color}
          />
        );
      })}
    </View>
  );
}
