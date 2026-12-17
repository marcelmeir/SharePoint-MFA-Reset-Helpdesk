import * as React from "react";
import { createRoot, Root } from "react-dom/client";
import { BaseClientSideWebPart } from "@microsoft/sp-webpart-base";
import { AadHttpClient } from "@microsoft/sp-http";
import {
  IPropertyPaneConfiguration,
  PropertyPaneFieldType,
} from "@microsoft/sp-property-pane";
import Settings from "./Settings";
import Support from "./Support";

export default class MfaWebPart extends BaseClientSideWebPart<
  Record<string, never>
> {
  private root?: Root;
  private pane?: Root;
  private host?: HTMLElement;
  protected getPropertyPaneConfiguration(): IPropertyPaneConfiguration {
    return {
      pages: [
        {
          groups: [
            {
              groupName: "MFA-Konfiguration",
              groupFields: [
                {
                  type: PropertyPaneFieldType.Custom,
                  targetProperty: "groups",
                  properties: {
                    key: "groups",
                    onRender: (element: HTMLElement) => {
                      if (this.host !== element) {
                        this.disposePane();
                        this.host = element;
                        this.pane = createRoot(element);
                      }
                      this.pane?.render(
                        React.createElement(Settings, { send: this.send }),
                      );
                    },
                    onDispose: () => this.disposePane(),
                  },
                },
              ],
            },
          ],
        },
      ],
    };
  }
  private disposePane(): void {
    this.pane?.unmount();
    this.pane = undefined;
    this.host = undefined;
  }
  private send = async (body: object): Promise<object> => {
    const api = {
      resource: "api://00000000-0000-0000-0000-000000000000",
      endpoint: "https://function.example.invalid/api/support",
    };
    if (
      this.context.pageContext.web.absoluteUrl.toLowerCase() !==
        "https://tenant.example.invalid/sites/mfareset" ||
      !api.endpoint
    ) {
      throw new Error("Nur auf MFAReset verfügbar.");
    }
    const client = await this.context.aadHttpClientFactory.getClient(
      api.resource,
    );
    const r = await client.post(api.endpoint, AadHttpClient.configurations.v1, {
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await r.json();
    if (!r.ok)
      throw new Error(
        (data.issue === "tapPolicy"
          ? "Entra hat die TAP-Anfrage abgelehnt. Bitte Laufzeit und Richtlinie prüfen."
          : r.status === 400
            ? "Ungültige Eingabe. Gruppen-IDs prüfen."
            : r.status === 403
              ? "Zugriff oder Zielkonto gesperrt."
              : r.status === 429
                ? "Zu viele Anfragen. Bitte warten."
                : r.status === 409
                  ? "Auswahl veraltet oder TAP gesperrt."
                  : "Status unklar. Vor erneutem Versuch prüfen.") +
          " Vorgang " +
          data.reference,
      );
    return data;
  };
  public render(): void {
    this.root = this.root || createRoot(this.domElement);
    this.root.render(React.createElement(Support, { send: this.send }));
  }
  protected onDispose(): void {
    this.disposePane();
    this.root?.unmount();
  }
}
