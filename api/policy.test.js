import test from "node:test";
import assert from "node:assert/strict";
import { query, checkAction, methods } from "./policy.js";
const actor = "aaaa0000-0000-0000-0000-000000000000";
const valid = {
  id: crypto.randomUUID(),
  verified: true,
  action: "delete",
  keys: ["one"],
  reason: "Lost device",
};
test("short prefix rejected", () => assert.throws(() => query(" ab ")));
test("bounded server query and OData escaping", () => {
  const p = new URL(query("O'Ne"), "https://example.org").searchParams;
  assert.equal(p.get("$top"), "30");
  assert.match(p.get("$filter"), /O''Ne/);
  assert.equal(p.get("$select"), "id,displayName,userPrincipalName");
});
for (const change of [
  { verified: false },
  { reason: " " },
  { keys: [] },
  { id: actor.toUpperCase() },
  { action: "other" },
  { action: "tap", verified: "true" },
]) {
  test("reject " + JSON.stringify(change), () =>
    assert.throws(() => checkAction({ ...valid, ...change }, actor)),
  );
}
test("valid request", () => checkAction(valid, actor));
test("password omitted and unknown methods read only", () => {
  const result = methods(
    ["password", "phone", "unknown"].map((x) => ({
      "@odata.type": "#microsoft.graph." + x + "AuthenticationMethod",
      id: "1",
    })),
  );
  assert.deepEqual(
    result.map((x) => x.path),
    ["phoneMethods/1", null],
  );
});
import { validate, saveSettings, readSettings } from "./settings.js";
const groups = {
  admin: crypto.randomUUID(),
  support: crypto.randomUUID(),
  blocked: crypto.randomUUID(),
};
test("distinct roles", () =>
  assert.throws(() => validate({ ...groups, admin: groups.support })));
test("invalid identifier", () =>
  assert.throws(() => validate({ ...groups, blocked: "*" })));
test("no fallback on unavailable storage", async () =>
  assert.rejects(
    readSettings(
      {
        getEntity: async () => {
          throw new Error("offline");
        },
      },
      {},
    ),
  ));
test("stale config", async () =>
  assert.rejects(
    saveSettings({}, {}, { version: "2" }, { version: "1", groups }),
    { status: 409 },
  ));
test("no self lockout", async () =>
  assert.rejects(
    saveSettings(
      {},
      { actor },
      { version: "2" },
      { version: "2", groups },
      async (path) => ({
        securityEnabled: true,
        id: path.split("?")[0].split("/")[2],
        value: [],
      }),
    ),
    { status: 403 },
  ));
import { access, checkTarget } from "./policy.js";
test("support without logs", () =>
  assert.deepEqual(access(groups, [groups.support]), {
    admin: false,
    operate: true,
  }));
test("admin with logs and operations", () =>
  assert.deepEqual(access(groups, [groups.admin]), {
    admin: true,
    operate: true,
  }));
test("unrelated caller", () =>
  assert.deepEqual(access(groups, []), { admin: false, operate: false }));
const internal = {
  userType: "Member",
  accountEnabled: true,
  userPrincipalName: "test@example.org",
};
test("ordinary account without allow list", () =>
  checkTarget(internal, [], groups));
for (const role of ["support", "admin"])
  test("allow outside exclusion " + role, () =>
    checkTarget(internal, [groups[role]], groups),
  );
test("exclusion wins", () =>
  assert.throws(() =>
    checkTarget(internal, [groups.admin, groups.blocked], groups),
  ));
for (const key of ["blocked"])
  test("deny " + key, () =>
    assert.throws(() => checkTarget(internal, [groups[key]], groups), {
      status: 403,
    }),
  );
for (const change of [
  { accountEnabled: false },
  { userType: "Guest" },
  { creationType: "Invitation" },
])
  test("deny " + JSON.stringify(change), () =>
    assert.throws(() => checkTarget({ ...internal, ...change }, [], groups), {
      status: 403,
    }),
  );
import { checkTap } from "./policy.js";
const existing = [{ type: "temporaryAccessPass", key: "test" }];
test("new TAP", () => checkTap({ replaceKey: null }, [], true));
test("replace only confirmed TAP", () =>
  checkTap({ replaceKey: "test" }, existing, true));
test("no silent replace", () =>
  assert.throws(() => checkTap({ replaceKey: null }, existing, true)));
test("stale TAP", () =>
  assert.throws(() => checkTap({ replaceKey: "old" }, existing, true)));
test("TAP disabled", () =>
  assert.throws(() => checkTap({ replaceKey: null }, [], false)));
test("no combined deletion", () =>
  assert.throws(() => checkTap({ replaceKey: null, keys: ["one"] }, [], true)));
test("QR PIN uses the singleton endpoint without an id",()=>{
 const [row]=methods([{"@odata.type":"#microsoft.graph.qrCodePinAuthenticationMethod",id:"demo"}]);
 assert.equal(row.supported,true);
 assert.equal(row.path,"qrCodePinMethod");
 assert.equal(row.key,"qrCodePin:demo");
});
