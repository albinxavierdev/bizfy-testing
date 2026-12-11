/** A line diff of two texts: "- old" / "+ new" lines with a little context, nothing when equal. */
export function lineDiff(before: string, after: string, context = 2): string[] {
  const oldLines = before.split("\n");
  const newLines = after.split("\n");
  const text = (lines: string[], index: number): string => lines[index] ?? "";
  const table: number[][] = Array.from({ length: oldLines.length + 1 }, () =>
    new Array<number>(newLines.length + 1).fill(0),
  );
  const cell = (row: number, column: number): number => table[row]?.[column] ?? 0;
  for (let i = oldLines.length - 1; i >= 0; i -= 1) {
    for (let j = newLines.length - 1; j >= 0; j -= 1) {
      const row = table[i];
      if (row !== undefined) {
        row[j] =
          text(oldLines, i) === text(newLines, j)
            ? cell(i + 1, j + 1) + 1
            : Math.max(cell(i + 1, j), cell(i, j + 1));
      }
    }
  }
  const lines: { mark: " " | "-" | "+"; text: string }[] = [];
  let i = 0;
  let j = 0;
  while (i < oldLines.length || j < newLines.length) {
    if (i < oldLines.length && j < newLines.length && text(oldLines, i) === text(newLines, j)) {
      lines.push({ mark: " ", text: text(oldLines, i) });
      i += 1;
      j += 1;
    } else if (j < newLines.length && (i === oldLines.length || cell(i, j + 1) > cell(i + 1, j))) {
      lines.push({ mark: "+", text: text(newLines, j) });
      j += 1;
    } else {
      lines.push({ mark: "-", text: text(oldLines, i) });
      i += 1;
    }
  }
  const keep = lines.map((line, index) =>
    lines.slice(Math.max(0, index - context), index + context + 1).some((near) => near.mark !== " "),
  );
  const output: string[] = [];
  lines.forEach((line, index) => {
    if (keep[index]) {
      output.push(`${line.mark} ${line.text}`);
    } else if (output[output.length - 1] !== "  …") {
      output.push("  …");
    }
  });
  return lines.every((line) => line.mark === " ") ? [] : output;
}
