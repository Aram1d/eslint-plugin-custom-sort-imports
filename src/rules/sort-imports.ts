import { Rule } from "eslint";
import { ImportDeclaration } from "estree";

const rule: Rule.RuleModule = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Sort import statements based on customizable regex patterns.",
      recommended: true,
      url: ""
    },
    fixable: "code",
    hasSuggestions: true,
    schema: [
      {
        type: "object",
        additionalProperties: false,
        properties: {
          patterns: {
            type: "array",
            items: {
              type: "string"
            }
          }
        }
      }
    ],
    messages: {
      wrongImportPosition:
        "Import from {{ source }} matches {{ pattern }} pattern and should occur between {{ before }} and {{ after }}."
    }
  },
  create: function (context) {
    const patterns = (context?.options[0]?.patterns || []) as string[];
    if (!patterns.length) return {};

    const regexPatterns = patterns.map((p: string) => new RegExp(p));
    const matchAllIndex = patterns.indexOf(".*");
    if (matchAllIndex !== -1) regexPatterns.splice(matchAllIndex, 1);

    const importMap: Map<string, ImportDeclaration> = new Map();
    const imports: string[] = [];
    const { sourceCode } = context;

    return {
      ImportDeclaration(node) {
        importMap.set(node.source.value as string, node);
        imports.push(node.source.value as string);
      },
      "Program:exit"() {
        const sortedImports: string[][] = [];
        const matchAllImports: string[] = [];
        const mismatches: {
          source: string;
          actualIndex: number;
          expectedIndex: number;
        }[] = [];

        imports.forEach(importStatement => {
          const matchIndex = regexPatterns.findIndex(p =>
            p.test(importStatement)
          );
          matchIndex === -1
            ? matchAllImports.push(importStatement)
            : (sortedImports[matchIndex] = [
                ...(sortedImports?.[matchIndex] ?? []),
                importStatement
              ]);
        });

        const orderedImports = [
          ...sortedImports.slice(0, matchAllIndex),
          matchAllImports,
          ...sortedImports.slice(matchAllIndex)
        ];

        const expected = orderedImports.flat().filter(Boolean);

        imports.forEach((source, i) => {
          const expectedIndex = expected.indexOf(source);
          if (expectedIndex === -1) return;
          if (i !== expectedIndex) {
            expected.splice(expectedIndex, 1);
            expected.splice(i, 0, source);
            mismatches.push({ source, actualIndex: i, expectedIndex });
          }
        });

        if (mismatches.length === 0) {
          importMap.clear();
          imports.length = 0;
          return;
        }

        const fixedText = expected
          .map(s => sourceCode.getText(importMap.get(s)!))
          .join("\n");
        const rangeStart = importMap.get(imports[0])!.range?.[0] ?? 0;
        const rangeEnd = importMap.get(imports.at(-1)!)!.range?.[1] ?? 0;

        // report all mismatches, but attach the atomic fixer only to the first report
        mismatches.forEach((m, idx) => {
          context.report({
            node: importMap.get(m.source)!,
            messageId: "wrongImportPosition",
            data: {
              source: m.source,
              pattern:
                regexPatterns.find(r => r.test(m.source))?.source ?? ".*",
              before: expected[m.expectedIndex - 1] ?? "begin of file",
              after: expected[m.expectedIndex + 1] ?? "end of imports"
            },
            ...(idx === 0
              ? {
                  fix(fixer: Rule.RuleFixer) {
                    return fixer.replaceTextRange(
                      [rangeStart, rangeEnd],
                      fixedText
                    );
                  }
                }
              : {})
          });
        });

        importMap.clear();
        imports.length = 0;
      }
    };
  }
};

export default rule;
