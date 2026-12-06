import {
  ContractStatus,
  ContractType,
  DocumentKind,
  HistoryAction,
  OwnerCategory,
  Permission,
  RecipientKind,
  RecipientRole,
  RecipientState,
  ReminderMethod,
  SigningOrder,
  SignMethod,
  UserStatus,
} from './data.enums';
import { Contract, Department, HistoryEntry, PortalData, Recipient, Role, User } from './data.types';

const DAY = 86_400_000;
const at = (days: number, hour = 10): string => {
  const d = new Date(Date.now() + days * DAY);
  d.setHours(hour, 15, 0, 0);
  return d.toISOString();
};
const dateOnly = (days: number): string => at(days).slice(0, 10);

export const CURRENT_USER_ID = 'u1';

const departments: Department[] = [
  { id: 'd1', code: 'GEN-01', name: 'General / Company', active: true },
  { id: 'd2', code: 'LEG-01', name: 'Legal', active: true },
  { id: 'd3', code: 'FIN-01', name: 'Finance', active: true },
  { id: 'd4', code: 'HR-01', name: 'Human Resources', active: true },
  { id: 'd5', code: 'PRC-01', name: 'Procurement', active: true },
  { id: 'd6', code: 'SAL-01', name: 'Sales', active: false },
];

const roles: Role[] = [
  {
    id: 'r1',
    name: 'Admin',
    nameAr: 'مدير النظام',
    description: 'Full access to contracts, users and settings.',
    descriptionAr: 'صلاحية كاملة على العقود والمستخدمين والإعدادات.',
    permissions: Object.values(Permission),
  },
  {
    id: 'r2',
    name: 'Contract Maker',
    nameAr: 'منشئ العقود',
    description: 'Creates contracts and sends them for signing.',
    descriptionAr: 'ينشئ العقود ويرسلها للتوقيع.',
    permissions: [Permission.CreateContracts, Permission.ManageTemplates, Permission.ViewReports],
  },
  {
    id: 'r3',
    name: 'Reviewer',
    nameAr: 'مراجع',
    description: 'Reviews and approves contracts before signing.',
    descriptionAr: 'يراجع العقود ويعتمدها قبل التوقيع.',
    permissions: [Permission.ApproveContracts, Permission.ViewReports],
  },
  {
    id: 'r4',
    name: 'Signatory',
    nameAr: 'مفوض بالتوقيع',
    description: 'Signs contracts on behalf of the company.',
    descriptionAr: 'يوقع العقود نيابة عن الشركة.',
    permissions: [Permission.SignContracts, Permission.ApproveContracts],
  },
];

const users: User[] = [
  { id: 'u1', name: 'Orieb Alzyot', email: 'orieb@company.sa', mobile: '0551234567', roleId: 'r1', departmentId: 'd1', status: UserStatus.Active, createdAt: at(-300), lastActiveAt: at(0, 9) },
  { id: 'u2', name: 'Sara Al-Qahtani', email: 'sara.q@company.sa', mobile: '0552345678', roleId: 'r2', departmentId: 'd5', status: UserStatus.Active, createdAt: at(-240), lastActiveAt: at(-1) },
  { id: 'u3', name: 'Faisal Al-Harbi', email: 'faisal.h@company.sa', mobile: '0553456789', roleId: 'r3', departmentId: 'd2', status: UserStatus.Active, createdAt: at(-220), lastActiveAt: at(-2) },
  { id: 'u4', name: 'Noura Al-Otaibi', email: 'noura.o@company.sa', mobile: '0554567890', roleId: 'r3', departmentId: 'd3', status: UserStatus.Active, createdAt: at(-200), lastActiveAt: at(-1) },
  { id: 'u5', name: 'Khalid Al-Dosari', email: 'khalid.d@company.sa', mobile: '0555678901', roleId: 'r4', departmentId: 'd1', status: UserStatus.Active, createdAt: at(-180), lastActiveAt: at(-3) },
  { id: 'u6', name: 'Reem Al-Shehri', email: 'reem.s@company.sa', mobile: '0556789012', roleId: 'r2', departmentId: 'd4', status: UserStatus.Active, createdAt: at(-150), lastActiveAt: at(-5) },
  { id: 'u7', name: 'Omar Al-Ghamdi', email: 'omar.g@company.sa', mobile: '0557890123', roleId: 'r2', departmentId: 'd5', status: UserStatus.Inactive, createdAt: at(-140) },
  { id: 'u8', name: 'Lama Al-Zahrani', email: 'lama.z@company.sa', mobile: '0558901234', roleId: 'r3', departmentId: 'd2', status: UserStatus.Invited, createdAt: at(-4) },
  { id: 'u9', name: 'Abdullah Al-Mutairi', email: 'abdullah.m@company.sa', mobile: '0559012345', roleId: 'r4', departmentId: 'd3', status: UserStatus.Active, createdAt: at(-120), lastActiveAt: at(-8) },
];

interface SeedRow {
  name: string;
  type: ContractType;
  creator: string;
  dept: string;
  created: number;
  status: ContractStatus;
  expiry: number;
  signers: [string, RecipientKind][];
  done: number;
  reason?: string;
}

const rows: SeedRow[] = [
  { name: 'Supply Agreement 2027', type: ContractType.Supply, creator: 'u2', dept: 'd5', created: -2, status: ContractStatus.Pending, expiry: 365, signers: [['Al-Noor Trading Co.', RecipientKind.Entity], ['Khalid Al-Dosari', RecipientKind.Individual]], done: 0 },
  { name: 'Office Lease Renewal – Olaya Tower', type: ContractType.Lease, creator: 'u1', dept: 'd1', created: -5, status: ContractStatus.PartiallySigned, expiry: 730, signers: [['Riyadh Real Estate Co.', RecipientKind.Entity], ['Khalid Al-Dosari', RecipientKind.Individual]], done: 1 },
  { name: 'Employment Offer – Senior Accountant', type: ContractType.Employment, creator: 'u6', dept: 'd4', created: -9, status: ContractStatus.Active, expiry: 25, signers: [['Mohammed Al-Saleh', RecipientKind.Individual], ['Khalid Al-Dosari', RecipientKind.Individual]], done: 2 },
  { name: 'Mutual NDA – Project Falcon', type: ContractType.Nda, creator: 'u1', dept: 'd2', created: -1, status: ContractStatus.Pending, expiry: 180, signers: [['Gulf Data Systems', RecipientKind.Entity]], done: 0 },
  { name: 'IT Support Services 2027', type: ContractType.Services, creator: 'u2', dept: 'd5', created: -14, status: ContractStatus.Rejected, expiry: 365, signers: [['TechServe Arabia', RecipientKind.Entity]], done: 0, reason: 'Payment terms do not match the purchase order.' },
  { name: 'Distribution Agreement – Eastern Region', type: ContractType.Sales, creator: 'u7', dept: 'd6', created: -40, status: ContractStatus.Expired, expiry: -3, signers: [['Dammam Distributors', RecipientKind.Entity]], done: 0 },
  { name: 'Cleaning Services – HQ', type: ContractType.Services, creator: 'u2', dept: 'd5', created: -20, status: ContractStatus.Cancelled, expiry: 365, signers: [['Sparkle Facility Mgmt', RecipientKind.Entity]], done: 0, reason: 'Replaced by the new facility management tender.' },
  { name: 'Warehouse Lease – Jeddah', type: ContractType.Lease, creator: 'u1', dept: 'd1', created: -60, status: ContractStatus.Active, expiry: 300, signers: [['Red Sea Logistics', RecipientKind.Entity], ['Khalid Al-Dosari', RecipientKind.Individual]], done: 2 },
  { name: 'Consultancy Agreement – ERP', type: ContractType.Services, creator: 'u1', dept: 'd3', created: -3, status: ContractStatus.Draft, expiry: 200, signers: [['Vision Consulting', RecipientKind.Entity]], done: 0 },
  { name: 'Employment Offer – HR Specialist', type: ContractType.Employment, creator: 'u6', dept: 'd4', created: -6, status: ContractStatus.NoResponse, expiry: 365, signers: [['Hind Al-Rashid', RecipientKind.Individual]], done: 0 },
  { name: 'Raw Materials Supply – Q1', type: ContractType.Supply, creator: 'u2', dept: 'd5', created: -4, status: ContractStatus.Pending, expiry: 90, signers: [['National Steel Co.', RecipientKind.Entity], ['Abdullah Al-Mutairi', RecipientKind.Individual]], done: 0 },
  { name: 'Software License – Analytics', type: ContractType.Services, creator: 'u1', dept: 'd3', created: -90, status: ContractStatus.Closed, expiry: -10, signers: [['DataViz Ltd.', RecipientKind.Entity]], done: 1 },
  { name: 'Vehicle Fleet Lease', type: ContractType.Lease, creator: 'u2', dept: 'd5', created: -12, status: ContractStatus.Active, expiry: 18, signers: [['Al-Jazira Auto Leasing', RecipientKind.Entity]], done: 1 },
  { name: 'Marketing Agency Retainer', type: ContractType.Services, creator: 'u1', dept: 'd1', created: -1, status: ContractStatus.Draft, expiry: 365, signers: [], done: 0 },
  { name: 'Mutual NDA – Partner Onboarding', type: ContractType.Nda, creator: 'u3', dept: 'd2', created: -7, status: ContractStatus.PartiallySigned, expiry: 365, signers: [['Horizon Ventures', RecipientKind.Entity], ['Faisal Al-Harbi', RecipientKind.Individual]], done: 1 },
  { name: 'Catering Services – Ramadan', type: ContractType.Services, creator: 'u6', dept: 'd4', created: -2, status: ContractStatus.Pending, expiry: 45, signers: [['Delights Catering', RecipientKind.Entity]], done: 0 },
];

let seq = 0;
const nextId = (prefix: string): string => `${prefix}${++seq}`;

function history(row: SeedRow, creatorName: string, recipients: Recipient[]): HistoryEntry[] {
  const list: HistoryEntry[] = [{ id: nextId('h'), at: at(row.created, 9), actor: creatorName, action: HistoryAction.Created }];
  if (row.status === ContractStatus.Draft) return list;
  list.push({ id: nextId('h'), at: at(row.created, 10), actor: creatorName, action: HistoryAction.Sent });
  recipients.forEach((r, i) => {
    if (r.state === RecipientState.Done) {
      list.push({ id: nextId('h'), at: at(row.created + i + 1, 9), actor: r.name, action: HistoryAction.Viewed });
      list.push({ id: nextId('h'), at: r.actedAt ?? at(row.created + i + 1), actor: r.name, action: r.role === RecipientRole.Approver ? HistoryAction.Approved : HistoryAction.Signed });
    }
    if (r.state === RecipientState.Rejected) {
      list.push({ id: nextId('h'), at: r.actedAt ?? at(row.created + 1), actor: r.name, action: HistoryAction.Rejected, note: row.reason });
    }
  });
  if (row.status === ContractStatus.Cancelled) list.push({ id: nextId('h'), at: at(row.created + 2), actor: creatorName, action: HistoryAction.Cancelled, note: row.reason });
  if (row.status === ContractStatus.Pending || row.status === ContractStatus.NoResponse) list.push({ id: nextId('h'), at: at(row.created + 1, 8), actor: 'System', action: HistoryAction.Reminded });
  if (row.status === ContractStatus.Closed) list.push({ id: nextId('h'), at: at(row.expiry, 8), actor: 'System', action: HistoryAction.Closed });
  return list.sort((a, b) => b.at.localeCompare(a.at));
}

function recipientsFor(row: SeedRow): Recipient[] {
  const list: Recipient[] = [];
  const waitsOnMe = row.status === ContractStatus.Pending && row.signers.length > 1;
  if (waitsOnMe) {
    list.push({ id: nextId('p'), kind: RecipientKind.Individual, name: 'Orieb Alzyot', idNumber: '1012345678', email: 'orieb@company.sa', mobile: '0551234567', role: RecipientRole.Approver, state: RecipientState.Current });
  } else if (row.status !== ContractStatus.Draft && row.signers.length > 1) {
    list.push({ id: nextId('p'), kind: RecipientKind.Individual, name: 'Faisal Al-Harbi', idNumber: '1029384756', email: 'faisal.h@company.sa', mobile: '0553456789', role: RecipientRole.Approver, state: RecipientState.Done, actedAt: at(row.created, 14) });
  }
  row.signers.forEach(([name, kind], i) => {
    const isDone = i < row.done;
    let state = RecipientState.Waiting;
    if (isDone) state = RecipientState.Done;
    else if (!waitsOnMe && i === row.done && [ContractStatus.Pending, ContractStatus.PartiallySigned, ContractStatus.NoResponse].includes(row.status)) state = RecipientState.Current;
    else if (i === row.done && row.status === ContractStatus.Rejected) state = RecipientState.Rejected;
    list.push({
      id: nextId('p'),
      kind,
      name,
      idNumber: kind === RecipientKind.Entity ? `70${String(10_000_000 + i * 7919 + row.created * -31).slice(0, 8)}` : `10${String(30_000_000 + i * 104_729).slice(0, 8)}`,
      email: `${name.toLowerCase().replace(/[^a-z]+/g, '.').replace(/^\.|\.$/g, '')}@example.sa`,
      mobile: `05${String(40_000_000 + i * 1_234_567).slice(0, 8)}`,
      role: RecipientRole.Signer,
      state,
      actedAt: isDone || state === RecipientState.Rejected ? at(row.created + i + 1, 13) : undefined,
    });
  });
  if (row.status !== ContractStatus.Draft) {
    list.push({ id: nextId('p'), kind: RecipientKind.Individual, name: 'Noura Al-Otaibi', idNumber: '1098765432', email: 'noura.o@company.sa', mobile: '0554567890', role: RecipientRole.Copy, state: row.status === ContractStatus.Active ? RecipientState.Done : RecipientState.Waiting });
  }
  return list;
}

function contractFrom(row: SeedRow, index: number): Contract {
  const creator = users.find(u => u.id === row.creator);
  const recipients = recipientsFor(row);
  return {
    id: `c${index + 1}`,
    reference: `CN${(1_792_501_120 - index * 187).toString()}`,
    fileName: row.name,
    type: row.type,
    category: row.signers.filter(s => s[1] === RecipientKind.Entity).length > 1 ? OwnerCategory.Multi : OwnerCategory.Single,
    creatorId: row.creator,
    departmentId: row.dept,
    createdAt: at(row.created, 9),
    updatedAt: at(row.created + 1, 11),
    startDate: dateOnly(row.created),
    expiryDate: dateOnly(row.expiry),
    status: row.status,
    notes: '',
    signMethod: index % 3 === 0 ? SignMethod.Otp : SignMethod.Nafath,
    signingOrder: index % 2 === 0 ? SigningOrder.Sequential : SigningOrder.Parallel,
    recipients,
    documents: [
      { id: nextId('f'), name: `${row.name}.pdf`, kind: DocumentKind.Main, pages: 6 + (index % 9), sizeKb: 320 + index * 41 },
      ...(index % 2 === 0 ? [{ id: nextId('f'), name: 'Commercial Registration.pdf', kind: DocumentKind.Attachment, pages: 2, sizeKb: 210 }] : []),
    ],
    expiryReminder: { enabled: index % 2 === 0, method: ReminderMethod.Email, daysBefore: 30, repeatEveryDays: 7 },
    approvalReminder: { enabled: index % 3 !== 1, method: ReminderMethod.InApp, afterHours: 48 },
    promissoryNote: { enabled: row.type === ContractType.Lease, amount: row.type === ContractType.Lease ? 250_000 : 0, dueDate: dateOnly(row.expiry) },
    history: history(row, creator?.name ?? 'System', recipients),
    reason: row.reason,
  };
}

export function createSeed(): PortalData {
  seq = 0;
  return {
    contracts: rows.map(contractFrom),
    users: users.map(u => ({ ...u })),
    roles: roles.map(r => ({ ...r, permissions: [...r.permissions] })),
    departments: departments.map(d => ({ ...d })),
  };
}
