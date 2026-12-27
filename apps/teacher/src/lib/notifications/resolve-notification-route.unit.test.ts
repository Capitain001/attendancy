import { describe, expect, it } from "vitest";
import { isOwnNotification, resolveNotificationRoute } from "./resolve-notification-route";

describe("resolveNotificationRoute", () => {
  it("opens the session screen for attendance", () => {
    expect(resolveNotificationRoute({ resourceType: "ATTENDANCE" })).toBe("/session");
  });

  it("falls back to the notification list", () => {
    expect(resolveNotificationRoute({ resourceType: "SCHEDULE" })).toBe("/notifications");
    expect(resolveNotificationRoute(undefined)).toBe("/notifications");
  });
});

describe("isOwnNotification", () => {
  it("ignores another account and unrelated launch extras", () => {
    expect(isOwnNotification({ notificationId: "n", userId: "u" }, "u")).toBe(true);
    expect(isOwnNotification({ notificationId: "n", userId: "other" }, "u")).toBe(false);
    expect(isOwnNotification({ userId: "u" }, "u")).toBe(false);
  });
});
