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
      notify("Select the code and copy it manually.");
    if (!window.navigator.clipboard) {
      failed();
      return;
    }
    window.navigator.clipboard
      .writeText(issued.code)
      .then(() =>
        notify("Copied. Clear the clipboard after sharing the code."),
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
      <h3 id={title}>Single-use TAP created</h3>
      <strong>{issued.upn}</strong>
      <code dir="ltr" translate="no" data-clarity-mask="true">
        {issued.code}
      </code>
      <p>Single use · Valid for 60 minutes</p>
      <p>
        Share this code only through a verified channel. You cannot view it again after closing this dialog.
      </p>
      <div role="status">{notice}</div>
      <p>
        <b>Code hidden in {remaining} seconds</b>
      </p>
      <Stack horizontal wrap tokens={{ childrenGap: 10 }}>
        <PrimaryButton onClick={copy}>Copy TAP</PrimaryButton>
        <DefaultButton onClick={dismiss}>Close</DefaultButton>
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
              : "No results. Check the spelling or use a shorter prefix.",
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
  const text = reason === "Other" ? note.trim() : reason;
  const tap = rows.filter((r) => r.type === "temporaryAccessPass")[0];
  async function run(u: User, action: string): Promise<void> {
    if (
      action !== "list" &&
      !window.confirm(
        u.userPrincipalName +
          " – " +
          (action === "tap"
            ? (tap
                ? "Replace the existing TAP? This permanently invalidates the previous pass."
                : "Create a single-use TAP valid for 60 minutes?") +
              " Other methods will remain unchanged."
            : "Remove the selected authentication methods (" + keys.length + ")? "),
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
            "No TAP received. Check the status before trying again. Request ID " +
              data.reference,
          );
          return;
        }
        P({ code: data.pass, upn: u.userPrincipalName });
        M("Single-use TAP created. Request ID " + data.reference);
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
            (data.complete ? "Selected methods removed." : "Some methods may still be registered.") +
              " Refresh failed. Search for the account again. Request ID " +
              data.reference,
          );
          return;
        }
        M(
          (data.complete
            ? "Selected methods removed successfully."
            : "Only " +
              data.results.filter((x) => x.ok).length +
              " of " +
              keys.length +
              " removals confirmed. Review the methods again.") +
            " Request ID " +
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
          <h2>SharePoint Web Part for First-Level Support to Reset Multifactor Authentication</h2>
          <p>Manage authentication methods and restore access</p>
        </div>
      </div>
      {admin && (
        <Stack horizontal tokens={{ childrenGap: 8 }}>
          <DefaultButton
            checked={!logs}
            disabled={busy}
            onClick={() => openLogs(false)}
          >
            MFA reset
          </DefaultButton>
          <DefaultButton
            checked={logs}
            disabled={busy}
            onClick={() => {
              clear();
              openLogs(true);
            }}
          >
            Audit log
          </DefaultButton>
        </Stack>
      )}
      {admin && logs ? (
        <Audit send={send} />
      ) : (
        <>
          {busy && <Spinner label="Processing request …" />}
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
                <label htmlFor={inputId}>Find a user</label>
                <div>
                  <input
                    id={inputId}
                    type="search"
                    placeholder="Name, email address or UPN"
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
                    <Icon iconName="Search" aria-hidden="true" /> Search
                  </button>
                </div>
                <small>Enter at least 3 initial characters · Up to 30 results</small>
              </form>
              {searching && <Spinner label="Searching for users …" />}
              {!!users.length && (
                <>
                  <strong role="status">
                    {users.length === 30
                      ? "First 30 results – refine your search if needed"
                      : users.length + " results"}
                  </strong>
                  <div className={styles.results}>
                    {users.map((u) => (
                      <button
                        type="button"
                        key={u.id}
                        onClick={() => {
                          run(u, "list").catch(() =>
                            M("Request failed."),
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
                Find another user
              </DefaultButton>
              <Checkbox
                label="Select all supported methods"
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
                    r.supported ? "" : "Read-only",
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
                label="Reason"
                required
                options={[
                  "Device replacement",
                  "Lost device",
                  "Damaged device",
                  "Other",
                ].map((x) => ({ key: x, text: x }))}
                onChange={(_, o) => A(String(o?.key))}
              />
              {reason === "Other" && (
                <TextField
                  label="Reason (at least 5 characters)"
                  required
                  maxLength={500}
                  onChange={(_, v) => N(v || "")}
                />
              )}
              <Checkbox
                label="I verified the user’s identity according to our policy."
                checked={verified}
                onChange={(_, v) => V(!!v)}
              />
              <small>
                {!eligible && (
                  <strong>TAP issuance is disabled. </strong>
                )}
                The single-use TAP is valid for 60 minutes.{" "}
                {tap ? "Replacing a TAP invalidates the previous pass. " : ""}The selection above applies only to “Remove selected”.
                {disabled
                  ? " Both actions require a reason and identity verification."
                  : ""}
              </small>
              <Stack horizontal wrap tokens={{ childrenGap: 10 }}>
                <PrimaryButton
                  disabled={disabled || !keys.length}
                  onClick={() => {
                    run(user, "delete").catch(() =>
                      M("Request failed."),
                    );
                  }}
                >
                  Remove selected ({keys.length})
                </PrimaryButton>
                <PrimaryButton
                  disabled={disabled || !eligible}
                  onClick={() => {
                    run(user, "tap").catch(() =>
                      M("TAP request failed."),
                    );
                  }}
                >
                  {tap ? "Replace single-use TAP" : "Create single-use TAP"}
                </PrimaryButton>
              </Stack>
            </>
          )}
        </>
      )}
    </Stack>
  );
}
