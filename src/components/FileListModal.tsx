import { Button, Modal, Table } from 'antd';
import { useEffect, useState } from 'react';

type FileRow = {
  id: string;
  fileName: string;
  type: string;
  operator: string;
  operationTime: string;
  readyAt?: number;
};

type Props<T extends FileRow> = {
  open: boolean;
  files: T[];
  onClose: () => void;
  onDownload: (file: T) => void;
};

function FileDownload({ readyAt = 0, onDownload }: { readyAt?: number; onDownload: () => void }) {
  const [ready, setReady] = useState(() => Date.now() >= readyAt);
  useEffect(() => {
    if (ready) return;
    const timer = window.setTimeout(() => setReady(true), readyAt - Date.now());
    return () => window.clearTimeout(timer);
  }, [ready, readyAt]);

  return <Button type="link" size="small" loading={!ready} disabled={!ready} onClick={onDownload}>
    {ready ? 'Download' : 'Processing'}
  </Button>;
}

export default function FileListModal<T extends FileRow>({ open, files, onClose, onDownload }: Props<T>) {
  return <Modal title="File List" open={open} onCancel={onClose} footer={<Button onClick={onClose}>Close</Button>} width={760}>
    <Table<T> rowKey="id" pagination={false} dataSource={files} columns={[
      { title: 'File Name', dataIndex: 'fileName', onCell: () => ({ style: { overflowWrap: 'anywhere' } }) },
      { title: 'Type', dataIndex: 'type', width: 120 },
      { title: 'Operator', dataIndex: 'operator', width: 150 },
      { title: 'Operation Time', dataIndex: 'operationTime', width: 190 },
      { title: 'Operation', width: 120, render: (_, row) =>
        <FileDownload readyAt={row.readyAt} onDownload={() => onDownload(row)} /> },
    ]} />
  </Modal>;
}
