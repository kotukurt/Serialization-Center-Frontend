import type { Shipment, ShipmentCreate } from '../../../api/types';

export const REAL_QA_RELEASE_REASON = 'QA release per SOP-42';
export const REAL_QA_RELEASE_MEANING = 'QA_RELEASE_APPROVAL';
export const REAL_QA_RELEASE_USER = 'qa.user';
export const REAL_QA_RELEASE_PASSWORD = 'pw';

export function buildRealQaReleaseHeaders() {
  return {
    'Idempotency-Key': crypto.randomUUID(),
    'X-Correlation-Id': 'corr-qa-release-001',
    'X-ESign-User': REAL_QA_RELEASE_USER,
    'X-ESign-Password': REAL_QA_RELEASE_PASSWORD,
    'X-ESign-Meaning': REAL_QA_RELEASE_MEANING,
    'X-ESign-Reason': REAL_QA_RELEASE_REASON,
  };
}

export const REAL_QA_RELEASE_RESPONSE_EXPECTATION = {
  status: 'QA_RELEASED',
  reportingStatus: 'READY_FOR_REPORTING',
  qaReleaseReason: REAL_QA_RELEASE_REASON,
  qaReleaseMeaning: REAL_QA_RELEASE_MEANING,
};

export const REAL_FINALIZE_RESPONSE_EXPECTATION = {
  reportingStatus: 'FINALIZED',
};

export const REAL_PRINT_JOB_DTO = {
  productionOrderId: 'WO-CSV',
  labelLevel: 'CASE' as const,
  quantity: 1,
};

export const REAL_PRINT_JOB_EXPECTATION = {
  jobNoPrefix: 'PJ-MSW-',
};

const REAL_VERIFY_GTIN = '08681111111117';
const REAL_VERIFY_LOT = 'LOT123';
const REAL_VERIFY_EXPIRY = '270101';
const REAL_VERIFY_OK_SERIAL = '00330123456789';
const REAL_VERIFY_OK_ALT_SERIAL = '00330123456780';
const REAL_VERIFY_UNKNOWN_SERIAL = '00330123456999';
const REAL_VERIFY_BAD_SERIAL = '00330123456781';

export const REAL_VERIFY_CODES = {
  ok: `(01)${REAL_VERIFY_GTIN}(21)${REAL_VERIFY_OK_SERIAL}(10)${REAL_VERIFY_LOT}(17)${REAL_VERIFY_EXPIRY}`,
  okAlt: `(01)${REAL_VERIFY_GTIN}(21)${REAL_VERIFY_OK_ALT_SERIAL}(10)${REAL_VERIFY_LOT}(17)${REAL_VERIFY_EXPIRY}`,
  unknown: `(01)${REAL_VERIFY_GTIN}(21)${REAL_VERIFY_UNKNOWN_SERIAL}(10)${REAL_VERIFY_LOT}(17)${REAL_VERIFY_EXPIRY}`,
  bad: `(01)${REAL_VERIFY_GTIN}(21)${REAL_VERIFY_BAD_SERIAL}(10)${REAL_VERIFY_LOT}(17)${REAL_VERIFY_EXPIRY}`,
  okSerial: REAL_VERIFY_OK_SERIAL,
  okAltSerial: REAL_VERIFY_OK_ALT_SERIAL,
  unknownSerial: REAL_VERIFY_UNKNOWN_SERIAL,
  badSerial: REAL_VERIFY_BAD_SERIAL,
};

export const REAL_SHIPMENT_CREATE_DTO: ShipmentCreate = {
  destinationId: '11111111-1111-4111-8111-111111111111',
  readPointGln: '8680000000001',
  ssccList: ['123456789012345675'],
  password: 'secret',
};

export const REAL_SHIPMENT_CREATE_RESPONSE: Shipment = {
  id: 'SHP-NEW',
  shipmentDate: '2026-02-22T00:00:00.000Z',
  destination: {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'Dest A',
    gln: '8680000000001',
    type: 'WHOLESALER',
  },
  destinationId: '11111111-1111-4111-8111-111111111111',
  readPointGln: '8680000000001',
  ownerGln: '8680000000001',
  status: 'CREATED',
  l4TransmissionStatus: 'PENDING',
  governmentReportingStatus: 'PENDING',
  itemCount: 1,
  items: [{ ssccId: 'sscc-1', sscc18: '123456789012345675', level: 'CASE', status: 'SHIPPED' }],
};
