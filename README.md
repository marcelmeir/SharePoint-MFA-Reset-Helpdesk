# SharePoint Webpart für First Level Support, um Multifaktor zurückzusetzen

**Deutsch** · [English](README.en.md)

[Deutsches Webpart](web/mfa-support) · [English web part](web/mfa-support-en) · [Azure Function](api)

Beide Pakete haben eigene IDs und können parallel installiert werden. Sie verwenden dieselbe API, dieselben Gruppen und dasselbe Protokoll. Die englische Fassung liegt in `web/mfa-support-en`.

Ein deutschsprachiges SPFx-Webpart für den Service Desk. Eine Azure Function prüft die Berechtigungen bei jedem Aufruf und verwaltet Anmeldemethoden über Microsoft Graph.

- Person über mindestens drei Anfangszeichen suchen, bis zu 30 Treffer anzeigen
- Unterstützte Methoden einzeln oder gesammelt entfernen
- Nach Identitätsprüfung und Begründung einen einmaligen Temporary Access Pass (TAP) ausstellen oder ersetzen
- Als Administrator das Protokoll einsehen und die drei Gruppen konfigurieren

**Vor dem Einsatz** die [Sicherheitshinweise](SECURITY.md) lesen. Das Projekt enthält Platzhalter und ist für eine separate Testumgebung vorbereitet.

## Lokal prüfen

Node.js 22 ab 22.14 und npm verwenden. Die Tests simulieren den TAP-Ablauf ohne echte Benutzerkonten.

```sh
cd api
npm ci
npm test
cd ../web/mfa-support
npm ci
node test-tap.cjs
npm run build
```

## Bereitstellung

1. Supportgruppe und Administrationsgruppe haben Leserechte auf MFAReset. Beide dürfen MFA verwalten, nur die Admin-Gruppe kann zusätzlich das Protokoll im Webpart öffnen und die Gruppen administrieren. Die Website-Bearbeitung benötigt zusätzliche Seitenrechte.
2. Aktive interne Ziele einschließlich Support und Administration sind grundsätzlich zulässig. Selbst-Resets und Mitglieder der Ausschlussgruppe sind gesperrt. Es gibt keine automatische Erkennung privilegierter Konten. Bei fehlender oder pausierter Ausschlussgruppe verweigert die Function den Zugriff auf Methoden.
3. Single-Tenant-App „MFA Support API“ registrieren. Application ID URI auf api:// gefolgt von der Client-ID setzen, api.requestedAccessTokenVersion auf 2. Delegierten Scope access_as_user mit Adminzustimmung veröffentlichen. Die Client-ID des tatsächlich verwendeten SharePoint-Web-Client-Extensibility-Principals im Tenant prüfen. Keine Graph-Administratorrechte an den SPFx-Client vergeben.
4. Azure Function App v4, Node 22, HTTPS, systemseitig zugewiesene Managed Identity und eigenes Storage-Konto bereitstellen. Der Managed Identity mit Adminzustimmung die Graph-Anwendungsrechte User.Read.All, GroupMember.Read.All und UserAuthenticationMethod.ReadWrite.All erteilen. Diese Graph-Schreibberechtigung ist weitreichend. Zugriff auf Deployment, Identität, Konfiguration und Code strikt beschränken.
5. Azure Storage Table MfaAudit anlegen. Der Function Storage Table Data Contributor auf Tabellenebene geben, Leserechte nur der Administration. Keine Storage-Schlüssel an Support geben. Die Anwendung schreibt neue Ereignisse mit UTC-Zeitstempel, Vorgangs-ID, Bediener, Ziel, Begründung, Bestätigung, Methoden-IDs und Ergebnis. Keine TAP-Werte. Kein unveränderliches Archiv. Aufbewahrung festlegen und offene Started-Einträge ohne Ergebnis untersuchen. Suchvorgänge und abgelehnte Zugriffe stehen nicht in der Tabelle. Für diese separate Zugriffsprotokolle ohne Inhalte aktivieren.
6. Neben den normalen Function-Einstellungen folgende Umgebungsvariablen setzen.

| Einstellung | Wert |
|---|---|
| TENANT_ID | Tenant-GUID |
| API_ID | Client-ID der API |
| SPFX_CLIENT_ID | Client-ID des zugelassenen SPFx-Principals |
| ADMIN_GROUP | Entra-Objekt-ID der initialen Administration |
| SUPPORT_GROUP | GUID der Entra-Supportgruppe |
| BLOCKED_GROUP | GUID der Sperrgruppe |
| TABLE_URL | https://kontoname.table.core.windows.net |
| ENABLE_TAP | Standard false. Nur bei passender Entra-Richtlinie auf true setzen |

7. CORS auf den exakten SharePoint-Origin beschränken. Den Inhalt von `api` mit Produktionsabhängigkeiten (npm ci --omit=dev) als Function-Paket bereitstellen. host.json muss im Stamm liegen. Route POST /api/support. Der HTTP-Trigger verwendet keinen Function-Key. Der Code prüft das signierte Bearer-Token samt Tenant, Audience, Client und Scope. Request- und Response-Bodies nie mitschneiden. Vor Produktion Zugriff über Conditional Access absichern und Ratenlimits je Bediener am Gateway vorsehen. Kein integriertes Reset-Limit. Site, API-ID und Function-Endpunkt sind im Build festgelegt. Bei Änderungen MfaWebPart.ts aktualisieren, Paketversion erhöhen und Paket neu bereitstellen. Die delegierte Freigabe access_as_user gilt für den gemeinsamen SPFx-Client. Die Function prüft die Bedienerrollen.

8. In `web/mfa-support/src/webparts/mfa/MfaWebPart.ts` die Null-GUID durch die API-Client-ID ersetzen. Die beiden URLs unter `example.invalid` durch den HTTPS-Endpunkt der Function und die vollständige SharePoint-Website-URL in Kleinbuchstaben ohne abschließenden Schrägstrich ersetzen. Änderungen nur in einer privaten Deployment-Kopie vornehmen.
9. Webpart erneut bauen. `web/mfa-support/sharepoint/solution/mfa-support.sppkg` im App-Katalog aktivieren, die API-Anforderung prüfen und genehmigen. App auf der vorgesehenen Website installieren und das Webpart einer modernen Seite hinzufügen.
10. Mit Testkonten beide Rollen, Selbstsperre, Ausschlussgruppe, Protokoll und Teilfehler prüfen. TAP nur aktivieren, wenn die Entra-Richtlinie Einmalpässe mit 60 Minuten für die vorgesehenen Konten erlaubt. Nach der Erstellung ist der Code 60 Sekunden sichtbar.

## Grenzen

Die Entfernung mehrerer Methoden kann teilweise scheitern. Vor einem erneuten Versuch den Kontostand und das Protokoll prüfen. Insbesondere die Entfernung von QR-Code/PIN ist nicht zuverlässig bestätigt. Gruppenänderungen im Webpart überschreiben die Startwerte in der Tabelle unter Settings/Current.
