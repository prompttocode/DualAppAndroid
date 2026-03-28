import {
  startTransition,
  useDeferredValue,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Platform,
  Pressable,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import DualAppEngine, {
  type CloneInstance,
  type EngineHealthReport,
  type HostApp,
  type ImportedApp,
} from './src/native/DualAppEngine';
import {formatBytes, formatDateTime, joinFlags} from './src/utils/format';

type TabKey = 'apps' | 'clones' | 'details' | 'diagnostics';

function App() {
  if (Platform.OS !== 'android') {
    return (
      <SafeAreaView style={styles.unsupportedRoot}>
        <StatusBar barStyle="light-content" />
        <Text style={styles.unsupportedTitle}>DualApp is Android-only</Text>
        <Text style={styles.unsupportedBody}>
          Virtualized cloning depends on native Android container hooks. This shell stays here so
          the product can share branding and docs across platforms, but cloning is intentionally
          out of scope on iOS.
        </Text>
      </SafeAreaView>
    );
  }

  return <AndroidApp />;
}

function AndroidApp() {
  const [activeTab, setActiveTab] = useState<TabKey>('apps');
  const [hostApps, setHostApps] = useState<ReadonlyArray<HostApp>>([]);
  const [importedApps, setImportedApps] = useState<ReadonlyArray<ImportedApp>>([]);
  const [clones, setClones] = useState<ReadonlyArray<CloneInstance>>([]);
  const [diagnostics, setDiagnostics] = useState<EngineHealthReport | null>(null);
  const [selectedCloneId, setSelectedCloneId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [apkPath, setApkPath] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const deferredSearch = useDeferredValue(searchQuery.trim().toLowerCase());

  const selectedClone = clones.find(clone => clone.instanceId === selectedCloneId) ?? null;

  const filteredHostApps = deferredSearch
    ? hostApps.filter(app => {
        return (
          app.label.toLowerCase().includes(deferredSearch) ||
          app.package.toLowerCase().includes(deferredSearch)
        );
      })
    : hostApps;

  const filteredImportedApps = deferredSearch
    ? importedApps.filter(app => {
        return (
          app.displayName.toLowerCase().includes(deferredSearch) ||
          app.packageName.toLowerCase().includes(deferredSearch)
        );
      })
    : importedApps;

  useEffect(() => {
    void refreshAll();
  }, []);

  useEffect(() => {
    if (selectedCloneId) {
      void refreshDiagnostics(selectedCloneId);
    }
  }, [selectedCloneId]);

  async function refreshAll(instanceId: string | null = selectedCloneId) {
    setRefreshing(true);
    try {
      const [nextHostApps, nextImportedApps, nextClones, nextDiagnostics] = await Promise.all([
        DualAppEngine.listCloneableApps(),
        DualAppEngine.listImportedApps(),
        DualAppEngine.listClones(),
        DualAppEngine.getDiagnostics(instanceId ?? null),
      ]);

      startTransition(() => {
        setHostApps(nextHostApps);
        setImportedApps(nextImportedApps);
        setClones(nextClones);
        setDiagnostics(nextDiagnostics);
        if (instanceId && !nextClones.some(clone => clone.instanceId === instanceId)) {
          setSelectedCloneId(null);
        }
      });
      setErrorMessage(null);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Failed to refresh the engine state.');
    } finally {
      setRefreshing(false);
    }
  }

  async function refreshDiagnostics(instanceId: string | null) {
    try {
      const nextDiagnostics = await DualAppEngine.getDiagnostics(instanceId);
      setDiagnostics(nextDiagnostics);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Failed to load diagnostics.');
    }
  }

  async function runAction(label: string, action: () => Promise<void>) {
    setBusyAction(label);
    try {
      await action();
      setErrorMessage(null);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : `Action failed: ${label}`);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleCreateCloneFromHost(packageName: string) {
    await runAction(`clone:${packageName}`, async () => {
      await DualAppEngine.createClone(packageName);
      const latestClones = await DualAppEngine.listClones();
      setClones(latestClones);
      const newestClone = latestClones[0];
      if (newestClone) {
        setSelectedCloneId(newestClone.instanceId);
      }
      await refreshAll(newestClone?.instanceId ?? null);
      startTransition(() => setActiveTab('clones'));
    });
  }

  async function handleImportApk() {
    const trimmed = apkPath.trim();
    if (!trimmed) {
      setErrorMessage('Enter an absolute APK path or a directory containing split APK files.');
      return;
    }

    await runAction('import-apk', async () => {
      await DualAppEngine.importApk(trimmed);
      setApkPath('');
      await refreshAll();
    });
  }

  async function handleCreateCloneFromImported(packageName: string) {
    await runAction(`clone-imported:${packageName}`, async () => {
      const clone = await DualAppEngine.createClone(packageName);
      setSelectedCloneId(clone.instanceId);
      await refreshAll(clone.instanceId);
      startTransition(() => setActiveTab('clones'));
    });
  }

  async function handleLaunchClone(instanceId: string) {
    await runAction(`launch:${instanceId}`, async () => {
      await DualAppEngine.launchClone(instanceId);
      await refreshAll(instanceId);
    });
  }

  async function handleDeleteClone(instanceId: string) {
    await runAction(`delete:${instanceId}`, async () => {
      await DualAppEngine.deleteClone(instanceId);
      if (selectedCloneId === instanceId) {
        setSelectedCloneId(null);
      }
      await refreshAll(selectedCloneId === instanceId ? null : selectedCloneId);
    });
  }

  async function handleSyncPackage(packageName: string) {
    await runAction(`sync:${packageName}`, async () => {
      await DualAppEngine.syncHostUpdate(packageName);
      await refreshAll(selectedCloneId);
    });
  }

  return (
    <SafeAreaView style={styles.root}>
      <StatusBar barStyle="light-content" />
      <View style={styles.hero}>
        <View style={styles.heroTextWrap}>
          <Text style={styles.heroKicker}>DualApp Lab</Text>
          <Text style={styles.heroTitle}>Parallel app cloning with virtual users</Text>
          <Text style={styles.heroSubtitle}>
            Host apps are discovered from Android, imported sources stay persisted locally, and each
            clone maps to a dedicated BlackBox user sandbox.
          </Text>
        </View>
        <View style={styles.heroStats}>
          <MetricCard label="Host apps" value={String(hostApps.length)} />
          <MetricCard label="Imported" value={String(importedApps.length)} />
          <MetricCard label="Clones" value={String(clones.length)} />
        </View>
      </View>

      <View style={styles.toolbar}>
        <TextInput
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="Search label or package"
          placeholderTextColor="#74879a"
          style={styles.searchInput}
          value={searchQuery}
          onChangeText={setSearchQuery}
        />
        <Pressable
          onPress={() => void refreshAll()}
          style={({pressed}) => [styles.refreshButton, pressed && styles.pressed]}>
          <Text style={styles.refreshButtonText}>{refreshing ? 'Refreshing...' : 'Refresh'}</Text>
        </Pressable>
      </View>

      <View style={styles.tabs}>
        {(['apps', 'clones', 'details', 'diagnostics'] as const).map(tab => (
          <Pressable
            key={tab}
            onPress={() => setActiveTab(tab)}
            style={[
              styles.tabButton,
              activeTab === tab ? styles.tabButtonActive : null,
            ]}>
            <Text style={[styles.tabLabel, activeTab === tab ? styles.tabLabelActive : null]}>
              {tab.toUpperCase()}
            </Text>
          </Pressable>
        ))}
      </View>

      {errorMessage ? (
        <View style={styles.errorBanner}>
          <Text style={styles.errorBannerTitle}>Latest issue</Text>
          <Text style={styles.errorBannerText}>{errorMessage}</Text>
        </View>
      ) : null}

      {activeTab === 'apps' ? (
        <ScrollView
          style={styles.content}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refreshAll()} />}>
          <Panel title="Import APK or split bundle">
            <Text style={styles.panelHint}>
              Enter an absolute path to an APK file or a directory containing split APK files.
            </Text>
            <View style={styles.inlineRow}>
              <TextInput
                autoCapitalize="none"
                autoCorrect={false}
                placeholder="/storage/emulated/0/Download/app.apk"
                placeholderTextColor="#74879a"
                style={styles.pathInput}
                value={apkPath}
                onChangeText={setApkPath}
              />
              <ActionButton
                label={busyAction === 'import-apk' ? 'Importing...' : 'Import APK'}
                onPress={() => void handleImportApk()}
                disabled={busyAction !== null}
              />
            </View>
          </Panel>

          <Panel title="Imported sources">
            {filteredImportedApps.length === 0 ? (
              <EmptyState body="Imported APK sources will stay here even before you create the first clone." />
            ) : (
              filteredImportedApps.map(app => (
                <SourceCard
                  key={`imported-${app.packageName}-${app.sourceRef}`}
                  icon={app.icon}
                  title={app.displayName}
                  subtitle={app.packageName}
                  badges={[
                    app.sourceType.toUpperCase(),
                    app.splitApk ? 'SPLIT' : 'SINGLE',
                    `${app.cloneCount} clones`,
                  ]}
                  meta={[
                    `Version ${app.versionName}`,
                    `ABI ${app.abi}`,
                    `Imported ${formatDateTime(app.importedAt)}`,
                  ]}
                  warning={app.compatibilityProfile.knownBroken ? app.compatibilityProfile.knownIssues[0] : undefined}
                  primaryLabel="Create clone"
                  onPrimaryPress={() => void handleCreateCloneFromImported(app.packageName)}
                  secondaryLabel="Sync"
                  onSecondaryPress={() => void handleSyncPackage(app.packageName)}
                  busy={busyAction === `clone-imported:${app.packageName}` || busyAction === `sync:${app.packageName}`}
                />
              ))
            )}
          </Panel>

          <Panel title="Installed host apps">
            {filteredHostApps.length === 0 ? (
              <EmptyState body="No launchable host apps matched the current search." />
            ) : (
              filteredHostApps.map(app => (
                <SourceCard
                  key={app.package}
                  icon={app.icon}
                  title={app.label}
                  subtitle={app.package}
                  badges={[
                    app.sourceType.toUpperCase(),
                    app.splitApk ? 'SPLIT' : 'SINGLE',
                    `${app.managedCloneCount} managed`,
                  ]}
                  meta={[`Version ${app.version}`, `ABI ${app.abi}`]}
                  warning={app.compatibilityProfile.knownBroken ? app.compatibilityProfile.knownIssues[0] : undefined}
                  primaryLabel="Create clone"
                  onPrimaryPress={() => void handleCreateCloneFromHost(app.package)}
                  busy={busyAction === `clone:${app.package}`}
                />
              ))
            )}
          </Panel>
        </ScrollView>
      ) : null}

      {activeTab === 'clones' ? (
        <FlatList
          style={styles.content}
          contentContainerStyle={styles.listContent}
          data={clones as CloneInstance[]}
          keyExtractor={item => item.instanceId}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refreshAll()} />}
          ListEmptyComponent={<EmptyState body="Create your first clone from the Apps tab." />}
          renderItem={({item}) => (
            <CloneCard
              clone={item}
              selected={selectedCloneId === item.instanceId}
              busy={
                busyAction === `launch:${item.instanceId}` || busyAction === `delete:${item.instanceId}`
              }
              onOpen={() => void handleLaunchClone(item.instanceId)}
              onDetails={() => {
                setSelectedCloneId(item.instanceId);
                startTransition(() => setActiveTab('details'));
              }}
              onDelete={() => void handleDeleteClone(item.instanceId)}
            />
          )}
        />
      ) : null}

      {activeTab === 'details' ? (
        <ScrollView
          style={styles.content}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refreshAll(selectedCloneId)} />}>
          {selectedClone ? (
            <>
              <Panel title="Selected clone">
                <CloneHeader clone={selectedClone} />
                <View style={styles.actionRow}>
                  <ActionButton
                    label={busyAction === `launch:${selectedClone.instanceId}` ? 'Launching...' : 'Open clone'}
                    onPress={() => void handleLaunchClone(selectedClone.instanceId)}
                    disabled={busyAction !== null}
                  />
                  <ActionButton
                    label="Sync package"
                    onPress={() => void handleSyncPackage(selectedClone.packageName)}
                    disabled={busyAction !== null}
                    subtle
                  />
                  <ActionButton
                    label={busyAction === `delete:${selectedClone.instanceId}` ? 'Deleting...' : 'Delete'}
                    onPress={() => void handleDeleteClone(selectedClone.instanceId)}
                    disabled={busyAction !== null}
                    danger
                  />
                </View>
              </Panel>

              <Panel title="Metadata">
                <KeyValue label="Instance ID" value={selectedClone.instanceId} />
                <KeyValue label="Package" value={selectedClone.packageName} />
                <KeyValue label="Virtual user" value={String(selectedClone.virtualUserId)} />
                <KeyValue label="Created" value={formatDateTime(selectedClone.createdAt)} />
                <KeyValue label="Last launch" value={formatDateTime(selectedClone.lastLaunchAt)} />
                <KeyValue label="Compat flags" value={joinFlags(selectedClone.compatFlags)} />
              </Panel>

              <Panel title="Compatibility profile">
                <KeyValue
                  label="Profile"
                  value={selectedClone.compatibilityProfile.label}
                />
                <KeyValue
                  label="Requires GMS"
                  value={selectedClone.compatibilityProfile.requiresGms ? 'Yes' : 'No'}
                />
                <KeyValue
                  label="Known broken"
                  value={selectedClone.compatibilityProfile.knownBroken ? 'Yes' : 'No'}
                />
                {selectedClone.compatibilityProfile.knownIssues.map(issue => (
                  <Text key={issue} style={styles.issueText}>
                    {issue}
                  </Text>
                ))}
              </Panel>
            </>
          ) : (
            <EmptyState body="Pick a clone from the Clones tab to inspect instance-specific metadata and actions." />
          )}
        </ScrollView>
      ) : null}

      {activeTab === 'diagnostics' ? (
        <ScrollView
          style={styles.content}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refreshAll(selectedCloneId)} />}>
          {diagnostics ? (
            <>
              <Panel title="Hooks">
                <KeyValue label="Engine ready" value={diagnostics.hooks.engineReady ? 'Yes' : 'No'} />
                <KeyValue label="64-bit host" value={diagnostics.hooks.is64Bit ? 'Yes' : 'No'} />
                <KeyValue label="Supports GMS" value={diagnostics.hooks.supportsGms ? 'Yes' : 'No'} />
                <KeyValue
                  label="Virtual users"
                  value={diagnostics.hooks.registeredUsers.join(', ') || 'none'}
                />
              </Panel>

              <Panel title="Storage">
                <KeyValue label="Virtual root" value={diagnostics.storage.virtualRoot} />
                <KeyValue label="External root" value={diagnostics.storage.externalRoot} />
                <KeyValue label="Total space" value={formatBytes(diagnostics.storage.totalBytes)} />
                <KeyValue label="Free space" value={formatBytes(diagnostics.storage.freeBytes)} />
                <KeyValue label="Imported apps" value={String(diagnostics.storage.importedApps)} />
                <KeyValue label="Clone count" value={String(diagnostics.storage.cloneCount)} />
              </Panel>

              <Panel title="Permissions">
                {diagnostics.permissions.map(permission => (
                  <KeyValue
                    key={permission.name}
                    label={`${permission.name} (${permission.kind})`}
                    value={permission.granted ? 'Granted' : 'Missing'}
                  />
                ))}
              </Panel>

              <Panel title="Warnings">
                {diagnostics.warnings.length > 0 ? (
                  diagnostics.warnings.map(warning => (
                    <Text key={warning} style={styles.issueText}>
                      {warning}
                    </Text>
                  ))
                ) : (
                  <Text style={styles.emptyBody}>No current warnings reported by the wrapper.</Text>
                )}
              </Panel>

              <Panel title="Recent logs">
                {diagnostics.recentLogs.length > 0 ? (
                  diagnostics.recentLogs.map(logLine => (
                    <Text key={logLine} style={styles.logLine}>
                      {logLine}
                    </Text>
                  ))
                ) : (
                  <Text style={styles.emptyBody}>The in-app log buffer is empty.</Text>
                )}
              </Panel>
            </>
          ) : (
            <View style={styles.loadingBlock}>
              <ActivityIndicator color="#1e88e5" size="large" />
            </View>
          )}
        </ScrollView>
      ) : null}
    </SafeAreaView>
  );
}

function MetricCard({label, value}: {label: string; value: string}) {
  return (
    <View style={styles.metricCard}>
      <Text style={styles.metricValue}>{value}</Text>
      <Text style={styles.metricLabel}>{label}</Text>
    </View>
  );
}

function Panel({title, children}: {title: string; children: ReactNode}) {
  return (
    <View style={styles.panel}>
      <Text style={styles.panelTitle}>{title}</Text>
      {children}
    </View>
  );
}

function SourceCard({
  icon,
  title,
  subtitle,
  badges,
  meta,
  warning,
  primaryLabel,
  onPrimaryPress,
  secondaryLabel,
  onSecondaryPress,
  busy,
}: {
  icon: string;
  title: string;
  subtitle: string;
  badges: string[];
  meta: string[];
  warning?: string;
  primaryLabel: string;
  onPrimaryPress: () => void;
  secondaryLabel?: string;
  onSecondaryPress?: () => void;
  busy?: boolean;
}) {
  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <Image source={{uri: icon}} style={styles.icon} />
        <View style={styles.cardHeaderText}>
          <Text style={styles.cardTitle}>{title}</Text>
          <Text style={styles.cardSubtitle}>{subtitle}</Text>
        </View>
      </View>

      <View style={styles.badgeRow}>
        {badges.map(badge => (
          <View key={badge} style={styles.badge}>
            <Text style={styles.badgeText}>{badge}</Text>
          </View>
        ))}
      </View>

      {meta.map(line => (
        <Text key={line} style={styles.metaLine}>
          {line}
        </Text>
      ))}

      {warning ? <Text style={styles.warningText}>{warning}</Text> : null}

      <View style={styles.actionRow}>
        <ActionButton label={busy ? 'Working...' : primaryLabel} onPress={onPrimaryPress} disabled={busy} />
        {secondaryLabel && onSecondaryPress ? (
          <ActionButton label={secondaryLabel} onPress={onSecondaryPress} subtle disabled={busy} />
        ) : null}
      </View>
    </View>
  );
}

function CloneCard({
  clone,
  selected,
  busy,
  onOpen,
  onDetails,
  onDelete,
}: {
  clone: CloneInstance;
  selected: boolean;
  busy: boolean;
  onOpen: () => void;
  onDetails: () => void;
  onDelete: () => void;
}) {
  return (
    <View style={[styles.card, selected ? styles.cardSelected : null]}>
      <CloneHeader clone={clone} />
      <KeyValue label="State" value={clone.state} />
      <KeyValue label="Compat flags" value={joinFlags(clone.compatFlags)} />
      <View style={styles.actionRow}>
        <ActionButton label={busy ? 'Working...' : 'Open'} onPress={onOpen} disabled={busy} />
        <ActionButton label="Details" onPress={onDetails} subtle disabled={busy} />
        <ActionButton label="Delete" onPress={onDelete} danger disabled={busy} />
      </View>
    </View>
  );
}

function CloneHeader({clone}: {clone: CloneInstance}) {
  return (
    <View style={styles.cardHeader}>
      <Image source={{uri: clone.icon}} style={styles.icon} />
      <View style={styles.cardHeaderText}>
        <Text style={styles.cardTitle}>{clone.displayName}</Text>
        <Text style={styles.cardSubtitle}>
          {clone.packageName} · user {clone.virtualUserId}
        </Text>
      </View>
    </View>
  );
}

function ActionButton({
  label,
  onPress,
  disabled,
  subtle,
  danger,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  subtle?: boolean;
  danger?: boolean;
}) {
  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      style={({pressed}) => [
        styles.actionButton,
        subtle ? styles.actionButtonSubtle : null,
        danger ? styles.actionButtonDanger : null,
        disabled ? styles.actionButtonDisabled : null,
        pressed && !disabled ? styles.pressed : null,
      ]}>
      <Text
        style={[
          styles.actionButtonLabel,
          subtle ? styles.actionButtonLabelSubtle : null,
          danger ? styles.actionButtonLabelDanger : null,
        ]}>
        {label}
      </Text>
    </Pressable>
  );
}

function KeyValue({label, value}: {label: string; value: string}) {
  return (
    <View style={styles.keyValueRow}>
      <Text style={styles.keyValueLabel}>{label}</Text>
      <Text style={styles.keyValueValue}>{value}</Text>
    </View>
  );
}

function EmptyState({body}: {body: string}) {
  return (
    <View style={styles.emptyState}>
      <Text style={styles.emptyBody}>{body}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#08111d',
  },
  unsupportedRoot: {
    flex: 1,
    justifyContent: 'center',
    padding: 24,
    backgroundColor: '#08111d',
  },
  unsupportedTitle: {
    color: '#f4f9ff',
    fontSize: 28,
    fontWeight: '700',
    marginBottom: 12,
  },
  unsupportedBody: {
    color: '#9db0c5',
    fontSize: 16,
    lineHeight: 24,
  },
  hero: {
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 18,
    backgroundColor: '#0e1b2f',
  },
  heroTextWrap: {
    marginBottom: 16,
  },
  heroKicker: {
    color: '#56c0ff',
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 1.2,
    marginBottom: 8,
  },
  heroTitle: {
    color: '#f7fbff',
    fontSize: 28,
    fontWeight: '800',
    marginBottom: 8,
  },
  heroSubtitle: {
    color: '#a7bdd3',
    fontSize: 15,
    lineHeight: 22,
  },
  heroStats: {
    flexDirection: 'row',
    gap: 10,
  },
  metricCard: {
    flex: 1,
    backgroundColor: '#12233c',
    borderRadius: 18,
    paddingVertical: 14,
    paddingHorizontal: 12,
  },
  metricValue: {
    color: '#ffffff',
    fontSize: 22,
    fontWeight: '800',
  },
  metricLabel: {
    color: '#86a0bb',
    fontSize: 12,
    marginTop: 6,
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 18,
    paddingVertical: 14,
    backgroundColor: '#08111d',
  },
  searchInput: {
    flex: 1,
    backgroundColor: '#102036',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: '#eef6ff',
  },
  refreshButton: {
    backgroundColor: '#1e88e5',
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  refreshButtonText: {
    color: '#ffffff',
    fontWeight: '700',
  },
  tabs: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 18,
    paddingBottom: 12,
  },
  tabButton: {
    flex: 1,
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: 'center',
    backgroundColor: '#102036',
  },
  tabButtonActive: {
    backgroundColor: '#d9f2ff',
  },
  tabLabel: {
    color: '#a7bdd3',
    fontSize: 12,
    fontWeight: '800',
  },
  tabLabelActive: {
    color: '#123047',
  },
  errorBanner: {
    marginHorizontal: 18,
    marginBottom: 12,
    borderRadius: 18,
    backgroundColor: '#38181e',
    padding: 14,
  },
  errorBannerTitle: {
    color: '#ffb8c4',
    fontSize: 12,
    fontWeight: '800',
    marginBottom: 6,
    textTransform: 'uppercase',
  },
  errorBannerText: {
    color: '#ffd8de',
    fontSize: 14,
    lineHeight: 20,
  },
  content: {
    flex: 1,
  },
  listContent: {
    paddingHorizontal: 18,
    paddingBottom: 28,
    gap: 12,
  },
  panel: {
    marginHorizontal: 18,
    marginBottom: 14,
    borderRadius: 22,
    backgroundColor: '#102036',
    padding: 16,
  },
  panelTitle: {
    color: '#f7fbff',
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 12,
  },
  panelHint: {
    color: '#9db0c5',
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 12,
  },
  inlineRow: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
  },
  pathInput: {
    flex: 1,
    backgroundColor: '#0c1728',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: '#eef6ff',
  },
  card: {
    borderRadius: 18,
    backgroundColor: '#0c1728',
    padding: 14,
    marginBottom: 12,
  },
  cardSelected: {
    borderWidth: 1,
    borderColor: '#56c0ff',
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  cardHeaderText: {
    flex: 1,
  },
  icon: {
    width: 48,
    height: 48,
    borderRadius: 12,
    marginRight: 12,
    backgroundColor: '#19314d',
  },
  cardTitle: {
    color: '#f7fbff',
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 4,
  },
  cardSubtitle: {
    color: '#9db0c5',
    fontSize: 13,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 10,
  },
  badge: {
    borderRadius: 999,
    backgroundColor: '#153559',
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  badgeText: {
    color: '#d9f2ff',
    fontSize: 11,
    fontWeight: '700',
  },
  metaLine: {
    color: '#c0d0e0',
    fontSize: 13,
    marginBottom: 4,
  },
  warningText: {
    color: '#ffc857',
    fontSize: 13,
    lineHeight: 18,
    marginTop: 8,
  },
  actionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 14,
  },
  actionButton: {
    borderRadius: 12,
    backgroundColor: '#1e88e5',
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  actionButtonSubtle: {
    backgroundColor: '#153559',
  },
  actionButtonDanger: {
    backgroundColor: '#561d2a',
  },
  actionButtonDisabled: {
    opacity: 0.6,
  },
  actionButtonLabel: {
    color: '#ffffff',
    fontWeight: '700',
    fontSize: 13,
  },
  actionButtonLabelSubtle: {
    color: '#d9f2ff',
  },
  actionButtonLabelDanger: {
    color: '#ffd7df',
  },
  keyValueRow: {
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#20364f',
  },
  keyValueLabel: {
    color: '#86a0bb',
    fontSize: 12,
    marginBottom: 3,
  },
  keyValueValue: {
    color: '#f2f7fb',
    fontSize: 14,
    lineHeight: 20,
  },
  issueText: {
    color: '#cbd8e6',
    fontSize: 14,
    lineHeight: 21,
    marginBottom: 8,
  },
  logLine: {
    color: '#b9cbe0',
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 6,
    fontFamily: Platform.select({ios: 'Menlo', android: 'monospace', default: 'monospace'}),
  },
  emptyState: {
    borderRadius: 18,
    backgroundColor: '#0c1728',
    padding: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyBody: {
    color: '#9db0c5',
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
  },
  loadingBlock: {
    paddingVertical: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.85,
  },
});

export default App;
