import { describe, expect, it } from "vitest";
import { clampPage, pageCountFor } from "../pagination";

describe("pagination", () => {
  it.each([[0, 1], [10, 1], [11, 2], [20, 2]])("%i items need %i page(s) of 10", (total, pages) => {
    expect(pageCountFor(total, 10)).toBe(pages);
  });

  it.each([[undefined, 1], ["abc", 1], ["0", 1], ["-2", 1], ["2", 2], ["9", 3]])("page %s of 3 becomes %i", (raw, page) => {
    expect(clampPage(raw, 3)).toBe(page);
  });
});
