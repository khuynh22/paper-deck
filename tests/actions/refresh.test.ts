import { beforeEach, expect, test, vi } from "vitest";
const mocks = vi.hoisted(() => ({ user: vi.fn(), run: vi.fn(), service: vi.fn(), revalidate: vi.fn(), updateTag: vi.fn() }));
vi.mock("@/lib/auth", () => ({ currentUser: mocks.user }));
vi.mock("@/lib/env", () => ({ isOwner: (email?: string) => email === "owner@example.test" }));
vi.mock("@/lib/corpus/refresh", () => ({ runRefresh: mocks.run }));
vi.mock("@/lib/db/service", () => ({ serviceClient: mocks.service }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidate, updateTag: mocks.updateTag }));
import { triggerRefresh } from "@/app/actions/refresh";
import { getRefreshHealth } from "@/lib/corpus/refreshHealth";

beforeEach(() => { vi.clearAllMocks(); });
test.each([null, { email: "other@example.test" }])("non-owner cannot refresh or read operational history", async user => {
  mocks.user.mockResolvedValue(user);
  await expect(triggerRefresh()).rejects.toThrow("owner only");
  await expect(getRefreshHealth()).rejects.toThrow("owner only");
  expect(mocks.run).not.toHaveBeenCalled();
  expect(mocks.service).not.toHaveBeenCalled();
});
test("owner refresh delegates to guarded workflow and refreshes feed state", async () => {
  mocks.user.mockResolvedValue({ email: "owner@example.test" });
  const busy = { status: "cooldown", ingestion: { inserted: 0, updated: 0, unconfirmed: 0 } };
  mocks.run.mockResolvedValue(busy);
  expect(await triggerRefresh()).toEqual(busy);
  expect(mocks.run).toHaveBeenCalledWith("manual");
  expect(mocks.revalidate).toHaveBeenCalledWith("/");
  expect(mocks.updateTag).not.toHaveBeenCalled();
});

test("a refresh that changes the corpus expires the public Feed cache", async () => {
  mocks.user.mockResolvedValue({ email: "owner@example.test" });
  mocks.run.mockResolvedValue({ status: "healthy", ingestion: { inserted: 1, updated: 0, unconfirmed: 0 } });
  await triggerRefresh();
  expect(mocks.updateTag).toHaveBeenCalledExactlyOnceWith("public-default-feed");
});

test("a failed refresh still invalidates owner health and discovery views", async () => {
  mocks.user.mockResolvedValue({ email: "owner@example.test" });
  mocks.run.mockRejectedValue(new Error("Could not confirm refresh completion."));
  await expect(triggerRefresh()).rejects.toThrow("Could not confirm");
  expect(mocks.revalidate.mock.calls).toEqual([["/"], ["/feed"], ["/search"]]);
});
