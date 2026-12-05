import {
  SettingHeader,
  SettingWrapper,
} from '@affine/component/setting-components';
import { WorkspacePermissionService } from '@affine/core/modules/permissions';
import { PrivateR2Context } from '@affine/core/modules/private-r2/context';
import { WorkspaceService } from '@affine/core/modules/workspace';
import { useI18n } from '@affine/i18n';
import { useLiveData, useService } from '@toeverything/infra';
import { useContext } from 'react';

import { Button } from '@affine/component/ui/button';

import { EnableCloudPanel } from '../preference/enable-cloud';
import { BlobManagementPanel } from './blob-management';
import { DiskSyncPanel } from './disk-sync';
import { DesktopExportPanel } from './export';
import { PrivateStoragePanel } from './private-storage';
import { WorkspaceQuotaPanel } from './workspace-quota';

export const WorkspaceSettingStorage = ({
  onCloseSetting,
}: {
  onCloseSetting: () => void;
}) => {
  const t = useI18n();
  const privateR2 = useContext(PrivateR2Context);
  const transfer = privateR2?.openWorkspaceTransfer;
  const workspace = useService(WorkspaceService).workspace;
  const workspacePermissionService = useService(
    WorkspacePermissionService
  ).permission;
  const isTeam = useLiveData(workspacePermissionService.isTeam$);
  const isOwner = useLiveData(workspacePermissionService.isOwner$);

  const canExport = !isTeam || isOwner;
  return (
    <>
      <SettingHeader
        title={t['Storage']()}
        subtitle={t['com.affine.settings.workspace.storage.subtitle']()}
      />
      {privateR2 && (
        <PrivateStoragePanel
          connection={privateR2}
          workspaceId={workspace.id}
          key={workspace.id}
        />
      )}
      {transfer && (
        <SettingWrapper>
          <h3>工作区迁移</h3>
          <p>
            使用一个文件迁移原生文档、目录、内部链接和附件，不需要转换为
            Markdown。
          </p>
          <Button
            onClick={() =>
              transfer({
                type: 'export',
                id: workspace.id,
                name: workspace.name$.getValue() ?? 'AFFiNE',
              })
            }
          >
            导出迁移包
          </Button>
          <Button onClick={() => transfer({ type: 'import' })}>
            导入迁移包
          </Button>
        </SettingWrapper>
      )}
      {workspace.flavour === 'local' && !environment.privateR2ApiUrl ? (
        <>
          <EnableCloudPanel onCloseSetting={onCloseSetting} />{' '}
          {BUILD_CONFIG.isElectron &&
            BUILD_CONFIG.appBuildType === 'canary' && (
              <SettingWrapper>
                <DiskSyncPanel workspaceId={workspace.id} />
              </SettingWrapper>
            )}
          {BUILD_CONFIG.isElectron && (
            <SettingWrapper>
              <DesktopExportPanel workspace={workspace} />
            </SettingWrapper>
          )}
        </>
      ) : (
        <>
          {isTeam ? (
            <SettingWrapper>
              <WorkspaceQuotaPanel />
            </SettingWrapper>
          ) : null}

          {BUILD_CONFIG.isElectron && canExport && (
            <SettingWrapper>
              <DesktopExportPanel workspace={workspace} />
            </SettingWrapper>
          )}

          {!privateR2 && (
            <SettingWrapper>
              <BlobManagementPanel />
            </SettingWrapper>
          )}
        </>
      )}
    </>
  );
};
