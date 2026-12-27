import { describe, expect, it } from "vitest";
import { isOwnNotification, resolveNotificationRoute } from "./resolve-notification-route";

describe("resolveNotificationRoute", () => {
  it("opens the session screen for attendance", () => {
    expect(resolveNotificationRoute({ resourceType: "ATTENDANCE" })).toEqual({ to: "/session" });
  });

  it("opens the closing screen of the finished course", () => {
    expect(resolveNotificationRoute({ kind: "CLOSE_SESSION", resourceId: "s1" })).toEqual({
      to: "/closing/$scheduleId",
      params: { scheduleId: "s1" },
    });
  });

  it("falls back to the notification list", () => {
    expect(resolveNotificationRoute({ resourceType: "SCHEDULE" })).toEqual({ to: "/notifications" });
    expect(resolveNotificationRoute(undefined)).toEqual({ to: "/notifications" });
  });
});

describe("isOwnNotification", () => {
  it("ignores another account and unrelated launch extras", () => {
    expect(isOwnNotification({ notificationId: "n", userId: "u" }, "u")).toBe(true);
    expect(isOwnNotification({ notificationId: "n", userId: "other" }, "u")).toBe(false);
    expect(isOwnNotification({ userId: "u" }, "u")).toBe(false);
  });
});
