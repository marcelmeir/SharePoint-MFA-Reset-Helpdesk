# SharePoint Web Part for First-Level Support to Reset Multifactor Authentication

[Deutsch](README.md) · **English**

[English web part](web/mfa-support-en) · [Deutsches Webpart](web/mfa-support) · [Azure Function](api)

The two packages have distinct IDs and can be installed side by side. They share the same API, group settings and audit log. The German version is in `web/mfa-support`.

This SharePoint Framework (SPFx) web part lets service desk staff manage authentication methods. An Azure Function checks permissions on every request and calls Microsoft Graph.

- Search by entering at least three initial characters and view up to 30 matches.
- Remove supported authentication methods individually or in bulk.
- Verify the user’s identity and provide a reason to issue or replace a single-use Temporary Access Pass (TAP).
- As an administrator, review the audit log and configure the three groups.

**Before deploying**, read the [security notes](SECURITY.en.md). The project uses placeholders and is intended for a separate test environment.

## Local checks

Use Node.js 22.14 or later in the 22.x series and npm. The tests simulate the TAP workflow without real accounts.

```sh
cd api
npm ci
npm test
cd ../web/mfa-support-en
npm ci
node test-tap.cjs
npm run build
```

## Deployment

1. Grant the support and administrator groups read access to the MFAReset site. Both can manage MFA. Only administrators can view the audit log and configure groups. Editing a page requires additional SharePoint permissions.
2. All active internal accounts are eligible by default, including support and administrator accounts. Operators cannot reset their own accounts or accounts in the exclusion group. Privileged accounts are not automatically detected. The Function blocks access to methods if the exclusion group is missing or its dynamic membership processing is paused.
3. Register a single-tenant app named **MFA Support API**. Set its application ID URI to `api://` followed by the client ID. Set `api.requestedAccessTokenVersion` to 2. Expose the delegated scope `access_as_user` with administrator consent. Verify the client ID of the SharePoint Web Client Extensibility principal used in your tenant. Do not grant Graph administrative permissions to the SPFx client.
4. Provision an Azure Functions v4 app with Node.js 22, HTTPS, a system-assigned managed identity and a dedicated storage account. Grant the identity the Graph application permissions `User.Read.All`, `GroupMember.Read.All` and `UserAuthenticationMethod.ReadWrite.All` with administrator consent. The write permission is extensive. Restrict access to deployment, identity, configuration and source code.
5. Create an Azure Storage table named `MfaAudit`. Assign Storage Table Data Contributor to the Function at table scope. Restrict human read access to administrators. Never give storage keys to support staff. Events record UTC time, request ID, operator, target, reason, verification, method IDs and outcome. TAP values are omitted. The table is mutable. Define a retention period and investigate Started events without an outcome. Searches and denied requests are not in this table. Configure separate access logs without request or response bodies.
6. Add these environment variables to the standard Function settings.

| Setting | Value |
|---|---|
| TENANT_ID | Tenant GUID |
| API_ID | API client ID |
| SPFX_CLIENT_ID | Approved SPFx principal client ID |
| ADMIN_GROUP | Initial Entra administrator group object ID |
| SUPPORT_GROUP | Entra support group object ID |
| BLOCKED_GROUP | Exclusion group object ID |
| TABLE_URL | https://accountname.table.core.windows.net |
| ENABLE_TAP | Defaults to false. Set to true only if the Entra policy permits it |

7. Restrict CORS to the exact SharePoint origin. Deploy the contents of `api` with production dependencies (`npm ci --omit=dev`) and `host.json` at the package root. The HTTP trigger at `POST /api/support` uses no function key. The API validates the signed bearer token, tenant, audience, client and scope. Never capture request or response bodies. Before production, configure Conditional Access and per-operator rate limits at the gateway. There is no built-in reset limit. The site, API ID and endpoint are fixed at build time. Bump the package version and redeploy after changes. The delegated scope is shared by the SPFx client. The Function checks operator roles.
8. In `web/mfa-support-en/src/webparts/mfa/MfaWebPart.ts`, replace the all-zero GUID with the API client ID. Replace the two `example.invalid` URLs with the HTTPS Function endpoint and the full lowercase SharePoint site URL without a trailing slash. Make these changes only in a private deployment copy.
9. Rebuild the web part. Enable `web/mfa-support-en/sharepoint/solution/mfa-support-en.sppkg` in the app catalog. Review and approve the API request. Install the app on the target site and add the web part to a modern page.
10. Use test accounts to verify both roles, self-reset protection, exclusions, logging and partial failures. Enable TAP only when the Entra policy allows single-use 60-minute passes for the intended accounts. The code is displayed for 60 seconds after creation.

## Limitations

Bulk removal can partially fail. Check the account and audit log before retrying. QR code/PIN removal has not been reliably verified. Group changes made in the web part take precedence over the initial settings and are stored in the table under `Settings/Current`.
