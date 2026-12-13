import { describe, expect, it, vi } from "vitest";
import { spawnSync } from "node:child_process";

const { evalMock } = vi.hoisted(() => ({ evalMock: vi.fn() }));
vi.mock("@/lib/redis", () => ({ redis: { eval: evalMock } }));

import { REFUND_LUA, refundMonthly } from "./quota";

describe("refundMonthly", () => {
  it("runs the refund script on this month's key", async () => {
    await refundMonthly("user-1", 3);
    expect(evalMock).toHaveBeenCalledWith(REFUND_LUA, 1, expect.stringMatching(/^quota:user:user-1:\d{6}$/), "3");
  });
});

interface Entry { value: string; ttl: number }

/**
 * Runs REFUND_LUA under a stand-in `redis.call` that models GET and SET with KEEPTTL (a SET without
 * it drops the TTL, so a created key has none). It checks the script's logic, not Redis itself.
 */
function runRefund(initial: Entry | null, cost: number): { result: number; entry: Entry | null } {
  const seed = initial ? `{ value = "${initial.value}", ttl = ${initial.ttl} }` : "nil";
  const program = `
    local store = { k = ${seed} }
    redis = { call = function(cmd, key, ...)
      local args = { ... }
      if cmd == 'GET' then
        local e = store[key]
        if e then return e.value end
        return false
      elseif cmd == 'SET' then
        local keep = false
        for _, a in ipairs(args) do if a == 'KEEPTTL' then keep = true end end
        local old = store[key]
        store[key] = { value = tostring(math.tointeger(args[1]) or args[1]), ttl = (keep and old) and old.ttl or -1 }
        return 'OK'
      end
      error('unexpected command ' .. cmd)
    end }
    KEYS = { 'k' }
    ARGV = { '${cost}' }
    local result = load([==[${REFUND_LUA}]==])()
    local e = store.k
    print(result, e and e.value or 'nil', e and e.ttl or 'nil')
  `;
  const run = spawnSync("lua", ["-"], { input: program, encoding: "utf8" });
  if (run.status !== 0) throw new Error(run.stderr);
  const [result, value, ttl] = run.stdout.trim().split("\t");
  return { result: Number(result), entry: value === "nil" ? null : { value, ttl: Number(ttl) } };
}

const hasLua = spawnSync("lua", ["-v"]).status === 0;

describe.skipIf(!hasLua)("REFUND_LUA", () => {
  it("leaves a missing key missing instead of creating one with no TTL", () => {
    expect(runRefund(null, 3)).toEqual({ result: 0, entry: null });
  });

  it("subtracts the cost and keeps the month-end TTL", () => {
    expect(runRefund({ value: "10", ttl: 1234 }, 3)).toEqual({ result: 7, entry: { value: "7", ttl: 1234 } });
  });

  it("clamps at zero", () => {
    expect(runRefund({ value: "2", ttl: 1234 }, 5)).toEqual({ result: 0, entry: { value: "0", ttl: 1234 } });
  });
});
