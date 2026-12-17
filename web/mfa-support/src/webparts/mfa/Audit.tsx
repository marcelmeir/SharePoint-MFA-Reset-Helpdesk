import * as React from "react";
import {
  DefaultButton,
  TextField,
  Stack,
  Spinner,
  MessageBar,
} from "@fluentui/react";
interface Entry {
  rowKey: string;
  timestamp: string;
  operator: string;
  upn: string;
  action: string;
  state: string;
  reason: string;
}
const states: Record<string, string> = {
  Started: "Begonnen",
  Completed: "Erfolgreich",
  Incomplete: "Unvollständig",
  Unconfirmed: "Nicht bestätigt",
  Created: "Erstellt",
};
export default function Audit({
  send,
}: {
  send: (body: object) => Promise<object>;
}): React.ReactElement {
  const [day, date] = React.useState(new Date().toISOString().slice(0, 10));
  const [entries, set] = React.useState<Entry[]>([]);
  const [notice, report] = React.useState("");
  const [loading, wait] = React.useState(false);
  const [refresh, update] = React.useState(0);
  React.useEffect(() => {
    let current = true;
    set([]);
    report("");
    if (!day) {
      wait(false);
      return;
    }
    wait(true);
    send({ action: "logs", day })
      .then((value) => {
        if (!current) return;
        const data = value as { logs: Entry[]; limited: boolean };
        set(data.logs);
        wait(false);
        report(
          data.limited
            ? "Auszug mit 500 Ereignissen"
            : data.logs.length
              ? ""
              : "Keine Ereignisse für diesen Tag.",
        );
      })
      .catch((e) => {
        if (current) {
          wait(false);
          report(e.message);
        }
      });
    return () => {
      current = false;
    };
  }, [day, refresh, send]);
  return (
    <Stack tokens={{ childrenGap: 12 }}>
      <Stack horizontal wrap verticalAlign="end" tokens={{ childrenGap: 10 }}>
        <TextField
          type="date"
          label="Protokolltag (UTC)"
          value={day}
          onChange={(_, v) => date(v || "")}
        />
        <DefaultButton
          disabled={loading || !day}
          onClick={() => update(refresh + 1)}
        >
          Aktualisieren
        </DefaultButton>
      </Stack>
      {loading && <Spinner label="Protokoll wird geladen …" />}
      {notice && <MessageBar>{notice}</MessageBar>}
      {!!entries.length && (
        <div style={{ overflowX: "auto", maxHeight: 510 }}>
          <table
            style={{
              width: "100%",
              textAlign: "left",
              minWidth: 650,
              borderSpacing: "12px",
            }}
          >
            <thead>
              <tr>
                <th>Zeit (UTC)</th>
                <th>Ausgeführt von</th>
                <th>Zielkonto</th>
                <th>Aktion und Status</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => (
                <tr key={e.rowKey}>
                  <td>{new Date(e.timestamp).toISOString().slice(11, 19)}</td>
                  <td>{e.operator}</td>
                  <td>{e.upn}</td>
                  <td>
                    <strong>
                      {e.action === "tap" ? "TAP" : "MFA-Reset"} ·{" "}
                      {states[e.state] || e.state}
                    </strong>
                    <details>
                      <summary>Details</summary>
                      {e.reason}
                      <br />
                      {e.rowKey.slice(0, 36)}
                    </details>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Stack>
  );
}
