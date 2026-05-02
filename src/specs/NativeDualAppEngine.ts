import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

export type CompatibilityProfile = Readonly<{
  packagePattern: string;
  label: string;
  requiresGms: boolean;
  needsNativeHook: boolean;
  altLaunchFlow: boolean;
  knownBroken: boolean;
  knownIssues: ReadonlyArray<string>;
  hookFlags: ReadonlyArray<string>;
}>;

export type HostApp = Readonly<{
  package: string;
  label: string;
  version: string;
  icon: string;
  sourceType: string;
  splitApk: boolean;
  abi: string;
  managedCloneCount: number;
  compatibilityProfile: CompatibilityProfile;
}>;

export type ImportedApp = Readonly<{
  packageName: string;
  displayName: string;
  icon: string;
  versionName: string;
  sourceType: string;
  sourceRef: string;
  splitApk: boolean;
  abi: string;
  importedAt: number;
  lastSyncedAt: number;
  cloneCount: number;
  compatibilityProfile: CompatibilityProfile;
}>;

export type CloneInstance = Readonly<{
  instanceId: string;
  packageName: string;
  virtualUserId: number;
  displayName: string;
  icon: string;
  state: string;
  readinessState: string;
  readinessLabel: string;
  readinessHint: string;
  storageBytes: number;
  createdAt: number;
  lastLaunchAt: number | null;
  compatFlags: ReadonlyArray<string>;
  sourceType: string;
  compatibilityProfile: CompatibilityProfile;
}>;

export type LaunchResult = Readonly<{
  success: boolean;
  message: string;
  instanceId: string;
  packageName: string;
  virtualUserId: number;
  routedVia: string;
}>;

export type SyncResult = Readonly<{
  packageName: string;
  updatedClones: number;
  failedClones: number;
  succeeded: boolean;
  message: string;
  sourceType: string;
}>;

export type HookStatus = Readonly<{
  engineReady: boolean;
  is64Bit: boolean;
  supportsGms: boolean;
  registeredUsers: ReadonlyArray<number>;
  recentLogCount: number;
}>;

export type StorageStatus = Readonly<{
  virtualRoot: string;
  externalRoot: string;
  totalBytes: number;
  freeBytes: number;
  importedApps: number;
  cloneCount: number;
}>;

export type PermissionStatus = Readonly<{
  name: string;
  granted: boolean;
  kind: string;
}>;

export type DeviceInfoStatus = Readonly<{
  brand: string;
  manufacturer: string;
  model: string;
  sdkInt: number;
  supportedAbis: ReadonlyArray<string>;
  hostPackage: string;
}>;

export type EngineHealthReport = Readonly<{
  hooks: HookStatus;
  storage: StorageStatus;
  permissions: ReadonlyArray<PermissionStatus>;
  lastError: string | null;
  deviceInfo: DeviceInfoStatus;
  selectedClone: CloneInstance | null;
  selectedImport: ImportedApp | null;
  compatibilityProfile: CompatibilityProfile | null;
  warnings: ReadonlyArray<string>;
  recentLogs: ReadonlyArray<string>;
}>;

export interface Spec extends TurboModule {
  getAppLanguage(): Promise<string>;
  setAppLanguage(languageCode: string): Promise<string>;
  listCloneableApps(): Promise<ReadonlyArray<HostApp>>;
  listImportedApps(): Promise<ReadonlyArray<ImportedApp>>;
  importHostApp(packageName: string): Promise<ImportedApp>;
  createClone(
    packageName: string,
    displayName: string | null,
  ): Promise<CloneInstance>;
  renameClone(instanceId: string, displayName: string): Promise<CloneInstance>;
  cleanCloneData(instanceId: string): Promise<CloneInstance>;
  launchClone(instanceId: string): Promise<LaunchResult>;
  listClones(): Promise<ReadonlyArray<CloneInstance>>;
  deleteClone(instanceId: string): Promise<void>;
  syncHostUpdate(packageName: string): Promise<SyncResult>;
  getDiagnostics(instanceId: string | null): Promise<EngineHealthReport>;
}

export default TurboModuleRegistry.getEnforcing<Spec>('DualAppEngine');
