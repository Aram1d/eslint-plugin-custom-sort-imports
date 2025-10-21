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

        const expectedPositions = new Map<string, number>();
        expected.forEach((imp, i) => expectedPositions.set(imp, i));

        const lisIndices = new Set(
          longestIncreasingSubsequence(
            imports.map(imp => expectedPositions.get(imp)!)
          )
        );

        const misplaced = imports.filter((_, idx) => !lisIndices.has(idx));
        if (!misplaced.length) return;

        const fixedText = expected
          .map(s => sourceCode.getText(importMap.get(s)!))
          .join("\n");
        const rangeStart = importMap.get(imports[0])!.range?.[0] ?? 0;
        const rangeEnd = importMap.get(imports.at(-1)!)!.range?.[1] ?? 0;

        misplaced.forEach((source, idx) => {
          const expectedIndex = expectedPositions.get(source)!;
          context.report({
            node: importMap.get(source)!,
            messageId: "wrongImportPosition",
            data: {
              source,
              pattern: regexPatterns.find(r => r.test(source))?.source ?? ".*",
              before: expected[expectedIndex - 1] ?? "begin of file",
              after: expected[expectedIndex + 1] ?? "end of imports"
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

function longestIncreasingSubsequence(arr: number[]): number[] {
  const n = arr.length;
  const parent = new Array(n).fill(-1);
  const tails: number[] = [];
  const result: number[] = [];

  for (let i = 0; i < n; i++) {
    const value = arr[i];

    let low = 0;
    let high = tails.length;

    while (low < high) {
      const mid = (low + high) >> 1;
      if (arr[tails[mid]] < value) low = mid + 1;
      else high = mid;
    }

    if (low > 0) parent[i] = tails[low - 1];
    tails[low] = i;
  }

  let k = tails[tails.length - 1];
  while (k >= 0) {
    result.push(k);
    k = parent[k];
  }
  return result.reverse();
}
