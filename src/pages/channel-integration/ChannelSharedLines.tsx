import { useState } from 'react';
import { Alert, Button, Checkbox, Divider, Empty, Form, Input, InputNumber, Modal, Space, Switch, Table, Tag, Tooltip, Typography, Upload, message } from 'antd';
import { EditOutlined, UploadOutlined } from '@ant-design/icons';
import type { LineReference, SharedLine } from './channelInfoPartyLines';

const { Text } = Typography;
type CertFile = { uid: string; name: string };
type LineFormValues = Omit<SharedLine, 'id' | 'operator' | 'operationTime' | 'ourCertificate' | 'peerCertificate' | 'ourPrivateKey'> & {
  ourCertificateFiles?: CertFile[];
  peerCertificateFiles?: CertFile[];
  ourPrivateKeyFiles?: CertFile[];
};

const certFileValue = (event: { fileList?: CertFile[] }) => event?.fileList;
const firstFileName = (files?: CertFile[]) => files?.[0]?.name;
const toFileList = (name?: string): CertFile[] => (name ? [{ uid: name, name }] : []);

interface Props {
  lines: SharedLine[];
  references: LineReference[];
  onChange: (lines: SharedLine[]) => void;
}

function now() {
  return new Date().toLocaleString('sv-SE').replace('T', ' ').slice(0, 19);
}

export default function ChannelSharedLines({ lines, references, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [referenceLine, setReferenceLine] = useState<SharedLine | null>(null);
  const [form] = Form.useForm<LineFormValues>();
  const proxyEnabled = Form.useWatch('enableProxy', form);
  const certificateEnabled = Form.useWatch('enableCertificate', form);
  const s3InterfaceEnabled = Form.useWatch('s3Interface', form);

  const openEditor = (line?: SharedLine) => {
    setEditingId(line?.id ?? null);
    form.setFieldsValue(line ? {
      lineName: line.lineName,
      line: line.line,
      skipSsl: line.skipSsl,
      crossSiteRequest: line.crossSiteRequest,
      enableProxy: line.enableProxy,
      proxyServer: line.proxyServer,
      proxyPort: line.proxyPort,
      enableCertificate: line.enableCertificate ?? false,
      ourCertificateFiles: toFileList(line.ourCertificate),
      peerCertificateFiles: toFileList(line.peerCertificate),
      ourPrivateKeyFiles: toFileList(line.ourPrivateKey),
      s3Interface: line.s3Interface ?? false,
      s3Region: line.s3Region,
      trustAnchorArn: line.trustAnchorArn,
      profileArn: line.profileArn,
      roleArn: line.roleArn,
    } : {
      lineName: '',
      line: '',
      skipSsl: false,
      crossSiteRequest: false,
      enableProxy: false,
      proxyServer: undefined,
      proxyPort: undefined,
      enableCertificate: false,
      ourCertificateFiles: [],
      peerCertificateFiles: [],
      ourPrivateKeyFiles: [],
      s3Interface: false,
      s3Region: undefined,
      trustAnchorArn: undefined,
      profileArn: undefined,
      roleArn: undefined,
    });
    setOpen(true);
  };

  const save = async () => {
    const values = await form.validateFields();
    const duplicate = lines.some((line) => line.id !== editingId && line.lineName.trim().toLowerCase() === values.lineName.trim().toLowerCase());
    if (duplicate) {
      form.setFields([{ name: 'lineName', errors: ['Line Name already exists in the current Party or Account scope.'] }]);
      return;
    }
    // Certificate block is the container: the S3 interface switch only exists inside it.
    const certificateOn = Boolean(values.enableCertificate);
    const s3On = certificateOn && Boolean(values.s3Interface);
    const { ourCertificateFiles, peerCertificateFiles, ourPrivateKeyFiles, ...lineValues } = values;
    const next: SharedLine = {
      id: editingId ?? `line_${Date.now()}`,
      ...lineValues,
      lineName: values.lineName.trim(),
      line: values.line.trim().replace(/\/$/, ''),
      enableCertificate: certificateOn,
      ourCertificate: certificateOn ? firstFileName(ourCertificateFiles) : undefined,
      peerCertificate: certificateOn ? firstFileName(peerCertificateFiles) : undefined,
      ourPrivateKey: certificateOn ? firstFileName(ourPrivateKeyFiles) : undefined,
      s3Interface: s3On,
      s3Region: s3On ? values.s3Region : undefined,
      trustAnchorArn: s3On ? values.trustAnchorArn : undefined,
      profileArn: s3On ? values.profileArn : undefined,
      roleArn: s3On ? values.roleArn : undefined,
      operator: 'current.user',
      operationTime: now(),
    };
    onChange(editingId ? lines.map((line) => line.id === editingId ? next : line) : [...lines, next]);
    setOpen(false);
    message.success(editingId ? 'Line updated' : 'Line created');
  };

  return <>
    <div className="party-line-actions"><Button type="primary" onClick={() => openEditor()}>Add Line</Button></div>
    <Table
      rowKey="id"
      dataSource={lines}
      pagination={false}
      scroll={{ x: 1210 }}
      columns={[
        { title: 'Line Name', dataIndex: 'lineName', width: 220 },
        { title: 'Line', dataIndex: 'line', width: 300, render: (value: string) => <Text>{value}</Text> },
        { title: 'Skip SSL', dataIndex: 'skipSsl', width: 100, render: (value: boolean) => value ? 'Yes' : 'No' },
        { title: 'Cross-site', dataIndex: 'crossSiteRequest', width: 130, render: (value: boolean) => value ? 'Yes' : 'No' },
        { title: 'Certificate', dataIndex: 'enableCertificate', width: 150, render: (value: boolean, row: SharedLine) => value
          ? <Space size={4}><Tag color="blue">X.509</Tag>{row.s3Interface && <Tag color="geekblue">S3</Tag>}</Space>
          : 'None' },
        { title: 'Proxy', dataIndex: 'enableProxy', width: 170, render: (value: boolean, row: SharedLine) => value ? `${row.proxyServer}:${row.proxyPort}` : 'Disabled' },
        { title: 'Operator', dataIndex: 'operator', width: 150 },
        { title: 'Operation Time', dataIndex: 'operationTime', width: 190 },
        { title: 'Operation', width: 190, fixed: 'right' as const, render: (_: unknown, row: SharedLine) => {
          const activeReferences = references.filter((reference) => reference.lineId === row.id);
          return <Space size="small">
            <Button type="link" onClick={() => setReferenceLine(row)}>References</Button>
            <Tooltip title={activeReferences.length ? 'This Line has enabled Endpoint references in the current scope and cannot be configured.' : undefined}>
              <span><Button type="link" icon={<EditOutlined />} disabled={activeReferences.length > 0} onClick={() => openEditor(row)}>Config</Button></span>
            </Tooltip>
          </Space>;
        } },
      ]}
    />

    <Modal title={editingId ? 'Config Line' : 'Add Line'} open={open} onCancel={() => setOpen(false)} onOk={() => void save()} okText="Save" width={760} destroyOnHidden>
      <Form form={form} labelCol={{ span: 7 }} wrapperCol={{ span: 14 }} style={{ marginTop: 30 }}>
        <Form.Item name="lineName" label="Line Name" rules={[{ required: true, whitespace: true }]}><Input disabled={Boolean(editingId)} /></Form.Item>
        <Form.Item label="Line" required>
          <Space.Compact block>
            <Form.Item name="line" noStyle rules={[{ required: true }, { type: 'url', message: 'Enter a valid URL' }]}><Input /></Form.Item>
            <Form.Item name="skipSsl" valuePropName="checked" noStyle><Checkbox className="network-route-skip-ssl">Skip SSL</Checkbox></Form.Item>
          </Space.Compact>
        </Form.Item>
        <Form.Item name="crossSiteRequest" label="Cross-site" valuePropName="checked"><Switch /></Form.Item>
        <Form.Item name="enableProxy" label="Enable Proxy" valuePropName="checked"><Switch /></Form.Item>
        {proxyEnabled && <>
          <Form.Item name="proxyServer" label="Proxy - Server" rules={[{ required: true }]}><Input /></Form.Item>
          <Form.Item name="proxyPort" label="Proxy - Port" rules={[{ required: true }]}><InputNumber min={1} max={65535} style={{ width: '100%' }} /></Form.Item>
        </>}

        <Form.Item name="enableCertificate" label="Certificate" valuePropName="checked" extra="Upload the X.509 material this Line uses for client authentication. The counterparty certificate and our private key are mandatory.">
          <Switch />
        </Form.Item>
        {certificateEnabled && <>
          <Divider style={{ margin: '4px 0 16px' }}>Certificate Material</Divider>
          <Form.Item name="ourCertificateFiles" label="Our Certificate" valuePropName="fileList" getValueFromEvent={certFileValue} extra="Optional. PEM, CRT, CER, P12 or JKS.">
            <Upload beforeUpload={() => false} maxCount={1} accept=".pem,.crt,.cer,.p12,.pfx,.jks">
              <Button icon={<UploadOutlined />}>Upload</Button>
            </Upload>
          </Form.Item>
          <Form.Item name="peerCertificateFiles" label="Counterparty Certificate" valuePropName="fileList" getValueFromEvent={certFileValue} extra="Mandatory. PEM, CRT, CER, P12 or JKS." rules={[{ required: true, type: 'array', message: 'Upload the counterparty certificate' }]}>
            <Upload beforeUpload={() => false} maxCount={1} accept=".pem,.crt,.cer,.p12,.pfx,.jks">
              <Button icon={<UploadOutlined />}>Upload</Button>
            </Upload>
          </Form.Item>
          <Form.Item name="ourPrivateKeyFiles" label="Our Private Key" valuePropName="fileList" getValueFromEvent={certFileValue} extra="Mandatory. The key is stored by the platform and never read back." rules={[{ required: true, type: 'array', message: 'Upload our private key' }]}>
            <Upload beforeUpload={() => false} maxCount={1} accept=".pem,.key,.p12,.pfx,.jks">
              <Button icon={<UploadOutlined />}>Upload</Button>
            </Upload>
          </Form.Item>

          <Form.Item name="s3Interface" label="S3 Interface" valuePropName="checked" extra="Turn on when this Line calls the S3 interface with the X.509 material above. Region, Trust Anchor ARN, Profile ARN and Role ARN are then mandatory.">
            <Switch />
          </Form.Item>
          {s3InterfaceEnabled && <>
            <Form.Item name="s3Region" label="Region" rules={[{ required: true, whitespace: true, message: 'Enter the AWS region' }]}><Input placeholder="e.g. ap-southeast-1" /></Form.Item>
            <Form.Item name="trustAnchorArn" label="Trust Anchor ARN" rules={[{ required: true, whitespace: true, message: 'Enter the Trust Anchor ARN' }]}><Input placeholder="arn:aws:rolesanywhere:region:account:trust-anchor/id" /></Form.Item>
            <Form.Item name="profileArn" label="Profile ARN" rules={[{ required: true, whitespace: true, message: 'Enter the Profile ARN' }]}><Input placeholder="arn:aws:rolesanywhere:region:account:profile/id" /></Form.Item>
            <Form.Item name="roleArn" label="Role ARN" rules={[{ required: true, whitespace: true, message: 'Enter the Role ARN' }]}><Input placeholder="arn:aws:iam::account:role/name" /></Form.Item>
          </>}
        </>}
      </Form>
    </Modal>

    <Modal title="Line References" open={Boolean(referenceLine)} onCancel={() => setReferenceLine(null)} footer={<Button onClick={() => setReferenceLine(null)}>Close</Button>} width={720}>
      {referenceLine && <>
        <div className="credential-modal-context"><strong>Line:</strong> {referenceLine.lineName}</div>
        <Alert type="info" showIcon message="Only enabled Endpoint references in the current scope are shown." style={{ marginBottom: 16 }} />
        <Table<LineReference>
          rowKey={(reference) => `${reference.party}:${reference.path}`}
          dataSource={references.filter((reference) => reference.lineId === referenceLine.id)}
          pagination={false}
          locale={{ emptyText: <Empty description="This Line has no enabled Endpoint references." /> }}
          columns={[
            { title: 'Endpoint', dataIndex: 'path' },
          ]}
        />
      </>}
    </Modal>
  </>;
}
