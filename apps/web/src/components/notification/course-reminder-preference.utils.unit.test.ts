import { describe, expect, it } from "vitest";
import { formatReminderDelay, fromOptionValue, toOptionValue } from "./course-reminder-preference.utils";

describe("course reminder options", () => {
  it("round-trips a delay and the disabled state", () => {
    expect(fromOptionValue(toOptionValue(15))).toBe(15);
    expect(fromOptionValue(toOptionValue(null))).toBeNull();
    expect(formatReminderDelay(60)).toBe("1 heure avant");
  });
});
