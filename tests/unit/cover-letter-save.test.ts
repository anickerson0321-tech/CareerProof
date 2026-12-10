import { afterEach, describe, expect, it, vi } from "vitest";
import { saveGeneratedLetter } from "@/lib/letters/service";

const db = vi.hoisted(() => ({
  createClient: vi.fn(), from: vi.fn(), select: vi.fn(), eq: vi.fn(), order: vi.fn(),
  limit: vi.fn(), maybeSingle: vi.fn(), insert: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: db.createClient }));

function setup({ readFails = false, writeFails = false, version = 2 } = {}) {
  db.createClient.mockResolvedValue({ from: db.from });
  db.from.mockReturnValue({ select: db.select, insert: db.insert });
  db.select.mockReturnValue({ eq: db.eq });
  db.eq.mockReturnValue({ eq: db.eq, order: db.order });
  db.order.mockReturnValue({ limit: db.limit });
  db.limit.mockReturnValue({ maybeSingle: db.maybeSingle });
  db.maybeSingle.mockResolvedValue(readFails
    ? { data: null, error: { message: "private database detail" } }
    : { data: version ? { version } : null, error: null });
  db.insert.mockResolvedValue({ error: writeFails ? { message: "private database detail" } : null });
}

afterEach(() => vi.resetAllMocks());

describe("saving generated cover letters", () => {
  it("writes the next version in the signed-in user's application", async () => {
    setup();
    await expect(saveGeneratedLetter("user-a", "app-a", "  A new letter.  ")).resolves.toBeUndefined();
    expect(db.eq.mock.calls).toEqual([["application_id", "app-a"], ["kind", "cover_letter"]]);
    expect(db.insert).toHaveBeenCalledWith({
      user_id: "user-a",
      application_id: "app-a",
      kind: "cover_letter",
      version: 3,
      content: { text: "A new letter." },
    });
  });

  it("reports a rejected insert without exposing database details", async () => {
    setup({ writeFails: true, version: 0 });
    await expect(saveGeneratedLetter("user-a", "app-a", "A first letter.")).rejects.toMatchObject({
      code: "save_failed", message: "We couldn't save the new letter. Please try again.",
    });
    expect(db.insert).toHaveBeenCalledWith(expect.objectContaining({ version: 1 }));
  });

  it("does not try to write if it cannot determine the latest version", async () => {
    setup({ readFails: true });
    await expect(saveGeneratedLetter("user-a", "app-a", "A new letter.")).rejects.toMatchObject({ code: "save_failed" });
    expect(db.insert).not.toHaveBeenCalled();
  });

  it("does not save an empty or oversized response", async () => {
    await expect(saveGeneratedLetter("user-a", "app-a", "  ")).rejects.toMatchObject({ code: "invalid_letter" });
    await expect(saveGeneratedLetter("user-a", "app-a", "a".repeat(8001))).rejects.toMatchObject({ code: "invalid_letter" });
    expect(db.createClient).not.toHaveBeenCalled();
  });
});
