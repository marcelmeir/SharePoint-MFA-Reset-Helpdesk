import { readSettings, saveSettings } from "./settings.js";
import { app } from "@azure/functions";
import { ManagedIdentityCredential } from "@azure/identity";
import { TableClient } from "@azure/data-tables";
import { createRemoteJWKSet, jwtVerify } from "jose";
import {
  query,
  checkAction,
  methods,
  requireThat,
  uuid,
  access,
  checkTarget,
  checkTap,
} from "./policy.js";
const env = process.env,
  issuer = "https://login.microsoftonline.com/" + env.TENANT_ID + "/v2.0";
const keys = createRemoteJWKSet(
  new URL(issuer.replace("/v2.0", "/discovery/v2.0/keys")),
);
const credential = new ManagedIdentityCredential();
const graph = "https://graph.microsoft.com";
async function call(url, method = "GET", body) {
  const token = await credential.getToken(new URL(url).origin + "/.default");
  const r = await fetch(url, {
    method,
    signal: AbortSignal.timeout(12000),
    headers: {
      Authorization: "Bearer " + token.token,
      Accept: url.startsWith(graph)
        ? "application/json"
        : "application/json;odata=nometadata",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (
    !r.ok &&
    (method === "DELETE" ||
      (method === "POST" && url.endsWith("/temporaryAccessPassMethods")))
  ) {
    const err = (await r.json().catch(() => ({})))?.error;
    const message = String(err?.message || "");
    const category =
      /default method|default authentication|primary method/i.test(message)
        ? "DefaultMethod"
        : /not found|does not exist/i.test(message)
          ? "NotFound"
          : /lifetime|duration|minutes/i.test(message)
            ? "Lifetime"
            : /policy|not enabled|not allowed|not eligible/i.test(message)
              ? "Policy"
              : /permission|privilege|unauthorized/i.test(message)
                ? "Permission"
                : "Other";
    const code = /^[a-zA-Z0-9._-]{1,80}$/.test(err?.code || "")
      ? err.code
      : "GraphError";
    throw Object.assign(new Error("Method change rejected"), {
      status: r.status === 429 ? 429 : 502,
      diagnostic: JSON.stringify({
        http: r.status,
        code,
        category,
        requestId: r.headers.get("request-id"),
      }),
    });
  }
  requireThat(r.ok, r.status === 429 ? 429 : 502);
  return r.status === 204 ? {} : r.json();
}
const g = (path, ...args) => call(graph + "/v1.0" + path, ...args);
async function authorize(req) {
  const { payload: p } = await jwtVerify(
    (req.headers.get("authorization") || "").replace(/^Bearer /i, ""),
    keys,
    {
      issuer,
      audience: env.API_ID,
      algorithms: ["RS256"],
      requiredClaims: ["exp"],
    },
  );
  requireThat(
    uuid(env.API_ID) &&
      uuid(env.TENANT_ID) &&
      p.tid === env.TENANT_ID &&
      uuid(p.oid) &&
      uuid(env.SPFX_CLIENT_ID) &&
      p.azp === env.SPFX_CLIENT_ID &&
      p.scp?.split(" ").includes("access_as_user"),
    403,
  );
  const u = await g(
    "/users/" +
      p.oid +
      "?$select=userPrincipalName,userType,accountEnabled,creationType",
  );
  requireThat(
    u.accountEnabled &&
      u.userType === "Member" &&
      !u.creationType &&
      !u.userPrincipalName.includes("#EXT#"),
    403,
  );
  return { actor: p.oid, operator: u.userPrincipalName };
}
async function handle(req) {
  const id = crypto.randomUUID();
  let audit, base;
  const reply = (status, data) => ({
    status,
    headers: { "Cache-Control": "no-store" },
    jsonBody: { ...data, reference: id },
  });
  try {
    const actor = await authorize(req);
    const b = await req.json();
    const table = new TableClient(env.TABLE_URL, "MfaAudit", credential);
    const current = await readSettings(table, env);
    const cfg = current.groups;
    const membership = await g(
      "/users/" + actor.actor + "/checkMemberGroups",
      "POST",
      { groupIds: [cfg.support, cfg.admin] },
    );
    const rights = access(cfg, membership.value);
    requireThat(rights.operate, 403);
    if (b.action === "permissions") return reply(200, { admin: rights.admin });
    if (["settings", "configure", "logs"].includes(b.action)) {
      requireThat(rights.admin, 403);
      if (b.action === "logs") {
        requireThat(/^\d{4}-\d{2}-\d{2}$/.test(b.day), 400);
        const logs = [];
        for await (const row of table.listEntities({
          queryOptions: { filter: "PartitionKey eq '" + b.day + "'" },
        })) {
          const { timestamp, operator, upn, action, reason, state, rowKey } =
            row;
          logs.push({
            timestamp,
            operator,
            upn,
            action,
            reason,
            state,
            rowKey,
          });
          if (logs.length === 501) break;
        }
        return reply(200, {
          logs: logs
            .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))
            .slice(0, 500),
          limited: logs.length > 500,
        });
      }
      if (b.action === "configure")
        await saveSettings(table, actor, current, b, g);
      const state =
        b.action === "settings" ? current : await readSettings(table, env);
      const names = {};
      await Promise.all(
        Object.entries(state.groups).map(async ([k, id]) => {
          try {
            names[k] = (
              await g("/groups/" + id + "?$select=displayName")
            ).displayName;
          } catch {
            names[k] = "Name nicht verfügbar";
          }
        }),
      );
      return reply(200, { ...state, names });
    }

    if (b.action === "search")
      return reply(200, { users: (await g(query(b.q))).value });
    checkAction(b, actor.actor);
    const root = "/users/" + b.id;

    const [u, groups, exclusion] = await Promise.all([
      g(
        root +
          "?$select=userType,accountEnabled,userPrincipalName,creationType",
      ),
      g(root + "/checkMemberGroups", "POST", {
        groupIds: [cfg.blocked],
      }),
      g(
        "/groups/" +
          cfg.blocked +
          "?$select=id,securityEnabled,groupTypes,membershipRuleProcessingState",
      ),
    ]);
    requireThat(
      exclusion.id === cfg.blocked &&
        exclusion.securityEnabled &&
        (!exclusion.groupTypes.includes("DynamicMembership") ||
          exclusion.membershipRuleProcessingState === "On"),
      503,
    );
    checkTarget(u, groups.value, cfg);
    const tapEligible = env.ENABLE_TAP === "true";
    const path = root + "/authentication/";
    const raw = await g(path + "methods");
    requireThat(!raw["@odata.nextLink"], 409);
    const rows = methods(raw.value);
    if (b.action === "list")
      return reply(200, {
        upn: u.userPrincipalName,
        tapEligible,
        methods: rows.map(({ path, ...r }) => r),
      });
    requireThat(b.upn === u.userPrincipalName, 409);
    const selected =
      b.action === "delete"
        ? rows.filter((r) => r.supported && b.keys.includes(r.key))
        : [];
    if (b.action === "delete")
      requireThat(selected.length === b.keys.length, 409);
    else checkTap(b, rows, env.ENABLE_TAP === "true");

    base = {
      partitionKey: new Date().toISOString().slice(0, 10),
      ...actor,
      target: b.id,
      upn: u.userPrincipalName,
      action: b.action,
      reason: b.reason,
      verified: true,
      requested: JSON.stringify(
        b.action === "tap" && b.replaceKey
          ? [b.replaceKey]
          : selected.map((r) => r.key),
      ),
    };
    audit = (state, details = "") =>
      table.createEntity({ ...base, rowKey: id + "-" + state, state, details });
    await audit("Started");
    if (b.action === "tap") {
      const pass = await g(path + "temporaryAccessPassMethods", "POST", {
        lifetimeInMinutes: 60,
        isUsableOnce: true,
      });
      requireThat(pass.temporaryAccessPass, 502);
      await audit("Created");
      return reply(200, { pass: pass.temporaryAccessPass });
    }
    const results = [];
    for (const r of selected) {
      try {
        await g(path + r.path, "DELETE");
        results.push({ key: r.key, ok: true });
      } catch (e) {
        results.push({
          key: r.key,
          ok: false,
          diagnostic: e.diagnostic ? JSON.parse(e.diagnostic) : undefined,
        });
        if (e.status !== 502) break;
      }
    }
    const complete =
      results.length === selected.length && results.every((r) => r.ok);
    await audit(complete ? "Completed" : "Incomplete", JSON.stringify(results));
    return reply(200, { complete, results });
  } catch (e) {
    if (audit) await audit("Unconfirmed", e.diagnostic || "").catch(() => {});
    return reply(
      e.code?.startsWith?.("ERR_J")
        ? 401
        : [400, 403, 409, 429, 502, 503].includes(e.status)
          ? e.status
          : 503,
      e.diagnostic && JSON.parse(e.diagnostic).http === 400
        ? { issue: "tapPolicy" }
        : {},
    );
  }
}
app.http("support", {
  methods: ["POST"],
  authLevel: "anonymous",
  handler: handle,
});
