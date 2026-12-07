import { Button } from "@apty/ui/components/ui/button";
import { useTranslation } from "@apty/ui/i18n/context";
import { useEffect, useState } from "react";
import {
  hasOptionalPermission,
  requestOptionalPermission,
} from "../../services/optional-permissions";

/**
 * WP17 C-1: the Agent reads the installed Apty Client's version through the
 * optional `management` permission, asked for once from the SE's click
 * (Chrome refuses a request made without a user gesture). Granted, the next
 * check reads the version itself; otherwise the SE types it.
 */
export function ClientVersionAccess() {
  const { t } = useTranslation();
  const [state, setState] = useState<"unknown" | "ask" | "granted" | "refused">(
    "unknown",
  );
  useEffect(() => {
    let live = true;
    void hasOptionalPermission("management").then((granted) => {
      if (live) setState(granted ? "granted" : "ask");
    });
    return () => {
      live = false;
    };
  }, []);
  if (state === "unknown") return null;
  if (state !== "ask") {
    return (
      <p className="text-sm text-muted-foreground" role="status">
        {t(
          state === "granted"
            ? "checkPack.clientVersionGranted"
            : "checkPack.clientVersionRefused",
        )}
      </p>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        variant="outline"
        size="sm"
        onClick={() => {
          void requestOptionalPermission("management").then((granted) =>
            setState(granted ? "granted" : "refused"),
          );
        }}
      >
        {t("checkPack.clientVersionAllow")}
      </Button>
    </div>
  );
}
