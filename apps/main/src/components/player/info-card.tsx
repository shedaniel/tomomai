"use client";

import { SongRow } from "./songs/score-row";
import { MaimaiRatingPlate } from "@/components/games/maimai/rating-plate";
import { useGame } from "@/components/providers/game-provider";
import { supportsGameFeature } from "@/lib/games/frontend";
import type { GameSnapshotData } from "@/lib/games/player-view";
import { rateScores } from "@/lib/games/ranking";
import { formatGameRating } from "@/lib/games/presentation";
import { DescriptionDiscardDialog, ProfileAboutSection } from "@/components/profile-about-section";
import { PROFILE_PRIVACY_FIELDS } from "@/components/profile-privacy-fields";
import {
  ConfirmUnpublishDialog,
  ProfileVisibilityDialog,
  type VisibilityDraft,
} from "@/components/profile-visibility-dialog";
import { Link } from "@/i18n/navigation";
import { resolveBaseUrl } from "@/lib/base-url";
import { trpc } from "@/lib/trpc-client";
import type { ProfilePrivacySettings, ProfileSettings } from "@/lib/types";
import { isR2Url, resolveImageUrl } from "@/lib/images";
import { Button } from "@tomomai/ui";
import { Settings2 } from "lucide-react";
import { useTranslations } from "next-intl";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

function privacySettingsFromProfile(settings: ProfileSettings): ProfilePrivacySettings {
  return {
    profileShowAllScores: settings.profileShowAllScores,
    profileShowScoreDetails: settings.profileShowScoreDetails,
    profileShowPlates: settings.profileShowPlates,
    profileShowPlayCounts: settings.profileShowPlayCounts,
    profileShowEvents: settings.profileShowEvents,
    profileShowInSearch: settings.profileShowInSearch,
  };
}

function privacySettingsEqual(left: ProfilePrivacySettings, right: ProfilePrivacySettings) {
  return PROFILE_PRIVACY_FIELDS.every(({ key }) => left[key] === right[key]);
}

interface UseInfoCardOwnerSettingsOptions {
  isOwner: boolean;
  profileDescription?: string | null;
  descriptionDraft: string;
  isDescriptionEditing: boolean;
  onDescriptionDraftChange(value: string): void;
  onDescriptionEditingChange(value: boolean): void;
  onProfileDescriptionChange(value: string | null): void;
  onPrivacySettingsChange(value: ProfilePrivacySettings): void;
  onPublishProfileChange(value: boolean): void;
}

function useInfoCardOwnerSettings({
  isOwner,
  profileDescription,
  descriptionDraft,
  isDescriptionEditing,
  onDescriptionDraftChange,
  onDescriptionEditingChange,
  onProfileDescriptionChange,
  onPrivacySettingsChange,
  onPublishProfileChange,
}: UseInfoCardOwnerSettingsOptions) {
  const t = useTranslations();
  const router = useRouter();
  const utils = trpc.useUtils();
  const [descriptionError, setDescriptionError] = useState<string>();
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);
  const [visibilityOpen, setVisibilityOpen] = useState(false);
  const [visibilityDraft, setVisibilityDraft] = useState<VisibilityDraft>();
  const [visibilityError, setVisibilityError] = useState<string>();
  const [confirmUnpublishOpen, setConfirmUnpublishOpen] = useState(false);

  const { data: profileSettings, isLoading: profileSettingsLoading } =
    trpc.user.getProfileSettings.useQuery(undefined, {
      enabled: isOwner,
      refetchOnWindowFocus: false,
    });

  const updateProfileDescription = trpc.user.updateProfileDescription.useMutation();
  const updatePublishProfile = trpc.user.updatePublishProfile.useMutation();
  const updateProfileMainRegion = trpc.user.updateProfileMainRegion.useMutation();
  const updateProfilePrivacySettings = trpc.user.updateProfilePrivacySettings.useMutation();

  const canonicalDescription = profileSettings?.profileDescription ?? profileDescription ?? null;
  const visibilitySaving =
    updatePublishProfile.isPending ||
    updateProfileMainRegion.isPending ||
    updateProfilePrivacySettings.isPending;

  useEffect(() => {
    if (!profileSettings) return;
    onPublishProfileChange(profileSettings.publishProfile);
    onPrivacySettingsChange(privacySettingsFromProfile(profileSettings));
    onProfileDescriptionChange(profileSettings.profileDescription);
    if (!isDescriptionEditing) {
      onDescriptionDraftChange(profileSettings.profileDescription ?? "");
    }
  }, [
    isDescriptionEditing,
    onDescriptionDraftChange,
    onPrivacySettingsChange,
    onProfileDescriptionChange,
    onPublishProfileChange,
    profileSettings,
  ]);

  function startEditingDescription() {
    onDescriptionDraftChange(canonicalDescription ?? "");
    setDescriptionError(undefined);
    onDescriptionEditingChange(true);
  }

  function discardDescriptionDraft() {
    onDescriptionDraftChange(canonicalDescription ?? "");
    setDescriptionError(undefined);
    onDescriptionEditingChange(false);
  }

  function requestCancelDescription() {
    if (descriptionDraft !== (canonicalDescription ?? "")) {
      setConfirmDiscardOpen(true);
      return;
    }
    discardDescriptionDraft();
  }

  async function saveDescription() {
    const normalizedDescription = descriptionDraft.trim() || null;
    setDescriptionError(undefined);
    try {
      await updateProfileDescription.mutateAsync({ profileDescription: normalizedDescription });
      utils.user.getProfileSettings.setData(undefined, (current) =>
        current ? { ...current, profileDescription: normalizedDescription } : current,
      );
      onProfileDescriptionChange(normalizedDescription);
      onDescriptionDraftChange(normalizedDescription ?? "");
      onDescriptionEditingChange(false);
      toast.success(t("publicProfile.descriptionEditor.saveSuccess"));
    } catch {
      setDescriptionError(t("publicProfile.descriptionEditor.saveError"));
    }
  }

  function visibilityIsDirty(draft: VisibilityDraft, settings: ProfileSettings) {
    return (
      draft.publishProfile !== settings.publishProfile ||
      draft.profileMainRegion !== settings.profileMainRegion ||
      !privacySettingsEqual(draft.privacySettings, privacySettingsFromProfile(settings))
    );
  }

  async function saveVisibilitySettings() {
    if (!profileSettings || !visibilityDraft || visibilitySaving) return;

    const publishChanged = visibilityDraft.publishProfile !== profileSettings.publishProfile;
    const regionChanged = visibilityDraft.profileMainRegion !== profileSettings.profileMainRegion;
    const previousPrivacy = privacySettingsFromProfile(profileSettings);
    const privacyChanged = !privacySettingsEqual(visibilityDraft.privacySettings, previousPrivacy);
    const revealsHiddenData = PROFILE_PRIVACY_FIELDS.some(
      ({ key }) => !previousPrivacy[key] && visibilityDraft.privacySettings[key],
    );

    setVisibilityError(undefined);
    try {
      const mutations: Promise<unknown>[] = [];
      if (publishChanged) {
        mutations.push(updatePublishProfile.mutateAsync({ publishProfile: visibilityDraft.publishProfile }));
      }
      if (regionChanged && visibilityDraft.profileMainRegion) {
        mutations.push(
          updateProfileMainRegion.mutateAsync({ profileMainRegion: visibilityDraft.profileMainRegion }),
        );
      }
      if (privacyChanged) {
        mutations.push(updateProfilePrivacySettings.mutateAsync(visibilityDraft.privacySettings));
      }
      await Promise.all(mutations);

      utils.user.getProfileSettings.setData(undefined, (current) =>
        current
          ? {
              ...current,
              publishProfile: visibilityDraft.publishProfile,
              profileMainRegion: visibilityDraft.profileMainRegion,
              ...visibilityDraft.privacySettings,
            }
          : current,
      );
      onPublishProfileChange(visibilityDraft.publishProfile);
      onPrivacySettingsChange(visibilityDraft.privacySettings);
      setVisibilityOpen(false);
      toast.success(t("publicProfile.visibilitySettings.saveSuccess"));
      if (revealsHiddenData) router.refresh();
    } catch {
      setVisibilityError(t("publicProfile.visibilitySettings.saveError"));
    }
  }

  function openVisibilitySettings() {
    if (!profileSettings) return;
    setVisibilityDraft({
      publishProfile: profileSettings.publishProfile,
      profileMainRegion: profileSettings.profileMainRegion,
      privacySettings: privacySettingsFromProfile(profileSettings),
    });
    setVisibilityError(undefined);
    setVisibilityOpen(true);
  }

  function handleVisibilityOpenChange(open: boolean) {
    if (visibilitySaving) return;
    setVisibilityOpen(open);
    if (!open) {
      setVisibilityDraft(undefined);
      setVisibilityError(undefined);
    }
  }

  function requestSaveVisibility() {
    if (profileSettings?.publishProfile && visibilityDraft?.publishProfile === false) {
      setConfirmUnpublishOpen(true);
      return;
    }
    void saveVisibilitySettings();
  }

  return {
    canonicalDescription,
    profileSettings,
    profileSettingsLoading,
    description: {
      confirmDiscardOpen,
      error: descriptionError,
      isSaving: updateProfileDescription.isPending,
      setConfirmDiscardOpen,
      startEditing: startEditingDescription,
      requestCancel: requestCancelDescription,
      discardDraft: discardDescriptionDraft,
      save: saveDescription,
    },
    visibility: {
      confirmUnpublishOpen,
      draft: visibilityDraft,
      error: visibilityError,
      isOpen: visibilityOpen,
      isSaving: visibilitySaving,
      setConfirmUnpublishOpen,
      setDraft: setVisibilityDraft,
      openSettings: openVisibilitySettings,
      close: () => setVisibilityOpen(false),
      handleOpenChange: handleVisibilityOpenChange,
      requestSave: requestSaveVisibility,
      save: saveVisibilitySettings,
      isDirty: visibilityIsDirty,
    },
  };
}

type Snapshot = GameSnapshotData["snapshot"];

interface ProfileVisibilityBannerProps {
  visitableProfileAt: string | null;
  isOwner: boolean;
  profileSettingsLoading: boolean;
  onOpenSettings(): void;
}

function ProfileVisibilityBanner({
  visitableProfileAt,
  isOwner,
  profileSettingsLoading,
  onOpenSettings,
}: ProfileVisibilityBannerProps) {
  const t = useTranslations();

  return (
    <div className="border-t border-border pt-4 [overflow-wrap:anywhere]">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        {visitableProfileAt ? (
          <div>
            <h3 className="mb-1 font-medium text-foreground">{t("profileVisibility.public")}</h3>
            <p className="text-sm text-muted-foreground">
              {t("profileVisibility.accessibleBy")}
              <Link
                href={`/profile/${visitableProfileAt}`}
                className="text-foreground underline hover:text-foreground/80"
              >
                {resolveBaseUrl()}/profile/{visitableProfileAt}
              </Link>
              {t("profileVisibility.accessibleByEnd")}
            </p>
          </div>
        ) : (
          <div>
            <h3 className="mb-1 font-medium text-primary">{t("profileVisibility.private")}</h3>
            <p className="text-sm text-muted-foreground">{t("profileVisibility.onlyAccessibleByYou")}</p>
          </div>
        )}
        {isOwner ? (
          <Button
            type="button"
            variant="outline"
            onClick={onOpenSettings}
            disabled={profileSettingsLoading}
            className="shrink-0 self-start sm:self-center"
          >
            <Settings2 />
            {t("publicProfile.visibilitySettings.trigger")}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function PlayerIdentitySummary({ snapshot }: { snapshot: Snapshot }) {
  const game = useGame();
  return (
    <div className="flex items-center gap-4">
      <Image
        src={resolveImageUrl(snapshot.iconUrl)}
        unoptimized={isR2Url(snapshot.iconUrl)}
        alt={snapshot.title}
        width={104}
        height={104}
        className="size-20 shrink-0 rounded-full object-cover ring-4 ring-primary/15 @3xl:size-24"
      />
      <div className="min-w-0">
        <p className="text-sm font-medium text-muted-foreground [overflow-wrap:anywhere]">{snapshot.title}</p>
        <h2 className="my-1 text-3xl font-bold tracking-tight [overflow-wrap:anywhere] sm:text-4xl">{snapshot.displayName}</h2>
        {supportsGameFeature(game, "rating-plate") && (
          <div className="relative h-[35px] w-[120px]">
            <MaimaiRatingPlate rating={snapshot.rating} version={snapshot.gameVersion} />
          </div>
        )}
      </div>
    </div>
  );
}

function PlayerStatisticsBlock({ snapshot, showPlayCounts }: { snapshot: Snapshot; showPlayCounts: boolean }) {
  const t = useTranslations();
  const stats = [
    { label: t("common.rating"), value: formatGameRating(snapshot.game, snapshot.rating) },
    { label: t("common.stars"), value: snapshot.stars },
    { label: t("dataContent.versionPlays", { count: "" }), value: showPlayCounts ? snapshot.versionPlayCount : null },
    { label: t("dataContent.totalPlays", { count: "" }), value: showPlayCounts ? snapshot.totalPlayCount : null },
  ];

  return (
    <dl className="flex flex-wrap gap-x-5 gap-y-2 @4xl:gap-x-8">
      {stats.map(({ label, value }, index) => value != null && (
        <div key={label}>
          <dt className="text-xs text-muted-foreground">{label.replace(/[:：]\s*$/, "")}</dt>
          <dd className={`text-xl font-bold tracking-tight tabular-nums @3xl:text-2xl ${index === 0 ? "text-primary" : ""}`}>
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function selectJackets({ songs, snapshot }: GameSnapshotData) {
  const ranked = rateScores(snapshot.game, songs, snapshot.gameVersion)
    .filter(song => song.cover && song.scoreValue > 0 && song.rating > 0)
    .sort((a, b) => b.rating - a.rating || b.scoreValue - a.scoreValue);
  const covers = new Set<string>();
  return ranked.filter(song => {
    if (covers.has(song.cover)) return false;
    covers.add(song.cover);
    return true;
  }).slice(0, 8);
}

/** The profile being viewed, and the owner's edits, which DataContent keeps while other tabs are shown. */
export type PlayerProfile = {
  visitableProfileAt: string | null;
  profileUsername?: string | null;
  profileDescription?: string | null;
  profileUserId?: string | null;
  isOwner?: boolean;
  publishProfile: boolean;
  descriptionDraft: string;
  isDescriptionEditing: boolean;
  onDescriptionDraftChange(value: string): void;
  onDescriptionEditingChange(value: boolean): void;
  onProfileDescriptionChange(value: string | null): void;
  onPrivacySettingsChange(value: ProfilePrivacySettings): void;
  onPublishProfileChange(value: boolean): void;
};

type InfoCardProps = PlayerProfile & {
  selectedSnapshotData: GameSnapshotData;
  showPlayCounts?: boolean;
  showHighlights?: boolean;
};

export function InfoCard({
  selectedSnapshotData,
  showPlayCounts = true,
  showHighlights = false,
  visitableProfileAt,
  profileUsername,
  profileDescription,
  profileUserId,
  isOwner = false,
  publishProfile,
  descriptionDraft,
  isDescriptionEditing,
  onDescriptionDraftChange,
  onDescriptionEditingChange,
  onProfileDescriptionChange,
  onPrivacySettingsChange,
  onPublishProfileChange,
}: InfoCardProps) {
  const ownerSettings = useInfoCardOwnerSettings({
    isOwner,
    profileDescription,
    descriptionDraft,
    isDescriptionEditing,
    onDescriptionDraftChange,
    onDescriptionEditingChange,
    onProfileDescriptionChange,
    onPrivacySettingsChange,
    onPublishProfileChange,
  });
  const { snapshot } = selectedSnapshotData;
  const aboutUsername = profileUsername ?? snapshot.displayName;
  const jackets = useMemo(
    () => showHighlights ? selectJackets(selectedSnapshotData) : [],
    [showHighlights, selectedSnapshotData],
  );

  return (
    <div className="@container space-y-6">
      <section className="flex flex-wrap items-center justify-between gap-5 border-b pb-5">
        <PlayerIdentitySummary snapshot={snapshot} />
        <PlayerStatisticsBlock snapshot={snapshot} showPlayCounts={showPlayCounts} />
      </section>
      {jackets.length > 0 && (
        <ol className="space-y-0.5">
          {jackets.map((song, index) => (
            <li key={song.songId}>
              <SongRow song={song} index={index} />
            </li>
          ))}
        </ol>
      )}
      <ProfileAboutSection
        username={aboutUsername}
        profileUserId={profileUserId}
        canonicalDescription={ownerSettings.canonicalDescription}
        descriptionDraft={descriptionDraft}
        isDescriptionEditing={isDescriptionEditing}
        isOwner={isOwner}
        publishProfile={publishProfile}
        profileSettingsLoading={ownerSettings.profileSettingsLoading}
        onDescriptionDraftChange={onDescriptionDraftChange}
        controller={ownerSettings.description}
      />
      <ProfileVisibilityBanner
        visitableProfileAt={visitableProfileAt}
        isOwner={isOwner}
        profileSettingsLoading={ownerSettings.profileSettingsLoading}
        onOpenSettings={ownerSettings.visibility.openSettings}
      />
      <ProfileVisibilityDialog
        profileSettings={ownerSettings.profileSettings}
        profileSettingsLoading={ownerSettings.profileSettingsLoading}
        controller={ownerSettings.visibility}
      />
      <DescriptionDiscardDialog controller={ownerSettings.description} />
      <ConfirmUnpublishDialog controller={ownerSettings.visibility} />
    </div>
  );
}
