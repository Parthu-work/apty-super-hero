import type { ItemKind } from "@apty/agent-core";
import { ListTree } from "lucide-react";
import { useId, useState } from "react";
import { useTranslation } from "../../i18n/context";
import { Button } from "../ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../ui/card";
import { Input } from "../ui/input";
import { Label } from "../ui/label";

interface WhichItemChoice {
  kind: ItemKind;
  name: string;
  id: string;
}

export interface WhichItemProps {
  /** The published items, nearest to the question first. */
  items: readonly WhichItemChoice[];
  total: number;
  /** The kind asked about; without one, each choice says its own. */
  kind?: ItemKind;
  /** The SE already said theirs is not listed: the card says what that means. */
  notListed?: boolean;
  onPick: (item: WhichItemChoice) => void;
  onNotListed: () => void;
  busy?: boolean;
}

const SHOWN = 8;

/** Asks which published item a question is about. A pick starts the check. */
export function WhichItem({
  items,
  total,
  kind,
  notListed = false,
  onPick,
  onNotListed,
  busy = false,
}: WhichItemProps) {
  const { t } = useTranslation();
  const searchId = useId();
  const [search, setSearch] = useState("");
  const wanted = search.trim().toLowerCase();
  const matching = items.filter((i) => i.name.toLowerCase().includes(wanted));
  const shown = matching.slice(0, SHOWN);
  const kindOf = (of: ItemKind) => t(`checkPack.kind.${of}`);

  return (
    <Card data-testid="which-item">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ListTree aria-hidden="true" className="h-4 w-4" />
          {notListed
            ? t("whichItem.notListedTitle")
            : kind
              ? t("whichItem.titleKind", { kind: kindOf(kind) })
              : t("whichItem.title")}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {notListed ? (
          <div className="space-y-1 text-sm">
            <p>{t("whichItem.notListedMeaning")}</p>
            <p>{t("whichItem.notListedFix")}</p>
          </div>
        ) : (
          <p className="text-sm">{t("whichItem.help")}</p>
        )}
        {items.length > SHOWN && (
          <div className="space-y-1">
            <Label htmlFor={searchId}>{t("whichItem.search")}</Label>
            <Input
              id={searchId}
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
        )}
        <fieldset className="flex flex-wrap gap-2" disabled={busy}>
          <legend className="sr-only">{t("whichItem.title")}</legend>
          {shown.map((item) => (
            <Button
              key={`${item.kind}-${item.id}-${item.name}`}
              type="button"
              size="sm"
              variant="outline"
              className="h-auto whitespace-normal py-1.5 text-left"
              onClick={() => onPick(item)}
            >
              {kind
                ? item.name
                : t("whichItem.item", {
                    name: item.name,
                    kind: kindOf(item.kind),
                  })}
            </Button>
          ))}
        </fieldset>
        {items.length > SHOWN && (
          <p className="text-xs text-muted-foreground" role="status">
            {shown.length === 0
              ? t("whichItem.noMatch")
              : t("whichItem.more", { shown: shown.length, total })}
          </p>
        )}
        {!notListed && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={onNotListed}
          >
            {t("whichItem.notListed")}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
