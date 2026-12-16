import { create } from 'zustand';

export type SharedLine = {
  id: string;
  lineName: string;
  line: string;
  skipSsl: boolean;
  crossSiteRequest: boolean;
  enableProxy: boolean;
  proxyServer?: string;
  proxyPort?: number;
  /** X.509 material carried by the Line. Off means the Line has no certificate block. */
  enableCertificate?: boolean;
  /** Our certificate. Optional: the counterparty may only require the private key pair. */
  ourCertificate?: string;
  /** Counterparty certificate. Required when the certificate block is on. */
  peerCertificate?: string;
  /** Our private key. Required when the certificate block is on. */
  ourPrivateKey?: string;
  /** Route this Line through the AWS S3 interface using the X.509 material above. */
  s3Interface?: boolean;
  s3Region?: string;
  trustAnchorArn?: string;
  profileArn?: string;
  roleArn?: string;
  operator: string;
  operationTime: string;
};

export type LineReference = {
  lineId: string;
  party: string;
  account?: string;
  path: string;
};

export function initialSharedLines(channelCode: string): SharedLine[] {
  if (channelCode === 'EVEXIN') {
    return [
      {
        id: 'evexin-primary',
        lineName: 'EVEXIN Primary Gateway',
        line: 'https://api.evexin.com',
        skipSsl: false,
        crossSiteRequest: false,
        enableProxy: false,
        operator: 'Adeleye Adedolapo',
        operationTime: '2026-06-26 08:55:57',
      },
      {
        id: 'evexin-secondary',
        lineName: 'EVEXIN Secondary Gateway',
        line: 'https://api-backup.evexin.com',
        skipSsl: false,
        crossSiteRequest: false,
        enableProxy: false,
        operator: 'Bailly',
        operationTime: '2026-09-09 09:20:00',
      },
      {
        id: 'evexin-status',
        lineName: 'EVEXIN Status Service',
        line: 'https://status.evexin.com',
        skipSsl: false,
        crossSiteRequest: false,
        enableProxy: false,
        operator: 'Bailly',
        operationTime: '2026-09-09 09:25:00',
      },
    ];
  }
  return [{
    id: 'primary',
    lineName: 'PRIMARY',
    line: `https://api.${channelCode.toLowerCase().replaceAll('_', '-')}.com`,
    skipSsl: false,
    crossSiteRequest: false,
    enableProxy: false,
    operator: 'Zhang Wei',
    operationTime: '2026-05-19 14:12:20',
  }];
}

interface ChannelLineStore {
  linesByScope: Record<string, SharedLine[]>;
  setLines: (scopeKey: string, lines: SharedLine[]) => void;
}

export const channelLineScopeKey = (channelCode: string, cloud: string, env: string, party: string, account?: string) =>
  `${channelCode}:${cloud}:${env}:${party}:${account ?? 'PARTY'}`;

export const useChannelLineStore = create<ChannelLineStore>((set) => ({
  linesByScope: {},
  setLines: (scopeKey, lines) => set((state) => ({ linesByScope: { ...state.linesByScope, [scopeKey]: lines } })),
}));
