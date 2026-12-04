import { describe, expect, it } from "vitest";

import { parseShard, takeShard } from "./shard";

describe("parseShard", () => {
  it("measures everything without a shard", () => {
    expect(parseShard(undefined)).toBeNull();
    expect(parseShard("")).toBeNull();
  });

  it("reads index/total", () => {
    expect(parseShard("2/3")).toEqual({ index: 2, total: 3 });
  });

  it.each(["0/3", "4/3", "1/0", "a/b", "1-3", "1/3/5", " 1/3"])("rejects %j", (value) => {
    expect(() => parseShard(value)).toThrow(/shard/i);
  });
});

describe("takeShard", () => {
  const items = ["a", "b", "c", "d", "e", "f", "g"];

  it("returns every item without a shard", () => {
    expect(takeShard(items, null)).toEqual(items);
  });

  it("splits round-robin, so neighbouring items land on different shards", () => {
    expect(takeShard(items, { index: 1, total: 3 })).toEqual(["a", "d", "g"]);
    expect(takeShard(items, { index: 2, total: 3 })).toEqual(["b", "e"]);
    expect(takeShard(items, { index: 3, total: 3 })).toEqual(["c", "f"]);
  });

  it("covers every item exactly once across the shards", () => {
    const all = [1, 2, 3].flatMap((index) => takeShard(items, { index, total: 3 }));
    expect(all.sort()).toEqual([...items].sort());
  });
});
