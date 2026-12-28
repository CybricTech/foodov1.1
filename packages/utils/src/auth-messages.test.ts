import { describe, expect, it } from "vitest";
import { isOffline, newPasswordMessage, resetEmailMessage, signInMessage } from "./auth-messages";

describe("auth messages", () => {
  it("never repeats the service's own words", () => {
    for (const say of [signInMessage, newPasswordMessage]) {
      expect(say({ message: "Database error querying schema", status: 500 })).not.toContain("Database");
    }
  });
  it("tells a wrong password from no connection", () => {
    expect(signInMessage({ message: "Invalid login credentials", status: 400 })).toContain("isn’t right");
    expect(signInMessage({ name: "AuthRetryableFetchError", message: "Failed to fetch", status: 0 })).toContain("connection");
    expect(isOffline({ message: "Network request failed" })).toBe(true);
    expect(isOffline({ message: "Invalid login credentials", status: 400 })).toBe(false);
  });
  it("doesn't reveal whether an account exists when resetting", () => {
    expect(resetEmailMessage({ message: "User not found", status: 404 })).toBeNull();
    expect(resetEmailMessage({ status: 429 })).toContain("Too many");
    expect(resetEmailMessage({ status: 503 })).toContain("our side");
  });
  it("explains a refused new password", () => {
    expect(newPasswordMessage({ code: "same_password", status: 422 })).toContain("current password");
    expect(newPasswordMessage({ code: "weak_password", status: 422 })).toContain("easy to guess");
    expect(newPasswordMessage({ name: "AuthSessionMissingError", status: 400 })).toContain("new one");
  });
});
