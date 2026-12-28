import { Button, Form, Input, Select, Space } from 'antd';
import type { ReactNode } from 'react';
import type { OperationalAttributes } from './serviceChannelOperationDemo';
import AvailablePeriods from './AvailablePeriods';

const required = [{ required: true }];
const options = (values: string[]) => values.map((value) => ({ value, label: value }));
export function attributeField(name: keyof OperationalAttributes, label: string, isRequired = false, unit?: string) {
  return <Form.Item name={name} label={label} rules={isRequired ? required : undefined}><Input addonAfter={unit} /></Form.Item>;
}

function range(min: keyof OperationalAttributes, max: keyof OperationalAttributes, label: string, isRequired = false) {
  return <Form.Item label={label} required={isRequired}>
    <Space.Compact block className="service-channel-attribute-range">
      <Form.Item name={min} noStyle rules={isRequired ? required : undefined}><Input aria-label={`${label} minimum`} /></Form.Item>
      <span>~</span>
      <Form.Item name={max} noStyle rules={isRequired ? required : undefined}><Input aria-label={`${label} maximum`} /></Form.Item>
    </Space.Compact>
  </Form.Item>;
}

function select(name: keyof OperationalAttributes, label: string, values: string[]) {
  return <Form.Item name={name} label={label} rules={required}><Select options={options(values)} /></Form.Item>;
}

export function transactionSection(periods?: ReactNode) {
  return { key: 'transaction', label: 'Transaction Limit', children: <div className="service-channel-attribute-grid">
      {range('transactionAmountMin', 'transactionAmountMax', 'Transaction Amount Limit', true)}
      {attributeField('currency', 'Currency', true)}
      {attributeField('dailyAmountLimit', 'Daily Transaction Amount Limit')}
      {range('dailyCountMin', 'dailyCountMax', 'Daily Transaction Count Limit')}
      {attributeField('monthlyAmountLimit', 'Monthly Transaction Amount Limit')}
      {range('monthlyCountMin', 'monthlyCountMax', 'Monthly Transaction Count Limit')}
      {attributeField('tpx', 'TPX')}
      {periods ?? <Form.Item label="Available Period"><Button type="primary" disabled>Add</Button></Form.Item>}
  </div> };
}

export function settlementSection() {
  return { key: 'settlement', label: 'Settlement & Reconciliation', children: <div className="service-channel-attribute-grid">
      {select('settlementCycle', 'Settlement Cycle', ['T+0', 'T1', 'T+1', 'T+2'])}
      {select('reconciliationCycle', 'Reconciliation Cycle', ['D0', 'D1', 'D2'])}
      {attributeField('reconciliationFrequency', 'Reconciliation Frequency', true)}
      {select('reconciliationMethod', 'Reconciliation Method', ['Automated Reconciliation', 'Manual Reconciliation'])}
      {attributeField('maximumBalance', 'Maximum Balance')}
      {attributeField('minimumBalance', 'Minimum Balance')}
  </div> };
}

export function posOperationalSections(readOnly: boolean) {
  return [settlementSection(), transactionSection(<AvailablePeriods readOnly={readOnly} />)];
}
