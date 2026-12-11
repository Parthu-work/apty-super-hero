import { Badge } from "@apty/ui/components/ui/badge";
import { Button } from "@apty/ui/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@apty/ui/components/ui/card";
import { ConfirmDialog } from "@apty/ui/components/ui/confirm-dialog";
import { Switch } from "@apty/ui/components/ui/switch";
import { useTranslation } from "@apty/ui/i18n/context";
import { Download, Eye, Settings, Trash2 } from "lucide-react";
import type React from "react";
import { useEffect, useState } from "react";
import type { SkillClient, SkillMetadata } from "./types";

interface SkillCardProps {
  skill: SkillMetadata;
  skillClient: SkillClient;
  onToggleEnabled: (skillId: string, enabled: boolean) => void;
  onDelete: (skillId: string) => void;
  onViewDetails: (skill: SkillMetadata) => void;
  onExport: (skill: SkillMetadata) => void;
}

export const SkillCard: React.FC<SkillCardProps> = ({
  skill,
  skillClient,
  onToggleEnabled,
  onDelete,
  onViewDetails,
  onExport,
}) => {
  const { t } = useTranslation();
  const isBuiltin = skill.id === "skill-creator";
  const [fileStats, setFileStats] = useState({
    scripts: 0,
    references: 0,
    assets: 0,
  });

  const handleToggleEnabled = (checked: boolean) => {
    if (isBuiltin) {
      alert(t("skills.card.cannotDisableBuiltIn"));
      return;
    }
    onToggleEnabled(skill.id, checked);
  };

  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const formatDate = (timestamp: number) => {
    return new Date(timestamp).toLocaleDateString();
  };

  // Load file statistics
  useEffect(() => {
    const loadFileStats = async () => {
      try {
        const detail = await skillClient.getSkill(skill.id);
        if (detail) {
          setFileStats({
            scripts: detail.scripts.length,
            references: detail.references.length,
            assets: detail.assets.length,
          });
        }
      } catch (error) {
        console.error(
          `Failed to load file stats for skill ${skill.id}:`,
          error,
        );
        // Keep default stats of 0 if loading fails
      }
    };

    loadFileStats();
  }, [skill.id, skillClient]);

  const stats = fileStats;

  return (
    <Card className="flex h-full w-full min-w-0 flex-col">
      <CardHeader className="pb-3 sm:pb-3">
        <CardTitle className="break-words">{skill.name}</CardTitle>
        <CardDescription
          className="line-clamp-4 leading-relaxed"
          title={skill.description}
        >
          {skill.description}
        </CardDescription>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {isBuiltin && (
            <Badge variant="outline" className="text-info border-info">
              {t("skillDetails.builtIn")}
            </Badge>
          )}
          <Badge variant={skill.enabled ? "default" : "secondary"}>
            {t(
              skill.enabled ? "skillDetails.enabled" : "skillDetails.disabled",
            )}
          </Badge>
          <Switch
            aria-label={t("skills.card.enable", { name: skill.name })}
            checked={skill.enabled}
            onCheckedChange={handleToggleEnabled}
            disabled={isBuiltin}
            className="ml-auto"
          />
        </div>
      </CardHeader>

      <CardContent className="flex flex-1 flex-col gap-4 pt-0">
        <div className="grid grid-cols-2 gap-4 text-sm">
          <div className="min-w-0 space-y-2">
            <div className="font-semibold text-foreground">
              {t("skills.card.fileStatistics")}
            </div>
            <ul className="space-y-1 text-muted-foreground">
              <li className="flex items-center gap-2">
                <Settings aria-hidden="true" className="size-4 shrink-0" />
                <span className="min-w-0 break-words">
                  {t("skills.card.scripts", { count: stats.scripts })}
                </span>
              </li>
              <li className="flex items-center gap-2">
                <Eye aria-hidden="true" className="size-4 shrink-0" />
                <span className="min-w-0 break-words">
                  {t("skills.card.references", { count: stats.references })}
                </span>
              </li>
              <li className="flex items-center gap-2">
                <Download aria-hidden="true" className="size-4 shrink-0" />
                <span className="min-w-0 break-words">
                  {t("skills.card.assets", { count: stats.assets })}
                </span>
              </li>
            </ul>
          </div>

          <div className="min-w-0 space-y-2">
            <div className="font-semibold text-foreground">
              {t("skills.card.metadata")}
            </div>
            <ul className="space-y-1 text-muted-foreground">
              <li>{t("skills.card.version", { version: skill.version })}</li>
              <li>
                {t("skills.card.uploaded", {
                  date: formatDate(skill.uploadedAt),
                })}
              </li>
              <li>
                {t("skills.card.status", {
                  status: t(
                    skill.enabled
                      ? "skills.card.active"
                      : "skills.card.inactive",
                  ),
                })}
              </li>
            </ul>
          </div>
        </div>

        {/* mt-auto keeps every card's actions on one line at the bottom, whatever the text above. */}
        <div className="mt-auto flex items-center gap-2 border-t pt-4">
          <Button
            variant="outline"
            size="sm"
            onClick={() => onViewDetails(skill)}
            className="min-w-0 flex-1 shrink"
          >
            <Eye aria-hidden="true" className="size-3 shrink-0" />
            <span className="truncate">{t("skills.card.viewDetails")}</span>
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => onExport(skill)}
            aria-label={t("skills.card.export", { name: skill.name })}
            className="shrink-0"
          >
            <Download aria-hidden="true" className="size-3" />
          </Button>

          <Button
            variant="danger"
            size="sm"
            onClick={() => setConfirmingDelete(true)}
            disabled={isBuiltin}
            aria-label={t("skills.card.delete", { name: skill.name })}
            className="shrink-0"
          >
            <Trash2 aria-hidden="true" className="size-3" />
          </Button>
          <ConfirmDialog
            open={confirmingDelete}
            onOpenChange={setConfirmingDelete}
            title={t("skills.card.confirmDelete", { name: skill.name })}
            description={t("fileManager.cannotUndo")}
            confirmLabel={t("common.delete")}
            onConfirm={() => {
              setConfirmingDelete(false);
              onDelete(skill.id);
            }}
          />
        </div>
      </CardContent>
    </Card>
  );
};
