import * as React from "react";
import {
  Stack,
  TextField,
  PrimaryButton,
  DefaultButton,
  MessageBar,
} from "@fluentui/react";
const labels: Record<string, string> = {
  support: "First Level",
  blocked: "Gesperrte Zielkonten",
  admin: "Administration und Protokolle",
};
interface Config {
  version: string;
  groups: Record<string, string>;
  names: Record<string, string>;
}
export default function Settings({
  send,
}: {
  send: (body: object) => Promise<object>;
}): React.ReactElement {
  const [data, set] = React.useState<Config>();
  const [entries, edit] = React.useState<Record<string, string>>({});
  const [msg, report] = React.useState("");
  const [busy, wait] = React.useState(false);
  const load = React.useCallback(
    (action: string, body: object = {}) => {
      wait(true);
      report("");

      send({ action, ...body })
        .then((value) => {
          const config = value as Config;
          set(config);
          edit(config.groups);
          if (action === "configure") report("Gruppen gespeichert.");
        })
        .catch((e) => report(e.message))
        .then(() => wait(false))
        .catch(() => wait(false));
    },
    [send],
  );
  React.useEffect(() => {
    load("settings");
  }, [load]);
  const keys = Object.keys(labels);
  const valid =
    keys.every((k) =>
      /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(entries[k]),
    ) &&
    keys.every((k, i) =>
      keys.slice(0, i).every((x) => entries[x] !== entries[k]),
    );
  return (
    <Stack tokens={{ childrenGap: 12 }}>
      <strong>Entra-Sicherheitsgruppen</strong>
      <span>
        Je Rolle eine eigene Objekt-ID eintragen. Nur die aktive Admin-Gruppe
        kann Änderungen übernehmen.
      </span>
      {data &&
        keys.map((k) => (
          <TextField
            key={k}
            label={labels[k]}
            value={entries[k]}
            description={
              entries[k] === data.groups[k]
                ? data.names[k] || "Name nicht verfügbar"
                : "Neue ID – Prüfung beim Speichern"
            }
            disabled={busy}
            onChange={(_, v) =>
              edit({ ...entries, [k]: (v || "").trim().toLowerCase() })
            }
          />
        ))}
      {data && (
        <>
          <small>
            Änderungen gelten sofort für das gesamte Backend. SharePoint-Zugriff
            und direkte Azure-Rechte separat pflegen.
          </small>
          <PrimaryButton
            disabled={
              busy || !valid || keys.every((k) => entries[k] === data.groups[k])
            }
            onClick={() => {
              if (
                window.confirm(
                  "Gruppen für MFA Support sofort ändern? Auch unveröffentlichte Änderungen gelten direkt.",
                )
              )
                load("configure", { groups: entries, version: data.version });
            }}
          >
            Gruppen übernehmen
          </PrimaryButton>
        </>
      )}
      <DefaultButton disabled={busy} onClick={() => load("settings")}>
        Neu laden
      </DefaultButton>
      {busy && <span>Bitte warten …</span>}
      {msg && <MessageBar>{msg}</MessageBar>}
    </Stack>
  );
}
