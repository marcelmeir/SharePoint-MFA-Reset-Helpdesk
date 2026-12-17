export function requireThat(ok, status = 400) {
  if (!ok) throw Object.assign(new Error("Rejected"), { status });
}
export const uuid = (x) =>
  typeof x === "string" &&
  /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(x);
export function query(q) {
  requireThat(typeof q === "string" && q.trim().length >= 3 && q.length <= 100);
  const prefix = q.trim().replaceAll("'", "''");
  const filter = ["displayName", "surname", "mail", "userPrincipalName"]
    .map((k) => "startsWith(" + k + ",'" + prefix + "')")
    .join(" or ");
  return (
    "/users?" +
    new URLSearchParams({
      $filter:
        "userType eq 'Member' and accountEnabled eq true and (" + filter + ")",
      $select: "id,displayName,userPrincipalName",
      $top: 30,
    })
  );
}
export function checkAction(b, actor) {
  requireThat(uuid(b.id) && actor.toLowerCase() !== b.id.toLowerCase(), 403);
  requireThat(["list", "tap", "delete"].includes(b.action));
  if (b.action === "list") return;
  requireThat(
    b.verified === true &&
      typeof b.reason === "string" &&
      b.reason.trim().length >= 5 &&
      b.reason.length <= 500,
  );
  if (b.action === "delete")
    requireThat(
      Array.isArray(b.keys) &&
        b.keys.length > 0 &&
        b.keys.length <= 50 &&
        new Set(b.keys).size === b.keys.length,
    );
}
const paths = {
  microsoftAuthenticator: "microsoftAuthenticatorMethods",
  phone: "phoneMethods",
  softwareOath: "softwareOathMethods",
  fido2: "fido2Methods",
  windowsHelloForBusiness: "windowsHelloForBusinessMethods",
  temporaryAccessPass: "temporaryAccessPassMethods",
};
export function methods(rows) {
  return rows
    .filter(
      (r) =>
        r["@odata.type"] !== "#microsoft.graph.passwordAuthenticationMethod",
    )
    .map((r) => {
      const type = r["@odata.type"]
        .replace(/^#microsoft.graph\./, "")
        .replace(/AuthenticationMethod$/, "");
      const path = Object.hasOwn(paths, type) ? paths[type] : null;
      return {
        type,
        key: type + ":" + r.id,
        label: r.displayName || r.phoneType || r.deviceTag || "",
        supported: type === "qrCodePin" || !!path,
        path:
          type === "qrCodePin"
            ? "qrCodePinMethod"
            : path && path + "/" + encodeURIComponent(r.id),
      };
    })
    .sort(
      (a, b) =>
        Number(b.label === "alternateMobile") -
        Number(a.label === "alternateMobile"),
    );
}
export function access(groups, memberships) {
  const admin = memberships.includes(groups.admin);
  return { admin, operate: admin || memberships.includes(groups.support) };
}
export function checkTarget(user, memberships, cfg) {
  requireThat(
    user.userType === "Member" &&
      user.accountEnabled === true &&
      !user.creationType &&
      !user.userPrincipalName.includes("#EXT#") &&
      !memberships.includes(cfg.blocked),
    403,
  );
}
export function checkTap(b, rows, enabled) {
  requireThat(enabled, 403);
  const existing = rows.filter((r) => r.type === "temporaryAccessPass");
  requireThat(
    existing.length <= 1 && b.replaceKey === (existing[0]?.key ?? null),
    409,
  );
  requireThat(!b.keys?.length, 400);
}
