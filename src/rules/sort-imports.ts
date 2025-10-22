import { Rule, SourceCode } from "eslint";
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
          },
          separators: {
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
        "Import from '{{ source }}' matches '{{ pattern }}' pattern and should occur between '{{ before }}' and '{{ after }}'.",
      missingBlankLine:
        "Expected one blank line before import '{{ source }}' matching pattern '{{ pattern }}'.",
      extraBlankLine:
        "Unexpected blank line(s) before import '{{ source }}' matching pattern '{{ pattern }}'."
    }
  },
  create: function (context) {
    const patterns = (context?.options[0]?.patterns || []) as string[];
    const regexPatterns = patterns.map((p: string) => new RegExp(p));

    const separators = new Set(
      (context?.options[0]?.separators || []) as string[]
    );
    if (!patterns.length) return {};

    const matchAllIndex = patterns.indexOf(".*");
    if (matchAllIndex !== -1) regexPatterns.splice(matchAllIndex, 1);

    const importMap: Map<string, ImportDeclaration> = new Map();
    const imports: string[] = [];
    const importPatternMap = new Map<string, RegExp>();
    const importNodes: ImportDeclaration[] = [];
    const { sourceCode } = context;

    return {
      ImportDeclaration(node) {
        importMap.set(node.source.value as string, node);
        imports.push(node.source.value as string);
        importNodes.push(node);
      },
      "Program:exit"() {
        const sortedImports: string[][] = [];
        const matchAllImports: string[] = [];

        imports.forEach(i => {
          const pattern = regexPatterns.find(p => p.test(i))?.source || ".*";
          importPatternMap.set(i, new RegExp(pattern));
          const matchIndex = regexPatterns.findIndex(p => p.test(i));
          matchIndex === -1
            ? matchAllImports.push(i)
            : (sortedImports[matchIndex] = [
                ...(sortedImports?.[matchIndex] ?? []),
                i
              ]);
        });

        const orderedImports = [
          ...sortedImports.slice(0, matchAllIndex),
          matchAllImports,
          ...sortedImports.slice(matchAllIndex)
        ];

        const rangeStart = importNodes[0]?.range?.[0] ?? 0;
        const rangeEnd = importNodes[importNodes.length - 1]?.range?.[1] ?? 0;

        const expected = orderedImports.flat().filter(Boolean);

        const expectedPositions = new Map<string, number>();

        expected.forEach((imp, i) => expectedPositions.set(imp, i));

        const lisIndices = new Set(
          lis(imports.map(imp => expectedPositions.get(imp)!))
        );

        const misplaced = imports.filter((_, idx) => !lisIndices.has(idx));

        if (misplaced.length) {
          const sortedRewrite = expected
            .map(s => sourceCode.getText(importMap.get(s)!))
            .join("\n");
          misplaced.forEach((source, idx) => {
            const expectedIndex = expectedPositions.get(source)!;
            context.report({
              node: importMap.get(source)!,
              messageId: "wrongImportPosition",
              data: {
                source,
                pattern:
                  regexPatterns.find(r => r.test(source))?.source ?? ".*",
                before: expected[expectedIndex - 1] ?? "begin of file",
                after: expected[expectedIndex + 1] ?? "end of imports"
              },
              ...(idx === 0
                ? {
                    fix(fixer: Rule.RuleFixer) {
                      return fixer.replaceTextRange(
                        [rangeStart, rangeEnd],
                        sortedRewrite
                      );
                    }
                  }
                : {})
            });
          });
        }

        const expectedPatterns = expected.map(
          imp => importPatternMap.get(imp)?.source || ".*"
        );

        const updatedSeparators = new Set<string>(separators);
        separators.forEach(sep => {
          if (!expectedPatterns.includes(sep)) {
            const alternatePattern = [...patterns]
              .splice(patterns.indexOf(sep))
              .find(p => expectedPatterns.includes(new RegExp(p).source));
            alternatePattern &&
              updatedSeparators.add(new RegExp(alternatePattern).source);
          }
        });

        const importsWithBl = new Set(
          expected.filter((_, i) => {
            const pattern = expectedPatterns[i];
            if (i === 0 || !updatedSeparators.has(new RegExp(pattern).source))
              return false;
            return i === expectedPatterns.findIndex(p => p === pattern);
          })
        );

        const wronglySpacedImports = importNodes
          .map(node => {
            const shouldHaveBlankLine = importsWithBl.has(
              node.source.value as string
            );
            const linesNb = getLinesBeforeImport(node, sourceCode);
            return {
              msg:
                shouldHaveBlankLine && linesNb != 1
                  ? "missingBlankLine"
                  : !shouldHaveBlankLine && linesNb > 0
                  ? "extraBlankLine"
                  : null,
              pattern:
                importPatternMap.get(node.source.value as string)?.source ||
                ".*",
              node
            };
          })
          .filter(i => i.msg !== null);

        wronglySpacedImports.forEach(({ node, pattern }, idx) => {
          const linesNb = getLinesBeforeImport(node, sourceCode);

          context.report({
            node,
            messageId: linesNb === 0 ? "missingBlankLine" : "extraBlankLine",
            data: {
              source: node.source.value as string,
              pattern
            },
            ...(idx === 0
              ? {
                  fix(fixer) {
                    return fixer.replaceTextRange(
                      [rangeStart, rangeEnd],
                      expected
                        .map(
                          s =>
                            (importsWithBl.has(s) ? "\n" : "") +
                            sourceCode.getText(importMap.get(s)!)
                        )
                        .join("\n")
                    );
                  }
                }
              : undefined)
          });
        });

        importMap.clear();
        imports.length = 0;
      }
    };
  }
};

export default rule;

function lis(arr: number[]): number[] {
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

function getLinesBeforeImport(
  importNode: ImportDeclaration,
  sourceCode: SourceCode
) {
  const prevToken = sourceCode.getTokenBefore(importNode, {
    includeComments: true
  });
  const importStartLine = importNode.loc?.start.line;
  if (!importStartLine) return 0;
  if (!prevToken) return importStartLine - 1;
  const prevTokenEndLine = prevToken.loc?.end.line;
  if (!prevTokenEndLine) return 0;
  const blankLines = importStartLine - prevTokenEndLine - 1;
  return blankLines > 0 ? blankLines : 0;
}
