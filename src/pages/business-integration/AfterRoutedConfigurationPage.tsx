import { useMemo, useState } from 'react';
import { Breadcrumb, Button, Empty, Modal, Select, Space, Switch, Table, Tag, message } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { mockChannels } from '../../mock/data';
import { useConfigIntegrationStore } from '../channel-integration/configIntegrationStore';
import { sequentialQueueKey, useBusinessIntegrationStore } from './businessIntegrationStore';
import type { SequentialQueueValue } from './businessIntegrationStore';

const PAGE_TITLE = 'After Routed Configuration';

type RoutedAbilityRow = {
  key: string;
  country: string;
  channel: string;
  businessType: string;
  ability: string;
};

/**
 * Country comes from the channel master data. `MTN_UG` has Ability seeds in the Config Integration
 * store but is not registered in `mockChannels`, so keep a local fallback instead of rendering a
 * blank Country. Demo data is also inconsistent (`NG` vs `Nigeria` are the same market), so the
 * display value is normalised — both are demo-data gaps, not product rules.
 */
const COUNTRY_FALLBACK: Record<string, string[]> = { MTN_UG: ['Uganda'] };
const normaliseCountry = (value: string) => (value === 'NG' ? 'Nigeria' : value);

const countriesOf = (channelCode: string) => {
  const fromMaster = mockChannels.find((item) => item.code === channelCode)?.country;
  const countries = fromMaster?.length ? fromMaster : COUNTRY_FALLBACK[channelCode] ?? [];
  return countries.map(normaliseCountry);
};

export default function AfterRoutedConfigurationPage() {
  const abilitiesByChannel = useConfigIntegrationStore((state) => state.abilitiesByChannel);
  const records = useBusinessIntegrationStore((state) => state.records);
  const history = useBusinessIntegrationStore((state) => state.history);
  const saveRecord = useBusinessIntegrationStore((state) => state.saveRecord);

  const [country, setCountry] = useState<string>();
  const [channel, setChannel] = useState<string>();
  const [businessType, setBusinessType] = useState<string>();
  const [ability, setAbility] = useState<string>();
  const [historyRow, setHistoryRow] = useState<RoutedAbilityRow | null>(null);

  /** Every routed Ability, expanded across the countries of its Channel. */
  const scopedRows = useMemo(() => Object.entries(abilitiesByChannel)
    .flatMap(([channelCode, abilities]) => {
      const countries = countriesOf(channelCode);
      if (!countries.length) return [];
      return abilities.flatMap((item) => countries.map((countryName) => ({
        key: `${channelCode}|${item.bt}|${item.ability}|${countryName}`,
        country: countryName,
        channel: channelCode,
        businessType: item.bt,
        ability: item.ability,
      })));
    }), [abilitiesByChannel]);

  const countryOptions = useMemo(
    () => Array.from(new Set(scopedRows.map((row) => row.country))).sort().map((value) => ({ value })),
    [scopedRows],
  );
  const channelOptions = useMemo(
    () => Array.from(new Set(scopedRows
      .filter((row) => !country || row.country === country)
      .map((row) => row.channel))).sort().map((value) => ({ value })),
    [country, scopedRows],
  );
  const businessTypeOptions = useMemo(
    () => Array.from(new Set(scopedRows
      .filter((row) => (!country || row.country === country) && (!channel || row.channel === channel))
      .map((row) => row.businessType))).sort().map((value) => ({ value })),
    [channel, country, scopedRows],
  );
  const abilityOptions = useMemo(
    () => Array.from(new Set(scopedRows
      .filter((row) => (!country || row.country === country)
        && (!channel || row.channel === channel)
        && (!businessType || row.businessType === businessType))
      .map((row) => row.ability))).sort().map((value) => ({ value })),
    [businessType, channel, country, scopedRows],
  );

  const rows = useMemo(() => scopedRows.filter((row) =>
    (!country || row.country === country)
    && (!channel || row.channel === channel)
    && (!businessType || row.businessType === businessType)
    && (!ability || row.ability === ability)), [ability, businessType, channel, country, scopedRows]);

  const keyFor = (row: RoutedAbilityRow) =>
    sequentialQueueKey(row.channel, row.businessType, row.ability, row.country);

  const reset = () => {
    setCountry(undefined);
    setChannel(undefined);
    setBusinessType(undefined);
    setAbility(undefined);
  };

  const toggle = (row: RoutedAbilityRow, checked: boolean) => {
    const value: SequentialQueueValue = checked ? 'Enabled' : 'Disabled';
    saveRecord(keyFor(row), value);
    message.success(`Sequential Queue ${value.toLowerCase()} for ${row.country} / ${row.channel} / ${row.ability}.`);
  };

  const columns: ColumnsType<RoutedAbilityRow> = [
    { title: 'Country', dataIndex: 'country', key: 'country', width: 130 },
    { title: 'Channel', dataIndex: 'channel', key: 'channel', width: 170 },
    { title: 'Business Type', dataIndex: 'businessType', key: 'businessType', width: 240 },
    { title: 'Ability', dataIndex: 'ability', key: 'ability', width: 240 },
    {
      title: 'Sequential Queue',
      key: 'sequentialQueue',
      width: 180,
      render: (_, row) => (
        <Switch
          className="bi-queue-switch"
          checked={Boolean(records[keyFor(row)]?.enabled)}
          onChange={(checked) => toggle(row, checked)}
        />
      ),
    },
    { title: 'Operator', key: 'operator', width: 160, render: (_, row) => records[keyFor(row)]?.operator ?? '-' },
    { title: 'Operation Time', key: 'operationTime', width: 210, render: (_, row) => records[keyFor(row)]?.operationTime ?? '-' },
    {
      title: 'Operation',
      key: 'operation',
      width: 120,
      render: (_, row) => <Button type="link" onClick={() => setHistoryRow(row)}>History</Button>,
    },
  ];

  return (
    <>
      <section className="state-machine-heading">
        <Breadcrumb items={[{ title: 'Business Integration' }, { title: PAGE_TITLE }]} />
        <div className="state-machine-title-line">{PAGE_TITLE}</div>
      </section>

      <div className="announcement-content">
        <div className="announcement-filter-panel">
          <div className="announcement-filters">
            <label>
              <span>Country :</span>
              <Select
                placeholder="All Countries"
                allowClear
                value={country}
                onChange={setCountry}
                options={countryOptions}
              />
            </label>
            <label>
              <span>Channel :</span>
              <Select
                placeholder="All Channels"
                allowClear
                showSearch
                value={channel}
                onChange={setChannel}
                options={channelOptions}
              />
            </label>
            <label>
              <span>Business Type :</span>
              <Select
                placeholder="All Business Types"
                allowClear
                value={businessType}
                onChange={setBusinessType}
                options={businessTypeOptions}
              />
            </label>
            <label>
              <span>Ability :</span>
              <Select
                placeholder="All Abilities"
                allowClear
                value={ability}
                onChange={setAbility}
                options={abilityOptions}
              />
            </label>
          </div>
          <Space className="announcement-filter-actions">
            <Button onClick={reset}>Reset</Button>
          </Space>
        </div>

        <div className="announcement-table-panel">
          <Table<RoutedAbilityRow>
            className="announcement-table"
            rowKey="key"
            dataSource={rows}
            columns={columns}
            scroll={{ x: 1450 }}
            pagination={{ pageSize: 10, showSizeChanger: false, showTotal: (total) => `Total ${total} items` }}
            locale={{ emptyText: <Empty description="No routed Ability matches the current filters." /> }}
          />
        </div>
      </div>

      <Modal
        title="Sequential Queue Change History"
        className="bi-modal"
        width={1000}
        open={Boolean(historyRow)}
        onCancel={() => setHistoryRow(null)}
        footer={null}
        destroyOnHidden
      >
        {historyRow && (
          <>
            <div className="bi-history-context">
              <div><strong>Country:</strong><span>{historyRow.country}</span></div>
              <div><strong>Channel:</strong><span>{historyRow.channel}</span></div>
              <div><strong>Business Type:</strong><span>{historyRow.businessType}</span></div>
              <div><strong>Ability:</strong><span>{historyRow.ability}</span></div>
            </div>
            <Table
              rowKey="version"
              dataSource={history[keyFor(historyRow)] ?? []}
              pagination={false}
              scroll={{ x: 900 }}
              locale={{ emptyText: '-' }}
              columns={[
                { title: 'Version', dataIndex: 'version', key: 'version', width: 200 },
                {
                  title: 'Sequential Queue',
                  dataIndex: 'value',
                  key: 'value',
                  width: 180,
                  render: (value: SequentialQueueValue) => (value === 'Enabled'
                    ? <Tag color="green">Enabled</Tag>
                    : <Tag>Disabled</Tag>),
                },
                { title: 'Operator', dataIndex: 'operator', key: 'operator', width: 200 },
                { title: 'Operation Time', dataIndex: 'operationTime', key: 'operationTime', width: 240 },
              ]}
            />
          </>
        )}
      </Modal>
    </>
  );
}
