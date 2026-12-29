export type InstitutionOperationFilters = {
  serviceChannel?: string;
  businessType?: string;
  country?: string;
  service?: string;
  institutionName?: string;
};

export type InstitutionOperation = {
  id: string;
  serviceChannel: string;
  businessType: string;
  country: string;
  service: string;
  institutionCode: string;
  institutionName: string;
  party?: string;
  routeEnabled: boolean;
  pendingStatus?: boolean;
  operator?: string;
  operationTime: string;
};

export function parsePosInstitution(row: InstitutionOperation) {
  const [channelName, acquirer, ptsp, processor] = row.serviceChannel.split('#');
  const [issuerBank, cardScheme] = row.institutionCode.split('#');
  return { channelName, acquirer, ptsp, processor, issuerBank, cardScheme };
}

export type InstitutionBulkFilters = Pick<InstitutionOperationFilters,
  'country' | 'service' | 'businessType' | 'institutionName'> & {
  issuerBank?: string;
  cardScheme?: string;
};

const normalize = (value?: string) => value?.trim().toLowerCase() ?? '';
const same = (actual?: string, expected?: string) => normalize(actual) === normalize(expected);
const contains = (actual?: string, expected?: string) => normalize(actual).includes(normalize(expected));

function hasQueryScope(filters: InstitutionOperationFilters) {
  return Boolean(normalize(filters.country) && normalize(filters.businessType) && normalize(filters.service));
}

export function getInstitutionBulkTargets(
  rows: InstitutionOperation[], filters: InstitutionBulkFilters, queryBusinessType: string,
) {
  if (!normalize(filters.country) || !normalize(queryBusinessType)) return [];
  const pos = same(queryBusinessType, 'POS');
  if (same(filters.businessType, 'POS') !== pos) return [];
  if (pos ? !normalize(filters.issuerBank) || !normalize(filters.cardScheme) : !normalize(filters.institutionName)) return [];

  return rows.filter(row => {
    if (!same(row.country, filters.country) || same(row.businessType, 'POS') !== pos) return false;
    if (normalize(filters.businessType) && !same(row.businessType, filters.businessType)) return false;
    if (normalize(filters.service) && !same(row.service, filters.service)) return false;
    if (!pos) return same(row.institutionName, filters.institutionName);

    const { issuerBank, cardScheme } = parsePosInstitution(row);
    return (same(issuerBank, filters.issuerBank) || same(row.institutionName, filters.issuerBank)) &&
      same(cardScheme, filters.cardScheme);
  });
}

export function queryInstitutions(rows: InstitutionOperation[], filters: InstitutionOperationFilters) {
  if (!hasQueryScope(filters)) return [];

  return rows.filter(row => {
    if (!same(row.country, filters.country) || !same(row.businessType, filters.businessType) ||
        !same(row.service, filters.service) || !contains(row.serviceChannel, filters.serviceChannel)) return false;
    return row.businessType === 'POS' || !normalize(filters.institutionName) || same(row.institutionName, filters.institutionName);
  });
}
