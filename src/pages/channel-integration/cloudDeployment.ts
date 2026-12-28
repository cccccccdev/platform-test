import type { CloudType, EnvType } from './types';

export const CLOUD_DEPLOY_SEQUENCES = {
  MFB: ['DAILY', 'PRE', 'PROD'],
  BD: ['DAILY', 'PRE', 'PROD'],
  PK: ['DAILY', 'PRE', 'PROD'],
  ALIYUN: ['DAILY', 'PRE', 'PROD'],
  ALIYUN_FRANKFURT: ['DAILY', 'PRE', 'PROD'],
  ONELOOP: ['DAILY', 'PROD'],
  ONELOOP_INFRA: ['DAILY', 'PROD'],
} as const satisfies Record<CloudType, readonly EnvType[]>;

export const groupCloudOptions = (Object.keys(CLOUD_DEPLOY_SEQUENCES) as CloudType[])
  .map(value => ({ value, label: value }));
