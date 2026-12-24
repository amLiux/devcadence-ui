import { describe, expect, it } from "vitest";
import {
  LOGIN_ERROR_CODES,
  isLoginErrorCode,
  loginErrorMessage,
} from "./login-errors";

describe("loginErrorMessage", () => {
  it("has non-empty copy for every emitted code", () => {
    for (const code of LOGIN_ERROR_CODES) {
      expect(loginErrorMessage(code)).toBeTruthy();
    }
  });

  it("includes the retry window for rate limits", () => {
    expect(loginErrorMessage("rate", { retryAfter: 42 })).toContain("42s");
  });

  it("ignores an invalid retry window", () => {
    expect(loginErrorMessage("rate", { retryAfter: Number.NaN })).not.toContain("NaN");
    expect(loginErrorMessage("rate", { retryAfter: 0 })).not.toContain("0s");
  });
});

describe("isLoginErrorCode", () => {
  it("accepts known codes and rejects anything else", () => {
    expect(isLoginErrorCode("invalid")).toBe(true);
    expect(isLoginErrorCode("expired")).toBe(true);
    expect(isLoginErrorCode("does-not-exist")).toBe(false);
    expect(isLoginErrorCode("")).toBe(false);
  });
});
