import Audit from "./Audit";
import * as React from "react";
import {
  Icon,
  Stack,
  TextField,
  Checkbox,
  PrimaryButton,
  DefaultButton,
  Dropdown,
  Spinner,
  MessageBar,
} from "@fluentui/react";
import styles from "./Search.module.scss";
interface User {
  id: string;
  displayName: string;
  userPrincipalName: string;
}
interface Method {
  key: string;
  type: string;
  label: string;
  supported: boolean;
}
interface Result {
  users: User[];
  methods: Method[];
  tapEligible?: boolean;
  upn: string;
  complete: boolean;
  pass: string;
  reference: string;
  results: { ok: boolean }[];
}
interface IssuedPass {
  code: string;
  upn: string;
}
function PassDialog({
  issued,
  dismiss,
}: {
  issued: IssuedPass;
  dismiss: () => void;
}): React.ReactElement {
  const dialog = React.useRef<HTMLDialogElement>(null);
  const [remaining, tick] = React.useState(60);
  const [notice, notify] = React.useState("");
  const title = React.useId();
  React.useLayoutEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (typeof el.showModal === "function") el.showModal();
    else el.setAttribute("open", "");
    const end = Date.now() + 60000;
    const update = (): void => {
      const seconds = Math.ceil((end - Date.now()) / 1000);
      if (seconds <= 0) dismiss();
      else tick(seconds);
    };
    const timer = window.setInterval(update, 1000);
    document.addEventListener("visibilitychange", update);
    window.addEventListener("pagehide", dismiss);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
      window.removeEventListener("pagehide", dismiss);
      if (el.open && typeof el.close === "function") el.close();
    };
  }, [dismiss]);
  function copy(): void {
    const failed = (): void =>
      notify("Bitte den Code markieren und manuell kopieren.");
    if (!window.navigator.clipboard) {
      failed();
      return;
    }
    window.navigator.clipboard
      .writeText(issued.code)
      .then(() =>
        notify("Kopiert. Nach der Übergabe die Zwischenablage leeren."),
      )
      .catch(failed);
  }
  return (
    <dialog
      ref={dialog}
      className={styles.passDialog}
      aria-labelledby={title}
      onCancel={dismiss}
    >
      <h3 id={title}>Einmal-TAP erstellt</h3>
      <strong>{issued.upn}</strong>
      <code dir="ltr" translate="no" data-clarity-mask="true">
        {issued.code}
      </code>
      <p>Einmal verwendbar · 60 Minuten gültig</p>
      <p>
        Gib den Code nur über einen verifizierten Kanal weiter. Nach dem
        Schließen lässt er sich nicht erneut anzeigen.
      </p>
      <div role="status">{notice}</div>
      <p>
        <b>Anzeige endet in {remaining} Sekunden</b>
      </p>
      <Stack horizontal wrap tokens={{ childrenGap: 10 }}>
        <PrimaryButton onClick={copy}>TAP kopieren</PrimaryButton>
        <DefaultButton onClick={dismiss}>Schließen</DefaultButton>
      </Stack>
    </dialog>
  );
}
export default function Support({
  send,
}: {
  send: (body: object) => Promise<object>;
}): React.ReactElement {
  const [eligible, setEligible] = React.useState(false);
  const [admin, setAdmin] = React.useState(false);
  const [logs, openLogs] = React.useState(false);
  React.useEffect(() => {
    let current = true;
    send({ action: "permissions" })
      .then((v) => {
        if (current) setAdmin((v as { admin: boolean }).admin === true);
      })
      .catch(() => {
        if (current) setAdmin(false);
      });
    return () => {
      current = false;
    };
  }, [send]);
  const inputId = React.useId();
  const [q, Q] = React.useState(""),
    [users, U] = React.useState<User[]>([]),
    [user, S] = React.useState<User>(),
    [rows, R] = React.useState<Method[]>([]),
    [keys, K] = React.useState<string[]>([]);
  const [reason, A] = React.useState(""),
    [note, N] = React.useState(""),
    [verified, V] = React.useState(false),
    [busy, B] = React.useState(false),
    [msg, M] = React.useState(""),
    [pass, P] = React.useState<IssuedPass>();
  const [searching, setSearching] = React.useState(false);
  const revision = React.useRef(0);
  const timer = React.useRef<number>();
  const search = React.useCallback(
    (value: string): void => {
      window.clearTimeout(timer.current);
      const term = value.trim();
      if (term.length < 3) return;
      const id = ++revision.current;
      setSearching(true);
      U([]);
      M("");
      send({ action: "search", q: term })
        .then((value) => {
          if (id !== revision.current) return;
          setSearching(false);
          const found = (value as Result).users;
          U(found);
          M(
            found.length
              ? ""
              : "Keine Treffer. Prüfe die Schreibweise oder suche mit einem kürzeren Präfix.",
          );
        })
        .catch((e) => {
          if (id === revision.current) {
            setSearching(false);
            M(e.message);
          }
        });
    },
    [send],
  );
  React.useEffect(
    () => () => {
      revision.current++;
      window.clearTimeout(timer.current);
    },
    [],
  );
  const dismiss = React.useCallback(() => P(undefined), []);
  function clear(): void {
    revision.current++;
    window.clearTimeout(timer.current);
    setSearching(false);
    S(undefined);
    U([]);
    R([]);
    K([]);
    V(false);
    A("");
    N("");
    M("");
    P(undefined);
    Q("");
  }
  const text = reason === "Sonstiges" ? note.trim() : reason;
  const tap = rows.filter((r) => r.type === "temporaryAccessPass")[0];
  async function run(u: User, action: string): Promise<void> {
    if (
      action !== "list" &&
      !window.confirm(
        u.userPrincipalName +
          " – " +
          (action === "tap"
            ? (tap
                ? "Bestehenden TAP unwiderruflich ersetzen? Der bisherige Pass wird ungültig."
                : "Einmal-TAP für 60 Minuten erstellen?") +
              " Andere Methoden werden nicht gelöscht."
            : keys.length + " Anmeldemethode(n) entfernen?"),
      )
    )
      return;
    clear();
    B(true);
    try {
      const data = (await send({
        action,
        id: u.id,
        upn: u.userPrincipalName,
        keys: action === "tap" ? [] : keys,
        replaceKey: action === "tap" && tap ? tap.key : null,
        reason: text,
        verified,
      })) as Result;
      if (action === "list") {
        S({ ...u, userPrincipalName: data.upn });
        R(data.methods);
        setEligible(data.tapEligible === true);
      } else if (action === "tap") {
        if (typeof data.pass !== "string" || !data.pass.trim()) {
          M(
            "Kein TAP empfangen. Vor einem neuen Versuch den Status prüfen. Vorgang " +
              data.reference,
          );
          return;
        }
        P({ code: data.pass, upn: u.userPrincipalName });
        M("Einmal-TAP erstellt. Vorgang " + data.reference);
      } else {
        try {
          const updated = (await send({ action: "list", id: u.id })) as Result;
          S({ ...u, userPrincipalName: updated.upn });
          R(updated.methods);
          setEligible(updated.tapEligible === true);
          if (updated.upn === u.userPrincipalName) {
            A(reason);
            N(note);
            V(verified);
          }
        } catch {
          M(
            (data.complete ? "Auswahl entfernt." : "Löschung unvollständig.") +
              " Aktualisierung fehlgeschlagen. Konto erneut suchen. Vorgang " +
              data.reference,
          );
          return;
        }
        M(
          (data.complete
            ? "Auswahl erfolgreich entfernt."
            : "Nur " +
              data.results.filter((x) => x.ok).length +
              " von " +
              keys.length +
              " Löschungen bestätigt. Methoden erneut prüfen.") +
            " Vorgang " +
            data.reference,
        );
      }
    } catch (e) {
      M((e as Error).message);
    } finally {
      B(false);
    }
  }
  const all = rows.filter((r) => r.supported).map((r) => r.key);
  const disabled = !verified || text.length < 5;
  return (
    <Stack tokens={{ childrenGap: 14 }} className={styles.panel}>
      <div className={styles.hero}>
        <Icon iconName="Shield" aria-hidden="true" />
        <div>
          <h2>SharePoint Webpart für First Level Support, um Multifaktor zurückzusetzen</h2>
          <p>Anmeldemethoden verwalten und Zugänge wiederherstellen</p>
        </div>
      </div>
      {admin && (
        <Stack horizontal tokens={{ childrenGap: 8 }}>
          <DefaultButton
            checked={!logs}
            disabled={busy}
            onClick={() => openLogs(false)}
          >
            MFA-Reset
          </DefaultButton>
          <DefaultButton
            checked={logs}
            disabled={busy}
            onClick={() => {
              clear();
              openLogs(true);
            }}
          >
            Protokoll
          </DefaultButton>
        </Stack>
      )}
      {admin && logs ? (
        <Audit send={send} />
      ) : (
        <>
          {busy && <Spinner label="Anfrage wird verarbeitet …" />}
          {msg && <MessageBar>{msg}</MessageBar>}
          {pass && <PassDialog issued={pass} dismiss={dismiss} />}
          {!user && !busy && !pass && (
            <>
              <form
                className={styles.search}
                role="search"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!searching) search(q);
                }}
              >
                <label htmlFor={inputId}>Person suchen</label>
                <div>
                  <input
                    id={inputId}
                    type="search"
                    placeholder="Name, E-Mail-Adresse oder UPN"
                    maxLength={100}
                    value={q}
                    autoComplete="off"
                    onChange={(e) => {
                      const value = e.currentTarget.value;
                      clear();
                      Q(value);
                      if (value.trim().length >= 3)
                        timer.current = window.setTimeout(
                          () => search(value),
                          400,
                        );
                    }}
                  />
                  <button
                    type="submit"
                    disabled={q.trim().length < 3 || searching}
                  >
                    <Icon iconName="Search" aria-hidden="true" /> Suchen
                  </button>
                </div>
                <small>Mindestens 3 Anfangszeichen · Bis zu 30 Treffer</small>
              </form>
              {searching && <Spinner label="Personen werden gesucht …" />}
              {!!users.length && (
                <>
                  <strong role="status">
                    {users.length === 30
                      ? "Erste 30 Treffer – Suche bei Bedarf verfeinern"
                      : users.length + " Treffer"}
                  </strong>
                  <div className={styles.results}>
                    {users.map((u) => (
                      <button
                        type="button"
                        key={u.id}
                        onClick={() => {
                          run(u, "list").catch(() =>
                            M("Anfrage fehlgeschlagen."),
                          );
                        }}
                      >
                        <b aria-hidden="true">
                          {(u.displayName || u.userPrincipalName)
                            .split(/\s+/)
                            .slice(0, 2)
                            .map((x) => x.charAt(0))
                            .join("")
                            .toUpperCase()}
                        </b>
                        <span>
                          <strong>{u.displayName}</strong>
                          <small>{u.userPrincipalName}</small>
                        </span>
                        <Icon iconName="ChevronRight" aria-hidden="true" />
                      </button>
                    ))}
                  </div>
                </>
              )}
            </>
          )}
          {user && (
            <>
              <strong>
                {user.displayName} · {user.userPrincipalName}
              </strong>
              <DefaultButton onClick={clear}>
                Andere Person suchen
              </DefaultButton>
              <Checkbox
                label="Alle unterstützten Methoden auswählen"
                disabled={!all.length}
                checked={!!all.length && keys.length === all.length}
                onChange={(_, v) => K(v ? all : [])}
              />
              {rows.map((r) => (
                <Checkbox
                  key={r.key}
                  disabled={!r.supported}
                  label={[
                    r.type,
                    r.label,
                    r.key.slice(-6),
                    r.supported ? "" : "Nur Anzeige",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                  checked={keys.indexOf(r.key) >= 0}
                  onChange={(_, v) =>
                    K(v ? keys.concat(r.key) : keys.filter((k) => k !== r.key))
                  }
                />
              ))}
              <Dropdown
                label="Grund"
                required
                options={[
                  "Gerätewechsel",
                  "Geräteverlust",
                  "Defektes Gerät",
                  "Sonstiges",
                ].map((x) => ({ key: x, text: x }))}
                onChange={(_, o) => A(String(o?.key))}
              />
              {reason === "Sonstiges" && (
                <TextField
                  label="Begründung (mindestens 5 Zeichen)"
                  required
                  maxLength={500}
                  onChange={(_, v) => N(v || "")}
                />
              )}
              <Checkbox
                label="Ich habe die Identität gemäß unserer Richtlinie geprüft."
                checked={verified}
                onChange={(_, v) => V(!!v)}
              />
              <small>
                {!eligible && (
                  <strong>Die TAP-Ausstellung ist deaktiviert. </strong>
                )}
                Der Einmal-TAP gilt 60 Minuten.{" "}
                {tap ? "Beim Ersetzen wird der alte Pass ungültig. " : ""}Die
                Auswahl oben gilt nur für „Auswahl entfernen“.
                {disabled
                  ? " Für beide Aktionen Grund angeben und Identität bestätigen."
                  : ""}
              </small>
              <Stack horizontal wrap tokens={{ childrenGap: 10 }}>
                <PrimaryButton
                  disabled={disabled || !keys.length}
                  onClick={() => {
                    run(user, "delete").catch(() =>
                      M("Anfrage fehlgeschlagen."),
                    );
                  }}
                >
                  Auswahl entfernen ({keys.length})
                </PrimaryButton>
                <PrimaryButton
                  disabled={disabled || !eligible}
                  onClick={() => {
                    run(user, "tap").catch(() =>
                      M("TAP-Anfrage fehlgeschlagen."),
                    );
                  }}
                >
                  {tap ? "Einmal-TAP ersetzen" : "Einmal-TAP erstellen"}
                </PrimaryButton>
              </Stack>
            </>
          )}
        </>
      )}
    </Stack>
  );
}
