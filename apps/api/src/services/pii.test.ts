import { describe, expect, it } from "vitest";
import { redact, redactDeep, redactNames, redactPatterns } from "./pii.js";

describe("redactPatterns", () => {
  it.each([
    ["mail me at arjun.k+school@gmail.com please", "mail me at [email] please", "email"],
    ["call 98765 43210 after 5", "call [phone] after 5", "phone"],
    ["my dad's number is +91-9876543210", "my dad's number is [phone]", "phone"],
    ["Aadhaar 2345 6789 0123 is on the form", "Aadhaar [aadhaar] is on the form", "aadhaar"],
    ["PAN ABCDE1234F", "PAN [pan]", "pan"],
    ["card 4111 1111 1111 1111 expires", "card [card] expires", "card"],
  ])("redacts %j", (input, output, label) => {
    const r = redactPatterns(input);
    expect(r.text).toBe(output);
    expect(r.found).toContain(label);
  });

  it.each([
    "Avogadro's number is 6.022 x 10^23.",
    "The year 2024 had 366 days.",
    "Light travels 299792458 metres per second.",
    "Roll number 1234567890123 in the list",
    "Water boils at 100 degrees.",
  ])("leaves ordinary numbers alone: %j", (text) => {
    expect(redactPatterns(text)).toEqual({ text, found: [] });
  });
});

describe("redactNames", () => {
  const names = ["Arjun Kumar", "Priya Sharma", "Rose Thomas"];

  it("redacts full names in any case, and capitalised first or last names", () => {
    expect(redactNames("Can arjun kumar help me?", names).text).toBe("Can [name] help me?");
    expect(redactNames("Priya and I want to revise", names).text).toBe("[name] and I want to revise");
    expect(redactNames("Ask Mrs Sharma", names).text).toBe("Ask Mrs [name]");
  });

  it("does not touch the same word in lower case (china rose is a plant)", () => {
    expect(redactNames("What colour does china rose turn in a base?", names).text).toBe("What colour does china rose turn in a base?");
  });

  it("works with no names", () => {
    expect(redactNames("hello", []).text).toBe("hello");
  });
});

describe("redact and redactDeep", () => {
  it("combines both and lists what it found", () => {
    const r = redact("I'm Arjun Kumar, my email is a@b.in", ["Arjun Kumar"]);
    expect(r.text).toBe("I'm [name], my email is [email]");
    expect(r.found.sort()).toEqual(["email", "name"]);
  });

  it("redacts strings inside tool results", () => {
    expect(redactDeep({ passages: [{ text: "Contact 9876543210", sourceId: 1 }] })).toEqual({ passages: [{ text: "Contact [phone]", sourceId: 1 }] });
  });
});
