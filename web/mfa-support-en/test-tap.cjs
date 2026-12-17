const assert = require("node:assert/strict"),
  ts = require("typescript"),
  fs = require("fs");
const { window } = new (require("jsdom").JSDOM)("<main></main>");
Object.assign(global, {
  window,
  document: window.document,
  IS_REACT_ACT_ENVIRONMENT: true,
});
const React = require("react"),
  { act, createElement: h } = React,
  { createRoot } = require("react-dom/client");
const mock = {
  MessageBar: "div",
  Spinner: () => null,
  Stack: ({ children }) => h("div", {}, children),
  PrimaryButton: "button",
  DefaultButton: "button",
  Icon: () => null,
  Checkbox: ({ label, onChange, checked }) =>
    h("input", {
      type: "checkbox",
      title: label,
      checked,
      onChange: (e) => onChange(e, e.target.checked),
    }),
  Dropdown: ({ onChange }) =>
    h(
      "button",
      { onClick: () => onChange(null, { key: "Device replacement" }) },
      "Reason",
    ),
};
const out = {};
new Function(
  "exports",
  "require",
  ts.transpileModule(fs.readFileSync("src/webparts/mfa/Support.tsx", "utf8"), {
    compilerOptions: {
      jsx: ts.JsxEmit.React,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
    },
  }).outputText,
)(out, (k) =>
  k === "react" ? React : k === "@fluentui/react" ? mock : { default: {} },
);
const root = createRoot(document.querySelector("main")),
  find = (s) =>
    Array.from(document.querySelectorAll("button")).find((b) =>
      b.textContent.includes(s),
    );
const click = async (node) =>
  act(async () => {
    node.click();
  });
(async () => {
  for (const existing of [true, false]) {
    let posted,
      removed = false;
    const u = {
      id: "test",
      displayName: "Pilot",
      userPrincipalName: "pilot@example.org",
    };
    const send = async (b) => {
      if (b.action === "permissions") return { admin: false };
      if (b.action === "search") return { users: [u] };
      if (b.action === "delete") {
        removed = true;
        return { complete: true, reference: "test" };
      }
      if (b.action === "list")
        return {
          upn: u.userPrincipalName,
          tapEligible: true,
          methods: existing
            ? [{ type: "temporaryAccessPass", key: "test", supported: true }]
            : removed
              ? []
              : [{ type: "phone", key: "test", supported: true }],
        };
      posted = b;
      return { pass: "Mock-Only-7!", reference: "test" };
    };
    await act(async () =>
      root.render(h(out.default, { key: String(existing), send })),
    );
    const input = document.querySelector("input");
    await act(async () => {
      Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype,
        "value",
      ).set.call(input, "Pilot");
      input.dispatchEvent(new window.Event("input", { bubbles: true }));
    });
    await act(async () => {
      document
        .querySelector("form")
        .dispatchEvent(
          new window.Event("submit", { bubbles: true, cancelable: true }),
        );
    });
    await click(find("Pilot"));
    await click(document.querySelector("input[type=checkbox]"));
    let tap = find(existing ? "Replace single-use TAP" : "Create single-use TAP");
    assert(tap.disabled);
    await click(find("Reason"));
    assert(tap.disabled);
    await click(document.querySelector('input[title^="I verified"]'));
    assert(!tap.disabled);
    if (!existing) {
      window.confirm = () => true;
      await click(find("Remove selected (1)"));
      assert(removed);
      tap = find("Create single-use TAP");
      assert(!tap.disabled);
    }
    window.confirm = () => false;
    await click(tap);
    assert(!posted);
    window.confirm = () => true;
    await click(tap);
    assert.equal(posted.action, "tap");
    assert.deepEqual(posted.keys, []);
    assert.equal(posted.replaceKey, existing ? "test" : null);
    const code = document.querySelector("dialog[open] code");
    assert.equal(code.textContent, "Mock-Only-7!");
    assert(
      document
        .querySelector("dialog")
        .textContent.includes(u.userPrincipalName),
    );
    let copied = "";
    Object.defineProperty(window.navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (value) => {
          copied = value;
        },
      },
    });
    await click(find("Copy TAP"));
    assert.equal(copied, "Mock-Only-7!");
    if (existing) await click(find("Close"));
    else {
      const now = Date.now;
      Date.now = () => now() + 61000;
      await act(async () =>
        document.dispatchEvent(new window.Event("visibilitychange")),
      );
      Date.now = now;
    }
    assert(!document.querySelector("dialog"));
    assert(!document.body.textContent.includes("Mock-Only-7!"));
    console.log("OK", existing ? "replace" : "create");
  }
  await act(async () => root.unmount());
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
