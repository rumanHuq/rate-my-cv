// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { applyCasingToDom, applyCasingToSource } from "./casing.ts";

describe("applyCasingToSource (004 FR-014, SC-006)", () => {
  it("corrects brand casing in prose and reports changes with indices", () => {
    const source = "Find me on Github and with Javascript daily.";
    const result = applyCasingToSource(source);
    expect(result.code).toBe("Find me on GitHub and with JavaScript daily.");
    expect(result.changed.map((c) => `${c.from}→${c.to}`)).toEqual([
      "Github→GitHub",
      "Javascript→JavaScript",
    ]);
    expect(source.slice(result.changed[0].index, result.changed[0].index + 6)).toBe("Github");
  });

  it("leaves code spans, fenced blocks and link URLs untouched", () => {
    const source = [
      "Use `Github` inline.",
      "",
      "```",
      "Github in a fence",
      "```",
      "",
      "See [Github](https://example.com/Github) and https://github.com/Github",
    ].join("\n");
    const result = applyCasingToSource(source);
    // Link *text* is prose and is corrected; URL destinations are not.
    expect(result.code).toContain("`Github` inline");
    expect(result.code).toContain("Github in a fence");
    expect(result.code).toContain("https://example.com/Github");
    expect(result.code).toContain("https://github.com/Github");
    expect(result.code).toContain("[GitHub](https://example.com/Github)");
  });

  it("honours @case-police-ignore words and @case-police-disable documents", () => {
    const ignored = applyCasingToSource(
      "@case-police-ignore Github\nGithub stays, Javascript changes.",
    );
    expect(ignored.code).toContain("Github stays");
    expect(ignored.code).toContain("JavaScript changes");
    const disabled = applyCasingToSource("@case-police-disable\nGithub and Javascript stay.");
    expect(disabled.code).toBe("@case-police-disable\nGithub and Javascript stay.");
    expect(disabled.changed).toEqual([]);
  });

  it("does not alter words without mixed case or unknown words", () => {
    const result = applyCasingToSource("github is Wholesome and GITHUB shouts.");
    expect(result.code).toBe("github is Wholesome and GITHUB shouts.");
    expect(result.changed).toEqual([]);
  });
});

describe("applyCasingToDom (rendering only)", () => {
  it("corrects prose text nodes but skips code and URL-like anchors", () => {
    const root = document.createElement("div");
    root.innerHTML =
      '<p>On Github <code>Github</code> <a href="https://github.com/Github">https://github.com/Github</a></p>';
    applyCasingToDom(root);
    expect(root.innerHTML).toContain("On GitHub");
    expect(root.innerHTML).toContain("<code>Github</code>");
    expect(root.innerHTML).toContain("https://github.com/Github");
  });

  it("leaves the whole tree alone when disabled", () => {
    const root = document.createElement("div");
    root.innerHTML = "<p>@case-police-disable Github</p>";
    applyCasingToDom(root);
    expect(root.textContent).toContain("Github");
    expect(root.textContent).not.toContain("GitHub");
  });
});
