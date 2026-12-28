import { MinusCircleOutlined } from '@ant-design/icons';
import { Button, Form, Input, Select } from 'antd';
import type { AvailablePeriod } from './serviceChannelOperationDemo';

const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
  .map(value => ({ label: value, value }));
const fullWeek: AvailablePeriod = { fromDay: 'Monday', toDay: 'Sunday', fromTime: '00:00:00', toTime: '23:59:59' };

export default function AvailablePeriods({ readOnly }: { readOnly: boolean }) {
  return <Form.Item label="Available Period">
    <Form.List name="availablePeriods">
      {(fields, { add, remove }) => <>
        <Button type="primary" disabled={readOnly} onClick={() => add({ ...fullWeek })}>Add</Button>
        {fields.map(({ name, key }) => <div key={key} className="acquirer-period">
          <Form.Item name={[name, 'fromDay']} noStyle><Select aria-label="Start day" options={days} /></Form.Item>
          <span>~</span>
          <Form.Item name={[name, 'toDay']} noStyle><Select aria-label="End day" options={days} /></Form.Item>
          <Form.Item name={[name, 'fromTime']} noStyle><Input aria-label="Start time" type="time" step={1} /></Form.Item>
          <span>~</span>
          <Form.Item name={[name, 'toTime']} noStyle><Input aria-label="End time" type="time" step={1} /></Form.Item>
          {!readOnly && <Button type="text" aria-label="Remove period" icon={<MinusCircleOutlined />} onClick={() => remove(name)} />}
        </div>)}
      </>}
    </Form.List>
  </Form.Item>;
}
