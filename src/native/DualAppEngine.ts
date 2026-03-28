import {Platform} from 'react-native';

import type {
  CloneInstance,
  EngineHealthReport,
  HostApp,
  ImportedApp,
  LaunchResult,
  Spec,
  SyncResult,
} from '../specs/NativeDualAppEngine';

const unsupportedError = () =>
  Promise.reject(new Error('DualAppEngine is only available on Android.'));

const unsupportedModule: Spec = {
  listCloneableApps: unsupportedError as unknown as () => Promise<
    ReadonlyArray<HostApp>
  >,
  listImportedApps: unsupportedError as unknown as () => Promise<
    ReadonlyArray<ImportedApp>
  >,
  importHostApp: unsupportedError as unknown as (
    packageName: string,
  ) => Promise<ImportedApp>,
  importApk: unsupportedError as unknown as (path: string) => Promise<ImportedApp>,
  createClone: unsupportedError as unknown as (
    packageName: string,
  ) => Promise<CloneInstance>,
  launchClone: unsupportedError as unknown as (
    instanceId: string,
  ) => Promise<LaunchResult>,
  listClones: unsupportedError as unknown as () => Promise<
    ReadonlyArray<CloneInstance>
  >,
  deleteClone: unsupportedError as unknown as (instanceId: string) => Promise<void>,
  syncHostUpdate: unsupportedError as unknown as (
    packageName: string,
  ) => Promise<SyncResult>,
  getDiagnostics: unsupportedError as unknown as (
    instanceId: string | null,
  ) => Promise<EngineHealthReport>,
} as Spec;

const DualAppEngine: Spec =
  Platform.OS === 'android'
    ? (require('../specs/NativeDualAppEngine').default as Spec)
    : unsupportedModule;

export default DualAppEngine;
export type {
  CloneInstance,
  EngineHealthReport,
  HostApp,
  ImportedApp,
  LaunchResult,
  SyncResult,
};
