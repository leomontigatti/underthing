import { describe, expect, test } from "vite-plus/test";

import { countTests, testEditProblems } from "./check-test-edits.ts";

const file = (path: string, source: string) => ({ path, source });

const twoCases = `describe("booking", () => {
  it("books a free time", () => {});
  describe("when taken", () => {
    it("refuses the time", () => {});
  });
});
`;

describe("test-protection gate", () => {
  test("passes an added test, an edited body and a new test file", () => {
    const path = "channel/test/booking.test.ts";
    const edited = twoCases.replace("{});", "{ expect(1).toBe(1); });");
    expect(
      testEditProblems([
        { before: file(path, twoCases), after: file(path, `${edited}it("c", () => {});`) },
        { after: file("channel/test/agenda.test.ts", 'test("shows the week", () => {});') },
      ]),
    ).toEqual([]);
  });

  test("reports a deleted test file, the channel's or a script's, and not a deleted helper", () => {
    const problems = testEditProblems(
      [
        "channel/test/outbox.test.ts",
        "scripts/check-labels.test.ts",
        "channel/test/fake-meta.ts",
        "channel/src/booking.ts",
      ].map((path) => ({ before: file(path, twoCases) })),
    );
    expect(problems).toEqual([
      "channel/test/outbox.test.ts: on origin/main, deleted here.",
      "scripts/check-labels.test.ts: on origin/main, deleted here.",
    ]);
  });

  test("reports a file with fewer cases, counting the ones nested in describe", () => {
    const path = "channel/test/booking.test.ts";
    const fewer = twoCases.replace(/\s*it\("refuses[^\n]*/, "");
    expect(testEditProblems([{ before: file(path, twoCases), after: file(path, fewer) }])).toEqual([
      "channel/test/booking.test.ts: 2 test cases on origin/main, 1 here.",
    ]);
  });

  test("judges a renamed file against its old path", () => {
    const before = file("channel/test/old.test.ts", twoCases);
    expect(
      testEditProblems([{ before, after: file("channel/test/new.test.ts", twoCases) }]),
    ).toEqual([]);
    expect(
      testEditProblems([
        { before, after: file("channel/test/new.test.ts", 'it("one", () => {});') },
      ]),
    ).toEqual([
      "channel/test/new.test.ts (was channel/test/old.test.ts): 2 test cases on origin/main, 1 here.",
    ]);
    expect(
      testEditProblems([{ before, after: file("channel/test/new-support.ts", twoCases) }]),
    ).toEqual([
      "channel/test/old.test.ts: moved to channel/test/new-support.ts, which is not a test file, so its tests no longer run.",
    ]);
  });

  test("reports a skip, only, todo or expected failure the branch adds as a test's option", () => {
    const path = "channel/test/booking.test.ts";
    for (const weakener of ["skip", "only", "todo", "fails"]) {
      const after = twoCases.replace(
        'it("refuses',
        `it("refuses", { ${weakener}: true }, () => {}); it("x`,
      );
      expect(
        testEditProblems([{ before: file(path, twoCases), after: file(path, after) }]),
      ).toEqual([
        `channel/test/booking.test.ts: adds \`.${weakener}\` (0 on origin/main, 1 here).`,
      ]);
    }
    for (const options of ["{ skip }", "{ retry: f(1, 2), skip }", "{ timeout: 1, skip: true }"]) {
      const weakened = twoCases.replace(
        'it("refuses',
        `it("refuses", ${options}, () => {}); it("x`,
      );
      expect(
        testEditProblems([{ before: file(path, twoCases), after: file(path, weakened) }]),
      ).toEqual(["channel/test/booking.test.ts: adds `.skip` (0 on origin/main, 1 here)."]);
    }
    const inert = [
      "{ skip: false }",
      "{ skip: 0 }",
      "{ a: ok ? only : rest }",
      "[expected, skip, total]",
      "f(a, only)",
    ];
    for (const value of inert) {
      const off = twoCases.replace('it("refuses', `it("refuses", ${value}, () => {}); it("x`);
      expect(testEditProblems([{ before: file(path, twoCases), after: file(path, off) }])).toEqual(
        [],
      );
    }
  });

  test("reports each skip, only, todo, expected failure or run condition the branch adds", () => {
    const path = "channel/test/booking.test.ts";
    const declarations: [string, string][] = [
      ["skip", 'it.skip("a", () => {});'],
      ["only", 'describe.only("a", () => {});'],
      ["todo", 'it.todo("a");'],
      ["fails", 'it.fails("a", () => {});'],
      ["skipIf", 'it.skipIf(process.env.CI)("a", () => {});'],
      ["runIf", 'describe.runIf(ready)("a", () => {});'],
      ["only", 'test.describe.serial.only("a", () => {});'],
      ["fixme", 'test.fixme("a", async () => {});'],
    ];
    for (const [weakener, declaration] of declarations) {
      const problems = testEditProblems([
        { before: file(path, twoCases), after: file(path, twoCases + declaration) },
        { after: file("channel/test/new.test.ts", declaration) },
      ]);
      expect(problems).toEqual([
        `channel/test/booking.test.ts: adds \`.${weakener}\` (0 on origin/main, 1 here).`,
        `channel/test/new.test.ts: adds \`.${weakener}\` (0 on origin/main, 1 here).`,
      ]);
    }
  });

  test("passes a skip that was already on main", () => {
    const path = "channel/test/booking.test.ts";
    const skipped = twoCases.replace('it("books', 'it.skip("books');
    expect(testEditProblems([{ before: file(path, skipped), after: file(path, skipped) }])).toEqual(
      [],
    );
  });
});

describe("counting test cases", () => {
  test("counts a parametrised declaration once, and hooks, steps and regex tests not at all", () => {
    const source = [
      'test.each([[1], [2]])("adds %i", (n) => {});',
      "it.concurrent.each`",
      "  a | b",
      "  ${1} | ${2}",
      '`("adds $a", () => {});',
      "test.beforeEach(() => {});",
      'test("steps", async () => { await test.step("one", () => {}); });',
      'test.describe("group", () => { test.use({}); });',
      "if (/^it\\(/.test(name)) found.test(name);",
    ].join("\n");
    expect(countTests(source).cases).toBe(3);
  });

  test("counts a declaration with type arguments, and one under a playwright alias", () => {
    const source = [
      'import { test as setup } from "@playwright/test";',
      'it.each<[number, string]>([[1, "a"]])("reads %s", () => {});',
      'it.each<[() => void]>([[() => {}]])("calls back", () => {});',
      'setup("signs the admin in", async () => {});',
    ].join("\n");
    expect(countTests(source).cases).toBe(3);
  });

  test("reads a JSX closing tag as markup, not the start of a regex", () => {
    const source = [
      'it("renders", () => { render(<p>one</p>); });',
      'it("renders again", () => { render(<p>two</p>); });',
    ].join("\n");
    expect(countTests(source).cases).toBe(2);
  });

  test("does not count a call written in a string, a template or a comment", () => {
    const source = [
      '// it("commented out", () => {});',
      '/* test("also", () => {}); */',
      "const text = 'it(\"quoted\", () => {})';",
      'const doc = `test("in a template ${it.skip}")`;',
      'it("the only one", () => {});',
    ].join("\n");
    expect(countTests(source)).toEqual(
      expect.objectContaining({ cases: 1, weakeners: expect.objectContaining({ skip: 0 }) }),
    );
  });
});
