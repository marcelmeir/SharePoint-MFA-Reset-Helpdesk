# Security

[Deutsch](SECURITY.md) · **English**

The Function can change authentication methods across the tenant. When TAP is enabled, both operator groups can obtain passes for eligible accounts. Administrators can also change the exclusion group. Explicitly exclude privileged and emergency access accounts before testing. Review group membership, deployment access and configuration changes regularly.

The browser’s site check does not enforce access on the server. The API authorizes requests using tokens and group membership. The checkbox records the operator’s statement. Identity verification takes place outside the app.

Share a TAP only with the verified person through an approved channel. Keep codes out of tickets, screenshots and logs. Clear the clipboard after copying.

Report security issues privately to the project maintainers. Never include production data in public issues.
