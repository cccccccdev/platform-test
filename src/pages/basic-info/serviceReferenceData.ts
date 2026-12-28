import type { ServiceCategory } from './serviceCategory';

export const SERVICE_MODEL_OPTIONS = [
  'TRANSACTION_INITIATE',
  'TRANSACTION_VERIFY',
  'TRANSACTION_RE_QUERY',
  'SNAPSHOT_INITIATE',
  'SNAPSHOT_VERIFY',
  'SNAPSHOT_RE_QUERY',
  'QUERY',
] as const;

export type ServiceRunModel = typeof SERVICE_MODEL_OPTIONS[number];
export type ServiceAbilityDirection = 'service-to-ability';

export interface ServiceActionRecord {
  key: string;
  name: string;
  operateTime: string;
  operator: string;
  model?: ServiceRunModel;
}

export interface ServiceCapabilityReference {
  ability: string;
  direction?: ServiceAbilityDirection;
  operateTime?: string;
  operator?: string;
}

export interface ServiceRecord {
  key: string;
  name: string;
  category?: ServiceCategory;
  actions: ServiceActionRecord[];
  capabilityReferences?: ServiceCapabilityReference[];
}

const action = (key: string, name: string, operateTime: string, operator: string): ServiceActionRecord => ({
  key,
  name,
  operateTime,
  operator,
});

export const initialServiceRecords: Record<string, ServiceRecord[]> = {
  BANK_ACCOUNT_CREDIT: [
    {
      key: 'service_bank_account_transfer', name: 'TRANSFER',
      actions: [action('bank_transfer_transaction', 'TRANSACTION', '—', 'Demo')],
      capabilityReferences: [{ ability: 'TRANSFER_INTER' }, { ability: 'TRANSFER_INTRA' }],
    },
    {
      key: 'service_bank_account_customer_validation', name: 'CUSTOMER_VALIDATION',
      actions: [action('bank_customer_validation_query', 'QUERY', '—', 'Demo')],
      capabilityReferences: [{ ability: 'CUSTOMER_VALIDATION_INTER' }, { ability: 'CUSTOMER_VALIDATION_INTRA' }],
    },
  ],
  POS: [{ key: 'service_pos_purchase', name: 'PURCHASE', actions: [action('pos_purchase_transaction', 'TRANSACTION', '—', 'Demo')], capabilityReferences: [{ ability: 'PURCHASE' }] }],
  TEST: [
    {
      key: 'service_test_category_1', name: 'CATEGORY_1_SERVICE', category: 'category1',
      actions: [action('service_test_category_1_transaction', 'TRANSACTION', '—', 'Demo')],
    },
    {
      key: 'service_test_category_2', name: 'CATEGORY_2_SERVICE', category: 'category2',
      actions: [action('service_test_category_2_transaction', 'TRANSACTION', '—', 'Demo')],
    },
  ],
  VIBER: [{
    key: 'service_viber_otp',
    name: 'OTP',
    actions: [
      action('service_viber_otp_requery', 'RE_QUERY', '2026-08-26 02:36:41', '顾丰荣 gufengrong'),
      action('service_viber_otp_transaction', 'TRANSACTION', '2026-08-21 02:51:59', '顾丰荣 gufengrong'),
    ],
    capabilityReferences: [{
      ability: 'SINGLE_MESSAGE',
    }],
  }],
  INSURANCE: [
    {
      key: 'service_insurance_get_policy_info',
      name: 'GET_POLICY_INFO',
      actions: [action('service_insurance_get_policy_info_query', 'QUERY', '2026-08-17 09:48:40', '王斌 Bin')],
      capabilityReferences: [{ ability: 'GET_POLICY_INFO' }],
    },
    {
      key: 'service_insurance_get_policy_document',
      name: 'GET_POLICY_DOCUMENT',
      actions: [action('service_insurance_get_policy_document_query', 'QUERY', '2026-08-17 09:49:06', '王斌 Bin')],
    },
    {
      key: 'service_insurance_apply_life_policy',
      name: 'APPLY_FOR_LIFE_POLICY',
      actions: [
        action('service_insurance_apply_life_policy_requery', 'RE_QUERY', '2026-08-17 09:48:22', '王斌 Bin'),
        action('service_insurance_apply_life_policy_transaction', 'TRANSACTION', '2026-08-17 09:48:22', '王斌 Bin'),
      ],
    },
  ],
  GIFTCARD: [{
    key: 'service_giftcard_recharge',
    name: 'RECHARGE',
    actions: [
      action('service_giftcard_recharge_requery', 'RE_QUERY', '2026-07-23 08:35:16', '徐嘉琪'),
      action('service_giftcard_recharge_transaction', 'TRANSACTION', '2026-07-23 08:35:16', '徐嘉琪'),
    ],
  }],
  FUNDS_IN: [{
    key: 'service_funds_in_payment',
    name: 'PAYMENT',
    actions: [
      action('service_funds_in_payment_inbound', 'INBOUND_TRANSACTION', '2026-09-08 05:47:36', '冯启航 Felix'),
      action('service_funds_in_payment_requery', 'RE_QUERY', '2026-05-14 03:55:19', 'xiajichen'),
      action('service_funds_in_payment_transaction', 'TRANSACTION', '2026-05-14 03:55:19', 'xiajichen'),
    ],
  }],
  PRODUCT_MANAGEMENT: [
    { key: 'service_product_update', name: 'UPDATE_PRODUCT', actions: [action('service_product_update_transaction', 'TRANSACTION', '2026-05-09 09:46:52', '胡亮亮 Jack')] },
    { key: 'service_product_open', name: 'OPEN_PRODUCT', actions: [action('service_product_open_transaction', 'TRANSACTION', '2026-05-09 09:46:33', '胡亮亮 Jack')] },
    { key: 'service_product_close', name: 'CLOSE_PRODUCT', actions: [action('service_product_close_transaction', 'TRANSACTION', '2026-05-09 09:47:08', '胡亮亮 Jack')] },
  ],
  USSD_DIAL: [],
  DISPUTE_IN: [
    { key: 'service_dispute_notification', name: 'NOTIFICATION', actions: [action('service_dispute_notification_query', 'QUERY', '2026-03-13 13:34:37', '顾丰荣 gufengrong')] },
    {
      key: 'service_dispute_refund',
      name: 'DESIGNATE_REFUND',
      actions: [
        action('service_dispute_refund_requery', 'RE_QUERY', '2026-03-13 13:36:17', '顾丰荣 gufengrong'),
        action('service_dispute_refund_transaction', 'TRANSACTION', '2026-03-13 13:36:17', '顾丰荣 gufengrong'),
      ],
    },
  ],
  WALLET_ACCOUNT: [],
  WHATSAPP: [{
    key: 'service_whatsapp_otp',
    name: 'OTP',
    actions: [
      action('service_whatsapp_otp_requery', 'RE_QUERY', '2026-02-02 10:54:50', '王斌 Bin'),
      action('service_whatsapp_otp_transaction', 'TRANSACTION', '2026-01-26 05:38:35', 'yimin.dai@palmpay-inc.com'),
    ],
  }],
  STABLECOIN: [
    {
      key: 'service_stablecoin_fund_allocation',
      name: 'FUND_ALLOCATION',
      actions: [
        action('service_stablecoin_fund_allocation_requery', 'RE_QUERY', '2026-09-03 09:08:16', '胡亮亮 Jack'),
        action('service_stablecoin_fund_allocation_transaction', 'TRANSACTION', '2026-09-03 09:08:16', '胡亮亮 Jack'),
      ],
      capabilityReferences: [{ ability: 'FUND_ALLOCATION', operateTime: '2026-09-03 09:17:47', operator: '胡亮亮 Jack' }],
    },
    {
      key: 'service_stablecoin_transfer',
      name: 'TRANSFER',
      actions: [
        action('service_stablecoin_transfer_requery', 'RE_QUERY', '2026-06-02 02:46:23', '潘一泓'),
        action('service_stablecoin_transfer_transaction', 'TRANSACTION', '2026-06-02 02:40:43', '潘一泓'),
        action('service_stablecoin_transfer_verify', 'VERIFY', '2026-06-02 02:40:43', '潘一泓'),
      ],
      capabilityReferences: [{ ability: 'TRANSFER', operateTime: '2026-06-02 03:01:45', operator: '潘一泓' }],
    },
    { key: 'service_stablecoin_query_rate', name: 'STABLECOIN_QUERY_RATE', actions: [action('service_stablecoin_query_rate_query', 'QUERY', '2026-08-25 06:21:59', '胡亮亮 Jack')], capabilityReferences: [{ ability: 'STABLECOIN_QUERY_RATE', operateTime: '2026-08-25 06:53:55', operator: '胡亮亮 Jack' }] },
    { key: 'service_stablecoin_query_fee', name: 'QUERY_FEE', actions: [action('service_stablecoin_query_fee_query', 'QUERY', '2026-06-02 02:50:59', '潘一泓')], capabilityReferences: [{ ability: 'QUERY_FEE', operateTime: '2026-06-02 03:04:40', operator: '潘一泓' }] },
    {
      key: 'service_stablecoin_pay_out',
      name: 'PAY_OUT',
      actions: [
        action('service_stablecoin_pay_out_requery', 'RE_QUERY', '2026-08-25 06:41:56', '胡亮亮 Jack'),
        action('service_stablecoin_pay_out_transaction', 'TRANSACTION', '2026-08-25 06:22:30', '胡亮亮 Jack'),
      ],
      capabilityReferences: [{ ability: 'PAY_OUT', operateTime: '2026-08-25 06:40:14', operator: '胡亮亮 Jack' }],
    },
    {
      key: 'service_stablecoin_off_ramp',
      name: 'OFF_RAMP',
      actions: [
        action('service_stablecoin_off_ramp_requery', 'RE_QUERY', '2026-09-01 09:11:03', '胡亮亮 Jack'),
        action('service_stablecoin_off_ramp_transaction', 'TRANSACTION', '2026-09-01 09:11:03', '胡亮亮 Jack'),
      ],
      capabilityReferences: [{ ability: 'OFF_RAMP', operateTime: '2026-09-01 09:46:03', operator: '胡亮亮 Jack' }],
    },
    { key: 'service_stablecoin_query_balance', name: 'QUERY_ACCOUNT_BALANCE', actions: [action('service_stablecoin_query_balance_query', 'QUERY', '2026-09-03 02:28:17', '胡亮亮 Jack')], capabilityReferences: [{ ability: 'QUERY_ACCOUNT_BALANCE', operateTime: '2026-09-03 02:32:37', operator: '胡亮亮 Jack' }] },
  ],
  BANK_CARD_DEBIT: [{
    key: 'service_bank_card_debit_card_payin',
    name: 'CARD_PAYIN',
    actions: [
      action('service_bank_card_debit_card_payin_requery', 'RE_QUERY', '2026-08-06 07:53:07', '徐嘉琪'),
      action('service_bank_card_debit_card_payin_transaction', 'TRANSACTION', '2026-08-06 07:53:07', '徐嘉琪'),
      action('service_bank_card_debit_card_payin_verify', 'VERIFY', '2026-08-06 07:53:07', '徐嘉琪'),
    ],
    capabilityReferences: [
      { ability: 'INFO_PAYMENT', operateTime: '2026-08-06 08:40:31', operator: '徐嘉琪' },
      { ability: 'TOKEN_PAYMENT', operateTime: '2026-08-06 08:40:36', operator: '徐嘉琪' },
    ],
  }],
  SMS: [
    {
      key: 'service_sms_voice_otp', name: 'VOICE_OTP',
      actions: [
        action('service_sms_voice_otp_requery', 'RE_QUERY', '2026-04-15 10:05:03', 'yimin.dai@palmpay-inc.com'),
        action('service_sms_voice_otp_transaction', 'TRANSACTION', '2026-04-14 11:30:04', 'yimin.dai@palmpay-inc.com'),
      ],
      capabilityReferences: [{ ability: 'SINGLE_MESSAGE', operateTime: '2026-04-14 11:30:21', operator: 'yimin.dai@palmpay-inc.com' }],
    },
    {
      key: 'service_sms_notification', name: 'NOTIFICATION',
      actions: [
        action('service_sms_notification_requery', 'RE_QUERY', '2026-01-06 11:37:44', '徐嘉琪'),
        action('service_sms_notification_transaction', 'TRANSACTION', '2026-01-06 11:37:44', '徐嘉琪'),
      ],
      capabilityReferences: [{ ability: 'BULK_MESSAGE', operateTime: '2026-01-07 04:02:22', operator: '徐嘉琪' }],
    },
    {
      key: 'service_sms_marketing', name: 'MARKETING',
      actions: [
        action('service_sms_marketing_requery', 'RE_QUERY', '2026-01-06 11:07:57', '徐嘉琪'),
        action('service_sms_marketing_transaction', 'TRANSACTION', '2026-01-06 11:06:48', '徐嘉琪'),
      ],
      capabilityReferences: [{ ability: 'BULK_MESSAGE', operateTime: '2026-01-07 03:55:05', operator: '徐嘉琪' }],
    },
    {
      key: 'service_sms_otp', name: 'OTP',
      actions: [
        action('service_sms_otp_requery', 'RE_QUERY', '2026-01-05 09:45:26', '徐嘉琪'),
        action('service_sms_otp_transaction', 'TRANSACTION', '2026-01-05 08:14:25', '徐嘉琪'),
      ],
      capabilityReferences: [{ ability: 'SINGLE_MESSAGE', operateTime: '2026-01-05 09:31:30', operator: '徐嘉琪' }],
    },
  ],
};
