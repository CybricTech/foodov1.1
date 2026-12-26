import { describe, expect, it } from "vitest";
import { optionsLabel } from "./customer-insights";

describe("optionsLabel", () => {
  it("names the choices a customer made", () => {
    expect(
      optionsLabel([
        { groupName: "Size", choices: [{ choiceName: "Large", quantity: 1 }] },
        { groupName: "Extras", choices: [{ choiceName: "Extra beef", quantity: 2 }] },
      ])
    ).toBe("Large, Extra beef × 2");
  });

  it("reads the older name-to-value shape", () => {
    expect(optionsLabel({ Size: "Large" })).toBe("Size: Large");
  });

  it("is blank when nothing was chosen or the data is odd", () => {
    for (const v of [null, undefined, "", [], [{}], [{ choices: [{}] }], [null]]) expect(optionsLabel(v)).toBe("");
  });
});
