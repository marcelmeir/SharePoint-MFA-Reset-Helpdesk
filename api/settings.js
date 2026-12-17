import { requireThat, uuid } from "./policy.js";
export const fields = ["support", "blocked", "admin"];
export function validate(groups) {
  requireThat(
    fields.every((k) => uuid(groups[k])),
    400,
  );
  requireThat(
    new Set(fields.map((k) => groups[k].toLowerCase())).size === fields.length,
    400,
  );
  return Object.fromEntries(fields.map((k) => [k, groups[k].toLowerCase()]));
}
export async function readSettings(table, env) {
  try {
    const row = await table.getEntity("Settings", "Current");
    return { groups: validate(JSON.parse(row.groups)), version: row.etag };
  } catch (e) {
    if (e.statusCode !== 404 || e.code === "TableNotFound") throw e;
    return {
      version: "initial",
      groups: validate({
        support: env.SUPPORT_GROUP,
        blocked: env.BLOCKED_GROUP,
        admin: env.ADMIN_GROUP,
      }),
    };
  }
}
export async function saveSettings(table, actor, current, b, g) {
  requireThat(b.version === current.version, 409);
  const groups = validate(
    Object.fromEntries(fields.map((k) => [k, b.groups?.[k]])),
  );
  await Promise.all(
    fields.map(async (k) => {
      const group = await g(
        "/groups/" + groups[k] + "?$select=id,securityEnabled",
      );
      requireThat(group.securityEnabled && group.id === groups[k], 400);
    }),
  );
  const member = await g(
    "/users/" + actor.actor + "/checkMemberGroups",
    "POST",
    { groupIds: [groups.admin] },
  );
  requireThat(member.value.includes(groups.admin), 403);
  const record = {
    partitionKey: "Settings",
    rowKey: "Current",
    ...actor,
    groups: JSON.stringify(groups),
  };
  const history = {
    ...record,
    rowKey: "Change-" + crypto.randomUUID(),
    previous: JSON.stringify(current.groups),
  };
  try {
    await table.submitTransaction([
      current.version === "initial"
        ? ["create", record]
        : ["update", record, "Replace", { etag: current.version }],
      ["create", history],
    ]);
  } catch (e) {
    if ([409, 412].includes(e.statusCode)) requireThat(false, 409);
    throw e;
  }
}
