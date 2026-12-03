import type { MessageKey } from "../messages";
import type { DatabaseView } from "./use-database";

type Say = (key: MessageKey) => string;

/** Why a request to start did not go through, in words the person can act on. */
export const failureText = (failure: NonNullable<DatabaseView["failure"]>, t: Say): string =>
  failure === "busy" ? t("The database server is changing state. Try again in a minute.")
    : failure === "not-permitted" ? t("This application is not allowed to start it. Run the Start database workflow instead.")
      : t("The database could not be started. Try again.");

/** What is wrong, or being done about it, for the phases that need saying; nothing for the others. */
export const detailText = (view: DatabaseView, t: Say): string | undefined => {
  switch (view.phase) {
    case "stopped": return t("Calls cannot be saved or reopened until it runs. Starting it takes about three minutes.");
    case "starting": return t("This takes about three minutes. The page updates by itself.");
    case "reconnecting": return t("The application is reconnecting.");
    case "blocked":
      return view.blocker === "not-permitted" ? t("This application is not allowed to start it. Run the Start database workflow instead.")
        : view.blocker === "unreachable" ? t("Azure did not say what the database server is doing. Checking again shortly.")
          : view.blocker === "busy" ? t("The database server is changing state. Try again in a minute.")
            : undefined;
    default: return undefined;
  }
};
