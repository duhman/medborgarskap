// @vitest-environment node
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const eslint = new ESLint();

async function lintSnippet(jsx: string) {
  const code = `export function Example({ login, signup }: { login: boolean; signup: boolean }) {\n  return ${jsx};\n}\n`;
  const [result] = await eslint.lintText(code, {
    filePath: "src/pages/KeyedFormLintFixture.tsx",
  });
  return result.messages.filter((m) => m.ruleId === "local/keyed-conditional-forms");
}

describe("local/keyed-conditional-forms ESLint rule", () => {
  it("flags unkeyed conditional <form> branches", async () => {
    const errors = await lintSnippet("login ? <form /> : <form />");
    expect(errors).toHaveLength(2);
  });

  it("flags duplicate literal keys across conditional <form> branches", async () => {
    const literalDup = await lintSnippet('login ? <form key="auth" /> : <form key="auth" />');
    expect(literalDup).toHaveLength(1);
    expect(literalDup[0]?.message).toContain('Duplicate `key="auth"`');

    const exprDup = await lintSnippet('login ? <form key={"auth"} /> : <form key={`auth`} />');
    expect(exprDup).toHaveLength(1);
  });

  it("flags unkeyed and duplicate-keyed <form> branches in nested ternaries", async () => {
    const unkeyedNested = await lintSnippet("login ? <form /> : signup ? <form /> : null");
    expect(unkeyedNested).toHaveLength(2);

    const dupNested = await lintSnippet(
      'login ? <form key="auth" /> : signup ? <form key="auth" /> : null',
    );
    expect(dupNested).toHaveLength(1);
  });

  it("allows conditional <form> branches with distinct keys and single-form ternaries", async () => {
    expect(await lintSnippet('login ? <form key="login" /> : <form key="signup" />')).toHaveLength(
      0,
    );
    expect(
      await lintSnippet('login ? <form key="login" /> : signup ? <form key="signup" /> : null'),
    ).toHaveLength(0);
    expect(await lintSnippet("login ? <button /> : <form />")).toHaveLength(0);
  });
});
