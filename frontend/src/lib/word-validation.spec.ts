import { describe, expect, it } from "vitest";
import { validateGuess } from "./word-validation";

describe("validateGuess", () => {
  it("normalizes surrounding whitespace and mixed case", () => {
    expect(validateGuess("  cRaNe \n", ["crane"]).isValid).toBe(true);
    expect(validateGuess("   ", ["crane"]).error).toBe("Guess cannot be empty");
  });

  it.each(["CR4NE", "CRA-E", "CRA E", "CRAN!", "CAFÉS"])("rejects %s", (guess) => {
    expect(validateGuess(guess, [guess]).error).toBe("Guess must contain only letters A-Z");
  });

  it.each([4, 5, 6, 7, 8])("enforces a length of %i", (length) => {
    const word = "A".repeat(length);
    expect(validateGuess(word, [word], length).isValid).toBe(true);
    expect(validateGuess(`${word}A`, [`${word}A`], length).isValid).toBe(false);
  });
});
