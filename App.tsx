import { useDeferredValue, useEffect, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  ToastAndroid,
  useWindowDimensions,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import DualAppEngine, {
  type CloneInstance,
  type EngineHealthReport,
  type HostApp,
  type ImportedApp,
} from './src/native/DualAppEngine';
import {
  APP_LANGUAGE_OPTIONS,
  APP_STRINGS,
  DEFAULT_APP_LANGUAGE,
  normalizeAppLanguageCode,
  resolveAppLanguageOption,
  type AppLanguageCode,
} from './src/i18n/appLanguage';
import { formatBytes } from './src/utils/format';

const COLORS = {
  background: '#101010',
  header: '#1f1f1f',
  surface: '#202020',
  surfaceRaised: '#262626',
  surfacePressed: '#303030',
  text: '#f5f5f5',
  textSoft: '#c8c8c8',
  textMuted: '#8c8c8c',
  border: '#2d2d2d',
  borderStrong: '#3a3a3a',
  accent: '#5875ff',
  accentSoft: '#222a52',
  danger: '#ff5b51',
  success: '#78d18a',
  warning: '#ffc857',
  overlay: 'rgba(0, 0, 0, 0.64)',
};

const LAUNCHER_COLUMNS = 3;
const LAUNCHER_HORIZONTAL_PADDING = 20;
const LAUNCHER_COLUMN_GAP = 12;

function App() {
  if (Platform.OS !== 'android') {
    return (
      <SafeAreaView style={styles.unsupportedRoot}>
        <StatusBar barStyle="light-content" backgroundColor={COLORS.header} />
        <Text style={styles.unsupportedTitle}>Clone App</Text>
        <Text style={styles.unsupportedBody}>
          {APP_STRINGS[DEFAULT_APP_LANGUAGE].unsupportedBody}
        </Text>
      </SafeAreaView>
    );
  }

  return <AndroidApp />;
}

function AndroidApp() {
  const { width: windowWidth } = useWindowDimensions();
  const [languageCode, setLanguageCode] =
    useState<AppLanguageCode>(DEFAULT_APP_LANGUAGE);
  const [hostApps, setHostApps] = useState<ReadonlyArray<HostApp>>([]);
  const [importedApps, setImportedApps] = useState<ReadonlyArray<ImportedApp>>(
    [],
  );
  const [clones, setClones] = useState<ReadonlyArray<CloneInstance>>([]);
  const [diagnostics, setDiagnostics] = useState<EngineHealthReport | null>(
    null,
  );
  const [selectedCloneId, setSelectedCloneId] = useState<string | null>(null);
  const [appSearchQuery, setAppSearchQuery] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [addPickerVisible, setAddPickerVisible] = useState(false);
  const [toolsVisible, setToolsVisible] = useState(false);
  const [languagePickerVisible, setLanguagePickerVisible] = useState(false);
  const [renameDraft, setRenameDraft] = useState<CloneInstance | null>(null);
  const [renameName, setRenameName] = useState('');
  const [cloneMenuDraft, setCloneMenuDraft] = useState<CloneInstance | null>(
    null,
  );

  const deferredAppSearch = useDeferredValue(
    appSearchQuery.trim().toLowerCase(),
  );
  const t = APP_STRINGS[languageCode];
  const currentLanguage = resolveAppLanguageOption(languageCode);

  const filteredHostApps = deferredAppSearch
    ? hostApps.filter(app => {
        return (
          app.label.toLowerCase().includes(deferredAppSearch) ||
          app.package.toLowerCase().includes(deferredAppSearch)
        );
      })
    : hostApps;

  const tileSize = Math.floor(
    (windowWidth -
      LAUNCHER_HORIZONTAL_PADDING * 2 -
      LAUNCHER_COLUMN_GAP * (LAUNCHER_COLUMNS - 1)) /
      LAUNCHER_COLUMNS,
  );
  const launcherTileStyle = {
    width: Math.max(84, Math.min(112, tileSize)),
    height: Math.max(84, Math.min(112, tileSize)),
  };

  useEffect(() => {
    let active = true;

    DualAppEngine.getAppLanguage()
      .then(savedLanguageCode => {
        if (active) {
          setLanguageCode(normalizeAppLanguageCode(savedLanguageCode));
        }
      })
      .catch(() => {
        if (active) {
          setLanguageCode(DEFAULT_APP_LANGUAGE);
        }
      });

    refreshAll(null);

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!successMessage) {
      return undefined;
    }

    const timeout = setTimeout(() => {
      setSuccessMessage(null);
    }, 2400);

    return () => clearTimeout(timeout);
  }, [successMessage]);

  async function refreshAll(instanceId: string | null = selectedCloneId) {
    setRefreshing(true);
    try {
      const [nextHostApps, nextImportedApps, nextClones, nextDiagnostics] =
        await Promise.all([
          DualAppEngine.listCloneableApps(),
          DualAppEngine.listImportedApps(),
          DualAppEngine.listClones(),
          DualAppEngine.getDiagnostics(instanceId ?? null),
        ]);

      setHostApps(nextHostApps);
      setImportedApps(nextImportedApps);
      setClones(nextClones);
      setDiagnostics(nextDiagnostics);

      if (
        instanceId &&
        !nextClones.some(clone => clone.instanceId === instanceId)
      ) {
        setSelectedCloneId(null);
      }

      setErrorMessage(null);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : t.loadError);
    } finally {
      setRefreshing(false);
    }
  }

  function showSuccess(message: string) {
    setSuccessMessage(message);
    ToastAndroid.show(message, ToastAndroid.SHORT);
  }

  async function runAction(label: string, action: () => Promise<void>) {
    setBusyAction(label);
    try {
      await action();
      setErrorMessage(null);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : t.incompleteError(label),
      );
    } finally {
      setBusyAction(null);
    }
  }

  function buildSuggestedCloneName(sourceLabel: string, packageName: string) {
    const nextOrdinal =
      clones.filter(clone => clone.packageName === packageName).length + 1;

    if (nextOrdinal <= 1) {
      return sourceLabel;
    }

    return `${sourceLabel} ${nextOrdinal}`;
  }

  async function handleCreateClone(packageName: string, sourceLabel: string) {
    setAddPickerVisible(false);
    await runAction(`create:${packageName}`, async () => {
      const clone = await DualAppEngine.createClone(
        packageName,
        buildSuggestedCloneName(sourceLabel, packageName),
      );
      setSelectedCloneId(clone.instanceId);
      await refreshAll(clone.instanceId);
      showSuccess(t.addSuccess);
    });
  }

  function openRenameModal(clone: CloneInstance) {
    setCloneMenuDraft(null);
    setSelectedCloneId(clone.instanceId);
    setRenameDraft(clone);
    setRenameName(clone.displayName);
    setErrorMessage(null);
  }

  function openCloneMenu(clone: CloneInstance) {
    setSelectedCloneId(clone.instanceId);
    setCloneMenuDraft(clone);
    setErrorMessage(null);
  }

  async function handleConfirmRename() {
    if (!renameDraft) {
      return;
    }

    await runAction(`rename:${renameDraft.instanceId}`, async () => {
      const updated = await DualAppEngine.renameClone(
        renameDraft.instanceId,
        renameName.trim() || renameDraft.displayName,
      );
      setSelectedCloneId(updated.instanceId);
      setRenameDraft(null);
      setRenameName('');
      await refreshAll(updated.instanceId);
      showSuccess(t.renameSuccess);
    });
  }

  async function handleLaunchClone(instanceId: string) {
    await runAction(`launch:${instanceId}`, async () => {
      setSelectedCloneId(instanceId);
      await DualAppEngine.launchClone(instanceId);
      await refreshAll(instanceId);
    });
  }

  function handleCleanCloneRequest(clone: CloneInstance) {
    setCloneMenuDraft(null);
    Alert.alert(t.cleanConfirmTitle, t.cleanConfirmMessage(clone.displayName), [
      { text: t.cancel, style: 'cancel' },
      {
        text: t.cleanData,
        style: 'destructive',
        onPress: () => {
          handleCleanClone(clone.instanceId);
        },
      },
    ]);
  }

  function handleDeleteCloneRequest(clone: CloneInstance) {
    setCloneMenuDraft(null);
    Alert.alert(
      t.deleteConfirmTitle,
      t.deleteConfirmMessage(clone.displayName),
      [
        { text: t.cancel, style: 'cancel' },
        {
          text: t.delete,
          style: 'destructive',
          onPress: () => {
            handleDeleteClone(clone.instanceId);
          },
        },
      ],
    );
  }

  async function handleDeleteClone(instanceId: string) {
    await runAction(`delete:${instanceId}`, async () => {
      await DualAppEngine.deleteClone(instanceId);
      const nextSelected =
        selectedCloneId === instanceId ? null : selectedCloneId;
      setSelectedCloneId(nextSelected);
      await refreshAll(nextSelected);
      showSuccess(t.deleteSuccess);
    });
  }

  async function handleCleanClone(instanceId: string) {
    await runAction(`clean:${instanceId}`, async () => {
      const updated = await DualAppEngine.cleanCloneData(instanceId);
      setSelectedCloneId(updated.instanceId);
      await refreshAll(updated.instanceId);
      showSuccess(t.cleanSuccess);
    });
  }

  async function handleSyncPackage(packageName: string) {
    await runAction(`sync:${packageName}`, async () => {
      await DualAppEngine.syncHostUpdate(packageName);
      await refreshAll(selectedCloneId);
      showSuccess(t.refreshSuccess);
    });
  }

  async function handleSelectLanguage(nextLanguageCode: AppLanguageCode) {
    setLanguagePickerVisible(false);
    await runAction(`language:${nextLanguageCode}`, async () => {
      const savedLanguageCode = normalizeAppLanguageCode(
        await DualAppEngine.setAppLanguage(nextLanguageCode),
      );
      setLanguageCode(savedLanguageCode);
      showSuccess(APP_STRINGS[savedLanguageCode].languageSuccess);
    });
  }

  function openAddPicker() {
    setAppSearchQuery('');
    setAddPickerVisible(true);
    setErrorMessage(null);
  }

  const cloneMenuSourceLabel = cloneMenuDraft
    ? resolvePackageLabel(cloneMenuDraft.packageName, hostApps, importedApps)
    : '';

  const selectedClone = selectedCloneId
    ? clones.find(clone => clone.instanceId === selectedCloneId)
    : null;

  return (
    <SafeAreaView style={styles.root}>
      <StatusBar barStyle="light-content" backgroundColor={COLORS.header} />

      <View style={styles.headerBar}>
        <Text style={styles.headerTitle}>Clone App</Text>
        <Pressable
          onPress={() => setToolsVisible(true)}
          disabled={busyAction !== null}
          hitSlop={12}
          style={({ pressed }) => [
            styles.headerMenuButton,
            pressed && !busyAction ? styles.headerMenuButtonPressed : null,
          ]}
        >
          <Text style={styles.headerMenuText}>⋮</Text>
        </Pressable>
      </View>

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.launcherContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              refreshAll(selectedCloneId);
            }}
            tintColor={COLORS.text}
            colors={[COLORS.accent]}
            progressBackgroundColor={COLORS.surface}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        {successMessage ? (
          <NoticeBanner kind="success" message={successMessage} />
        ) : null}
        {errorMessage ? (
          <NoticeBanner kind="error" message={errorMessage} />
        ) : null}

        <View style={styles.launcherGrid}>
          <SecretZoneTile
            label={t.menuTile}
            tileStyle={launcherTileStyle}
            onPress={() => setToolsVisible(true)}
          />

          {clones.map(clone => {
            const busy =
              busyAction === `launch:${clone.instanceId}` ||
              busyAction === `clean:${clone.instanceId}` ||
              busyAction === `delete:${clone.instanceId}` ||
              busyAction === `rename:${clone.instanceId}`;

            return (
              <CloneTile
                key={clone.instanceId}
                clone={clone}
                busy={busy}
                tileStyle={launcherTileStyle}
                onPress={() => {
                  handleLaunchClone(clone.instanceId);
                }}
                onLongPress={() => openCloneMenu(clone)}
              />
            );
          })}

          <AddAppTile
            label={t.addApp}
            disabled={busyAction !== null}
            tileStyle={launcherTileStyle}
            onPress={openAddPicker}
          />
        </View>
      </ScrollView>

      <SheetModal
        visible={addPickerVisible}
        onClose={() => setAddPickerVisible(false)}
      >
        <SheetHeader
          title={t.addApp}
          subtitle={t.addAppSubtitle}
          onClose={() => setAddPickerVisible(false)}
        />

        <View style={styles.searchShell}>
          <Text style={styles.searchIcon}>⌕</Text>
          <TextInput
            autoCapitalize="none"
            autoCorrect={false}
            placeholder={t.searchApps}
            placeholderTextColor={COLORS.textMuted}
            style={styles.searchInput}
            value={appSearchQuery}
            onChangeText={setAppSearchQuery}
            selectionColor={COLORS.accent}
          />
        </View>

        <ScrollView
          style={styles.sheetScroll}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <SectionLabel label={t.installedApps} />
          {filteredHostApps.length === 0 ? (
            <EmptyText>{t.noAppsFound}</EmptyText>
          ) : (
            filteredHostApps.map(app => (
              <PickerRow
                key={app.package}
                icon={app.icon}
                title={app.label}
                subtitle={app.package}
                note={
                  app.managedCloneCount > 0
                    ? t.addedCount(app.managedCloneCount)
                    : t.tapToAdd
                }
                disabled={busyAction !== null}
                busy={busyAction === `create:${app.package}`}
                onPress={() => {
                  handleCreateClone(app.package, app.label);
                }}
              />
            ))
          )}
        </ScrollView>
      </SheetModal>

      <SheetModal
        visible={cloneMenuDraft !== null}
        onClose={() => setCloneMenuDraft(null)}
      >
        {cloneMenuDraft ? (
          <>
            <SheetHeader
              title={cloneMenuDraft.displayName}
              subtitle={cloneMenuSourceLabel}
              icon={cloneMenuDraft.icon}
              onClose={() => setCloneMenuDraft(null)}
            />

            <View style={styles.cloneInfoGrid}>
              <InfoPill
                label={t.data}
                value={formatCloneStorage(cloneMenuDraft)}
              />
              <InfoPill
                label={t.lastOpen}
                value={formatTimestamp(
                  cloneMenuDraft.lastLaunchAt,
                  languageCode,
                  t.never,
                )}
              />
            </View>

            <MenuActionRow
              label={t.open}
              hint={cloneMenuDraft.readinessLabel}
              onPress={() => {
                setCloneMenuDraft(null);
                handleLaunchClone(cloneMenuDraft.instanceId);
              }}
            />
            <MenuActionRow
              label={t.rename}
              hint={t.renameHint}
              onPress={() => openRenameModal(cloneMenuDraft)}
            />
            <MenuActionRow
              label={t.refreshSource}
              hint={t.refreshSourceHint}
              onPress={() => {
                setCloneMenuDraft(null);
                handleSyncPackage(cloneMenuDraft.packageName);
              }}
            />
            <MenuActionRow
              label={t.clearData}
              hint={t.clearDataHint}
              onPress={() => handleCleanCloneRequest(cloneMenuDraft)}
            />
            <MenuActionRow
              label={t.remove}
              hint={t.removeHint}
              danger
              onPress={() => handleDeleteCloneRequest(cloneMenuDraft)}
            />
          </>
        ) : null}
      </SheetModal>

      <SheetModal visible={toolsVisible} onClose={() => setToolsVisible(false)}>
        <SheetHeader
          title={t.settings}
          subtitle={t.settingsSubtitle}
          onClose={() => setToolsVisible(false)}
        />

        <MenuActionRow
          label={refreshing ? t.refreshing : t.refresh}
          hint={t.refreshHint}
          disabled={refreshing || busyAction !== null}
          onPress={() => {
            refreshAll(selectedCloneId);
          }}
        />
        <MenuActionRow
          label={t.language}
          hint={`${currentLanguage.label} - ${currentLanguage.nativeName}`}
          disabled={busyAction !== null}
          onPress={() => {
            setToolsVisible(false);
            setLanguagePickerVisible(true);
          }}
        />
        {selectedClone ? (
          <MenuActionRow
            label={t.refreshSelectedApp}
            hint={selectedClone.displayName}
            disabled={busyAction !== null}
            onPress={() => {
              handleSyncPackage(selectedClone.packageName);
            }}
          />
        ) : null}

        <View style={styles.statusPanel}>
          <InfoPill label={t.apps} value={String(clones.length)} />
          <InfoPill
            label={t.storage}
            value={
              diagnostics ? formatBytes(diagnostics.storage.freeBytes) : '...'
            }
          />
          <InfoPill
            label={t.engine}
            value={diagnostics?.hooks.engineReady ? t.ready : t.check}
          />
        </View>
      </SheetModal>

      <SheetModal
        visible={languagePickerVisible}
        onClose={() => setLanguagePickerVisible(false)}
      >
        <SheetHeader
          title={t.languageTitle}
          subtitle={t.languageSubtitle}
          onClose={() => setLanguagePickerVisible(false)}
        />

        <ScrollView
          style={styles.sheetScroll}
          showsVerticalScrollIndicator={false}
        >
          <SectionLabel label={t.selectLanguage} />
          {APP_LANGUAGE_OPTIONS.map(option => (
            <MenuActionRow
              key={option.code}
              label={option.label}
              hint={
                option.code === languageCode
                  ? `${option.nativeName} - ${t.currentLanguage}`
                  : option.nativeName
              }
              disabled={busyAction !== null}
              onPress={() => {
                handleSelectLanguage(option.code);
              }}
            />
          ))}
        </ScrollView>
      </SheetModal>

      <NameModal
        visible={renameDraft !== null}
        title={t.renameTitle}
        subtitle={renameDraft ? renameDraft.packageName : ''}
        value={renameName}
        placeholder={renameDraft?.displayName ?? ''}
        cancelLabel={t.cancel}
        submitLabel={busyAction?.startsWith('rename:') ? t.saving : t.save}
        disabled={busyAction !== null}
        onChangeText={setRenameName}
        onCancel={() => {
          if (busyAction === null) {
            setRenameDraft(null);
            setRenameName('');
          }
        }}
        onSubmit={() => {
          handleConfirmRename();
        }}
      />
    </SafeAreaView>
  );
}

function resolvePackageLabel(
  packageName: string,
  hostApps: ReadonlyArray<HostApp>,
  importedApps: ReadonlyArray<ImportedApp>,
) {
  return (
    importedApps.find(app => app.packageName === packageName)?.displayName ??
    hostApps.find(app => app.package === packageName)?.label ??
    packageName
  );
}

function formatTimestamp(
  value: number | null,
  languageCode: AppLanguageCode,
  neverLabel: string,
) {
  if (!value) {
    return neverLabel;
  }

  return new Date(value).toLocaleDateString(
    resolveAppLanguageOption(languageCode).locale,
    {
      day: '2-digit',
      month: '2-digit',
    },
  );
}

function formatCloneStorage(clone: CloneInstance) {
  if (clone.storageBytes <= 0) {
    return '0 B';
  }

  return formatBytes(clone.storageBytes);
}

function readinessDotStyle(readinessState: string) {
  switch (readinessState) {
    case 'not_initialized':
    case 'initializing':
      return styles.tileDotPending;
    case 'limited_compatibility':
    case 'attention':
      return styles.tileDotWarning;
    default:
      return styles.tileDotReady;
  }
}

function SecretZoneTile({
  label,
  tileStyle,
  onPress,
}: {
  label: string;
  tileStyle: StyleProp<ViewStyle>;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.launcherTile,
        tileStyle,
        pressed ? styles.tilePressed : null,
      ]}
    >
      <View style={styles.secretIconWrap}>
        <View style={styles.secretShield}>
          <View style={styles.secretKeyhole} />
        </View>
      </View>
      <Text style={styles.tileLabel} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

function CloneTile({
  clone,
  busy,
  tileStyle,
  onPress,
  onLongPress,
}: {
  clone: CloneInstance;
  busy: boolean;
  tileStyle: StyleProp<ViewStyle>;
  onPress: () => void;
  onLongPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={220}
      disabled={busy}
      style={({ pressed }) => [
        styles.launcherTile,
        tileStyle,
        busy ? styles.tileDisabled : null,
        pressed && !busy ? styles.tilePressed : null,
      ]}
    >
      <View style={styles.appIconSlot}>
        <AppIcon uri={clone.icon} size={48} radius={14} />
        <View
          style={[styles.tileDot, readinessDotStyle(clone.readinessState)]}
        />
        {busy ? (
          <View style={styles.tileBusyOverlay}>
            <ActivityIndicator color={COLORS.text} />
          </View>
        ) : null}
      </View>
      <Text style={styles.tileLabel} numberOfLines={1}>
        {clone.displayName}
      </Text>
    </Pressable>
  );
}

function AddAppTile({
  label,
  disabled,
  tileStyle,
  onPress,
}: {
  label: string;
  disabled: boolean;
  tileStyle: StyleProp<ViewStyle>;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.launcherTile,
        tileStyle,
        disabled ? styles.tileDisabled : null,
        pressed && !disabled ? styles.tilePressed : null,
      ]}
    >
      <View style={styles.addIcon}>
        <Text style={styles.addIconText}>+</Text>
      </View>
      <Text style={styles.tileLabel} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

function AppIcon({
  uri,
  size,
  radius,
}: {
  uri: string;
  size: number;
  radius: number;
}) {
  if (!uri) {
    return (
      <View
        style={[
          styles.fallbackIcon,
          { width: size, height: size, borderRadius: radius },
        ]}
      >
        <Text style={styles.fallbackIconText}>A</Text>
      </View>
    );
  }

  return (
    <Image
      source={{ uri }}
      style={{ width: size, height: size, borderRadius: radius }}
    />
  );
}

function NoticeBanner({
  kind,
  message,
}: {
  kind: 'success' | 'error';
  message: string;
}) {
  return (
    <View
      style={[
        styles.noticeBanner,
        kind === 'success' ? styles.noticeSuccess : styles.noticeError,
      ]}
    >
      <Text
        style={[
          styles.noticeText,
          kind === 'success'
            ? styles.noticeTextSuccess
            : styles.noticeTextError,
        ]}
      >
        {message}
      </Text>
    </View>
  );
}

function SheetModal({
  visible,
  onClose,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.sheetBackdrop}>
        <Pressable style={styles.sheetDismissArea} onPress={onClose} />
        <View style={styles.sheetCard}>{children}</View>
      </View>
    </Modal>
  );
}

function SheetHeader({
  title,
  subtitle,
  icon,
  onClose,
}: {
  title: string;
  subtitle: string;
  icon?: string;
  onClose: () => void;
}) {
  return (
    <View style={styles.sheetHeader}>
      {icon ? <AppIcon uri={icon} size={48} radius={14} /> : null}
      <View style={styles.sheetHeaderText}>
        <Text style={styles.sheetTitle} numberOfLines={1}>
          {title}
        </Text>
        <Text style={styles.sheetSubtitle} numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
      <Pressable
        onPress={onClose}
        hitSlop={10}
        style={({ pressed }) => [
          styles.closeButton,
          pressed ? styles.closeButtonPressed : null,
        ]}
      >
        <Text style={styles.closeButtonText}>×</Text>
      </Pressable>
    </View>
  );
}

function SectionLabel({ label }: { label: string }) {
  return <Text style={styles.sectionLabel}>{label}</Text>;
}

function EmptyText({ children }: { children: ReactNode }) {
  return <Text style={styles.emptyText}>{children}</Text>;
}

function PickerRow({
  icon,
  title,
  subtitle,
  note,
  disabled,
  busy,
  onPress,
}: {
  icon: string;
  title: string;
  subtitle: string;
  note: string;
  disabled: boolean;
  busy: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.pickerRow,
        disabled ? styles.rowDisabled : null,
        pressed && !disabled ? styles.rowPressed : null,
      ]}
    >
      <AppIcon uri={icon} size={48} radius={14} />
      <View style={styles.pickerTextWrap}>
        <Text style={styles.pickerTitle} numberOfLines={1}>
          {title}
        </Text>
        <Text style={styles.pickerSubtitle} numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
      <View style={styles.pickerAction}>
        {busy ? (
          <ActivityIndicator color={COLORS.text} size="small" />
        ) : (
          <Text style={styles.pickerActionText}>{note}</Text>
        )}
      </View>
    </Pressable>
  );
}

function MenuActionRow({
  label,
  hint,
  onPress,
  disabled,
  danger,
}: {
  label: string;
  hint: string;
  onPress: () => void;
  disabled?: boolean;
  danger?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.menuRow,
        danger ? styles.menuRowDanger : null,
        disabled ? styles.rowDisabled : null,
        pressed && !disabled ? styles.rowPressed : null,
      ]}
    >
      <View style={styles.menuTextWrap}>
        <Text
          style={[styles.menuTitle, danger ? styles.menuTitleDanger : null]}
          numberOfLines={1}
        >
          {label}
        </Text>
        <Text style={styles.menuHint} numberOfLines={1}>
          {hint}
        </Text>
      </View>
      <Text style={[styles.menuArrow, danger ? styles.menuTitleDanger : null]}>
        ›
      </Text>
    </Pressable>
  );
}

function InfoPill({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.infoPill}>
      <Text style={styles.infoValue} numberOfLines={1}>
        {value}
      </Text>
      <Text style={styles.infoLabel} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

function DialogButton({
  label,
  onPress,
  disabled,
  subtle,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  subtle?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.dialogButton,
        subtle ? styles.dialogButtonSubtle : styles.dialogButtonPrimary,
        disabled ? styles.rowDisabled : null,
        pressed && !disabled ? styles.dialogButtonPressed : null,
      ]}
    >
      <Text
        style={[
          styles.dialogButtonText,
          subtle ? styles.dialogButtonTextSubtle : styles.dialogButtonTextMain,
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function NameModal({
  visible,
  title,
  subtitle,
  value,
  placeholder,
  cancelLabel,
  submitLabel,
  disabled,
  onChangeText,
  onCancel,
  onSubmit,
}: {
  visible: boolean;
  title: string;
  subtitle: string;
  value: string;
  placeholder: string;
  cancelLabel: string;
  submitLabel: string;
  disabled: boolean;
  onChangeText: (value: string) => void;
  onCancel: () => void;
  onSubmit: () => void;
}) {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCancel}
    >
      <View style={styles.dialogBackdrop}>
        <View style={styles.dialogCard}>
          <Text style={styles.dialogTitle}>{title}</Text>
          <Text style={styles.dialogSubtitle} numberOfLines={1}>
            {subtitle}
          </Text>
          <TextInput
            autoCorrect={false}
            maxLength={40}
            placeholder={placeholder}
            placeholderTextColor={COLORS.textMuted}
            style={styles.dialogInput}
            value={value}
            onChangeText={onChangeText}
            selectionColor={COLORS.accent}
          />
          <View style={styles.dialogActions}>
            <DialogButton
              label={cancelLabel}
              onPress={onCancel}
              disabled={disabled}
              subtle
            />
            <DialogButton
              label={submitLabel}
              onPress={onSubmit}
              disabled={disabled}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const shadow = {
  shadowColor: '#000000',
  shadowOffset: { width: 0, height: 12 },
  shadowOpacity: 0.25,
  shadowRadius: 20,
  elevation: 7,
};

const tileBase: StyleProp<ViewStyle> = {
  borderRadius: 12,
  backgroundColor: COLORS.surface,
  alignItems: 'center',
  justifyContent: 'center',
  paddingHorizontal: 8,
  paddingTop: 12,
  paddingBottom: 10,
  gap: 8,
  ...shadow,
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  scrollView: {
    flex: 1,
  },
  unsupportedRoot: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 26,
    backgroundColor: COLORS.background,
  },
  unsupportedTitle: {
    fontSize: 34,
    lineHeight: 40,
    fontWeight: '800',
    color: COLORS.text,
  },
  unsupportedBody: {
    marginTop: 10,
    fontSize: 16,
    lineHeight: 23,
    color: COLORS.textSoft,
  },
  headerBar: {
    minHeight: 92,
    paddingHorizontal: 24,
    paddingTop: 18,
    paddingBottom: 18,
    backgroundColor: COLORS.header,
    borderBottomWidth: 1,
    borderBottomColor: '#171717',
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
  },
  headerTitle: {
    fontSize: 32,
    lineHeight: 38,
    color: COLORS.text,
    fontWeight: '800',
    letterSpacing: 0,
  },
  headerMenuButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
  },
  headerMenuButtonPressed: {
    backgroundColor: COLORS.surfacePressed,
  },
  headerMenuText: {
    color: COLORS.text,
    fontSize: 38,
    lineHeight: 40,
    fontWeight: '800',
    marginTop: -3,
  },
  launcherContent: {
    minHeight: '100%',
    paddingHorizontal: LAUNCHER_HORIZONTAL_PADDING,
    paddingTop: 24,
    paddingBottom: 48,
    backgroundColor: COLORS.background,
    gap: 14,
  },
  launcherGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: LAUNCHER_COLUMN_GAP,
    rowGap: 18,
    alignItems: 'flex-start',
  },
  launcherTile: tileBase,
  tilePressed: {
    backgroundColor: COLORS.surfacePressed,
    transform: [{ scale: 0.97 }],
  },
  tileDisabled: {
    opacity: 0.55,
  },
  secretIconWrap: {
    height: 50,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secretShield: {
    width: 48,
    height: 48,
    borderTopLeftRadius: 15,
    borderTopRightRadius: 15,
    borderBottomLeftRadius: 23,
    borderBottomRightRadius: 23,
    backgroundColor: COLORS.accent,
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ scaleX: 0.9 }],
  },
  secretKeyhole: {
    width: 10,
    height: 23,
    borderRadius: 8,
    backgroundColor: COLORS.background,
  },
  appIconSlot: {
    width: 54,
    height: 50,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileDot: {
    position: 'absolute',
    right: 1,
    bottom: 2,
    width: 13,
    height: 13,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: COLORS.surface,
  },
  tileDotReady: {
    backgroundColor: COLORS.success,
  },
  tileDotPending: {
    backgroundColor: COLORS.warning,
  },
  tileDotWarning: {
    backgroundColor: COLORS.danger,
  },
  tileBusyOverlay: {
    position: 'absolute',
    inset: 0,
    borderRadius: 18,
    backgroundColor: 'rgba(0, 0, 0, 0.44)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileLabel: {
    alignSelf: 'stretch',
    color: COLORS.textSoft,
    fontSize: 16,
    lineHeight: 20,
    textAlign: 'center',
    fontWeight: '400',
    letterSpacing: 0,
  },
  addIcon: {
    width: 50,
    height: 50,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addIconText: {
    color: COLORS.text,
    fontSize: 52,
    lineHeight: 52,
    fontWeight: '200',
    marginTop: -5,
  },
  fallbackIcon: {
    backgroundColor: COLORS.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fallbackIconText: {
    color: COLORS.text,
    fontSize: 20,
    lineHeight: 24,
    fontWeight: '800',
  },
  noticeBanner: {
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
  },
  noticeSuccess: {
    backgroundColor: '#152719',
    borderColor: '#24462c',
  },
  noticeError: {
    backgroundColor: '#301716',
    borderColor: '#572522',
  },
  noticeText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '700',
  },
  noticeTextSuccess: {
    color: COLORS.success,
  },
  noticeTextError: {
    color: '#ff918b',
  },
  sheetBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: COLORS.overlay,
  },
  sheetDismissArea: {
    flex: 1,
  },
  sheetCard: {
    maxHeight: '88%',
    backgroundColor: '#181818',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 28,
    gap: 14,
    borderTopWidth: 1,
    borderColor: COLORS.borderStrong,
  },
  sheetHeader: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  sheetHeaderText: {
    flex: 1,
    gap: 2,
  },
  sheetTitle: {
    fontSize: 25,
    lineHeight: 31,
    color: COLORS.text,
    fontWeight: '800',
    letterSpacing: 0,
  },
  sheetSubtitle: {
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.textMuted,
  },
  closeButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.surface,
  },
  closeButtonPressed: {
    backgroundColor: COLORS.surfacePressed,
  },
  closeButtonText: {
    color: COLORS.text,
    fontSize: 27,
    lineHeight: 29,
    fontWeight: '300',
    marginTop: -2,
  },
  searchShell: {
    minHeight: 52,
    borderRadius: 10,
    paddingHorizontal: 14,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  searchIcon: {
    color: COLORS.textMuted,
    fontSize: 19,
    lineHeight: 19,
  },
  searchInput: {
    flex: 1,
    color: COLORS.text,
    fontSize: 16,
    lineHeight: 21,
    paddingVertical: 12,
  },
  sheetScroll: {
    maxHeight: 470,
  },
  sectionLabel: {
    marginTop: 8,
    marginBottom: 8,
    color: COLORS.textMuted,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0,
  },
  emptyText: {
    color: COLORS.textMuted,
    fontSize: 14,
    lineHeight: 20,
    paddingVertical: 12,
  },
  pickerRow: {
    minHeight: 72,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 10,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 10,
  },
  pickerTextWrap: {
    flex: 1,
    gap: 3,
  },
  pickerTitle: {
    color: COLORS.text,
    fontSize: 16,
    lineHeight: 20,
    fontWeight: '700',
  },
  pickerSubtitle: {
    color: COLORS.textMuted,
    fontSize: 12,
    lineHeight: 16,
  },
  pickerAction: {
    minWidth: 72,
    minHeight: 34,
    borderRadius: 17,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.surfaceRaised,
  },
  pickerActionText: {
    color: COLORS.textSoft,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
  },
  rowPressed: {
    backgroundColor: COLORS.surfacePressed,
  },
  rowDisabled: {
    opacity: 0.55,
  },
  cloneInfoGrid: {
    flexDirection: 'row',
    gap: 10,
  },
  statusPanel: {
    flexDirection: 'row',
    gap: 10,
  },
  infoPill: {
    flex: 1,
    minHeight: 74,
    borderRadius: 10,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 12,
    paddingVertical: 12,
    justifyContent: 'center',
    gap: 4,
  },
  infoValue: {
    color: COLORS.text,
    fontSize: 16,
    lineHeight: 20,
    fontWeight: '800',
  },
  infoLabel: {
    color: COLORS.textMuted,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
  },
  menuRow: {
    minHeight: 70,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  menuRowDanger: {
    backgroundColor: '#2a1716',
    borderColor: '#4b2522',
  },
  menuTextWrap: {
    flex: 1,
    gap: 4,
  },
  menuTitle: {
    color: COLORS.text,
    fontSize: 16,
    lineHeight: 20,
    fontWeight: '800',
  },
  menuTitleDanger: {
    color: '#ff918b',
  },
  menuHint: {
    color: COLORS.textMuted,
    fontSize: 13,
    lineHeight: 18,
  },
  menuArrow: {
    color: COLORS.textMuted,
    fontSize: 26,
    lineHeight: 26,
    fontWeight: '300',
  },
  dialogBackdrop: {
    flex: 1,
    backgroundColor: COLORS.overlay,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  dialogCard: {
    width: '100%',
    borderRadius: 18,
    backgroundColor: '#181818',
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingHorizontal: 18,
    paddingVertical: 18,
    gap: 12,
  },
  dialogTitle: {
    color: COLORS.text,
    fontSize: 25,
    lineHeight: 31,
    fontWeight: '800',
  },
  dialogSubtitle: {
    color: COLORS.textMuted,
    fontSize: 14,
    lineHeight: 20,
  },
  dialogInput: {
    minHeight: 52,
    borderRadius: 10,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 14,
    color: COLORS.text,
    fontSize: 16,
  },
  dialogInputTall: {
    minHeight: 86,
    paddingTop: 14,
    textAlignVertical: 'top',
  },
  dialogActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
  },
  dialogButton: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dialogButtonPrimary: {
    backgroundColor: COLORS.text,
  },
  dialogButtonSubtle: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  dialogButtonPressed: {
    opacity: 0.88,
  },
  dialogButtonText: {
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '800',
  },
  dialogButtonTextMain: {
    color: COLORS.background,
  },
  dialogButtonTextSubtle: {
    color: COLORS.text,
  },
});

export default App;
