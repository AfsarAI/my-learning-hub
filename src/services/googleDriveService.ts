import type { LearningHubData } from '../types';
import { validateImportedData } from '../utils/validation';

const DRIVE_FILES_API = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3/files';
export const WORKSPACE_FILENAME = 'my-learning-hub-workspace.json';

export class DriveAuthError extends Error {
  status: number;
  constructor(message: string, status = 401) {
    super(message);
    this.name = 'DriveAuthError';
    this.status = status;
  }
}

export interface DriveFileMeta {
  id: string;
  name: string;
  modifiedTime?: string;
}

export function prepareCloudPayload(data: LearningHubData): LearningHubData {
  if (data.settings.syncApiKeyToDrive) {
    return data;
  }
  return {
    ...data,
    settings: {
      ...data.settings,
      youtubeApiKey: '',
    },
  };
}

function authHeaders(accessToken: string): HeadersInit {
  return {
    Authorization: `Bearer ${accessToken}`,
  };
}

async function assertDriveOk(res: Response, actionLabel: string): Promise<void> {
  if (res.ok) return;
  if (res.status === 401) {
    throw new DriveAuthError('Google Drive session expired. Please reconnect to resume cloud sync.', 401);
  }
  let detail = '';
  try {
    const body = (await res.json()) as { error?: { message?: string } };
    detail = body.error?.message ? `: ${body.error.message}` : '';
  } catch {
    // ignore JSON parse error
  }
  if (res.status === 403) {
    throw new DriveAuthError(`Google Drive access denied${detail}`, 403);
  }
  throw new Error(`Google Drive ${actionLabel} failed (${res.status})${detail}`);
}

export async function findWorkspaceFile(accessToken: string): Promise<DriveFileMeta | null> {
  const params = new URLSearchParams({
    spaces: 'appDataFolder',
    q: `name = '${WORKSPACE_FILENAME}' and trashed = false`,
    fields: 'files(id, name, modifiedTime)',
    pageSize: '1',
    orderBy: 'modifiedTime desc',
  });

  const res = await fetch(`${DRIVE_FILES_API}?${params.toString()}`, {
    headers: authHeaders(accessToken),
  });
  await assertDriveOk(res, 'file lookup');

  const json = (await res.json()) as { files?: DriveFileMeta[] };
  return json.files?.[0] ?? null;
}

export async function downloadWorkspace(
  accessToken: string,
  fileId: string
): Promise<LearningHubData> {
  const res = await fetch(`${DRIVE_FILES_API}/${encodeURIComponent(fileId)}?alt=media`, {
    headers: authHeaders(accessToken),
  });
  await assertDriveOk(res, 'download');

  const raw: unknown = await res.json();
  const validated = validateImportedData(raw);
  if (!validated.valid || !validated.data) {
    throw new Error(validated.error || 'Cloud workspace JSON failed schema validation.');
  }
  return validated.data;
}

export async function uploadWorkspace(
  accessToken: string,
  payload: LearningHubData,
  existingFileId?: string
): Promise<DriveFileMeta> {
  const cloudSafeData = prepareCloudPayload(payload);
  const bodyJson = JSON.stringify(cloudSafeData);

  if (existingFileId) {
    const res = await fetch(
      `${DRIVE_UPLOAD_API}/${encodeURIComponent(existingFileId)}?uploadType=media&fields=id,name,modifiedTime`,
      {
        method: 'PATCH',
        headers: {
          ...authHeaders(accessToken),
          'Content-Type': 'application/json; charset=UTF-8',
        },
        body: bodyJson,
      }
    );
    await assertDriveOk(res, 'update');
    return (await res.json()) as DriveFileMeta;
  }

  // Create file inside appDataFolder using multipart/related upload
  const boundary = `mlh_boundary_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const metadata = {
    name: WORKSPACE_FILENAME,
    parents: ['appDataFolder'],
    mimeType: 'application/json',
  };

  const multipartBody =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${bodyJson}\r\n` +
    `--${boundary}--`;

  const res = await fetch(`${DRIVE_UPLOAD_API}?uploadType=multipart&fields=id,name,modifiedTime`, {
    method: 'POST',
    headers: {
      ...authHeaders(accessToken),
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body: multipartBody,
  });

  await assertDriveOk(res, 'create');
  return (await res.json()) as DriveFileMeta;
}
