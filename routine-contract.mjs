// Firestore routine synchronization contract v1; no SDK or side effects.
export class SyncConflict extends Error {
  constructor(code) { super(code); this.name = 'SyncConflict'; this.code = code; }
}
const must = (value, code = 'invalid-record') => { if (!value) throw new SyncConflict(code); };
const key = (s, n = 80) => {
  must(typeof s === 'string' && s.length > 0 && s.length <= n && /^[a-zA-Z0-9_-]+$/.test(s) && !/^__.*__$/.test(s));
  return s;
};
const label = (s, optional = false) => {
  must(typeof s === 'string' && s.length <= 500 && !/[\u0000\r\n]/.test(s));
  const result = s.replace(/^[\x00-\x20]+|[\x00-\x20]+$/g, ''); // java.lang.String.trim
  must(optional || result.length > 0);
  return result;
};
const int = (n, low = 0, high = Number.MAX_SAFE_INTEGER) => { must(Number.isSafeInteger(n) && n >= low && n <= high); return n; };
const day = s => {
  must(typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s));
  const ms = Date.parse(s + 'T00:00:00Z');
  must(Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === s && s >= '1970-01-01' && s <= '9998-12-31');
  return s;
};
const steps = list => {
  must(Array.isArray(list) && list.length <= 40);
  const items = list.map(x => ({ id: key(x?.id), title: label(x?.title) }));
  must(new Set(items.map(x => x.id)).size === items.length);
  return items;
};
const kinds = { once: 1, daily: 366, weekly: 52, monthly: 12 };
const schedule = raw => {
  if (raw === null) return null;
  must(raw && Object.hasOwn(kinds, raw.kind));
  must(typeof raw.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(raw.time));
  must(typeof raw.zone === 'string' && raw.zone.length <= 100 && /^[A-Za-z0-9_+/-]+$/.test(raw.zone));
  try { new Intl.DateTimeFormat('en', { timeZone: raw.zone }); } catch { throw new SyncConflict('invalid-zone'); }
  return { kind: raw.kind, date: day(raw.date), time: raw.time, zone: raw.zone, every: int(raw.every, 1, kinds[raw.kind]), weekdays: int(raw.weekdays, 0, 127) };
};
const refs = o => ({ projectRef: label(o.projectRef ?? '', true), actionRef: o.actionRef ? key(o.actionRef) : '' });
function version(o) { must(o && (o.v === undefined || o.v === 1), 'unsupported-schema'); }
export function definitionRecord(o) {
  version(o);
  const sc = schedule(o.schedule);
  const checklist = steps(o.steps);
  must(typeof o.archived === 'boolean' && (sc?.kind === 'once' ? checklist.length === 0 : checklist.length > 0));
  const cursor = int(o.cursor, -86400000);
  must(cursor % 86400000 === 0 && (sc !== null || cursor === 0));
  return { id: key(o.id), title: label(o.title), ...refs(o), schedule: sc, steps: checklist, generation: int(o.generation, 1, 2147483647), cursor, archived: o.archived };
}
const rank = { active: 0, missed: 1, incomplete: 2, cancelled: 3, completed: 4 };
export function occurrenceRecord(o) {
  version(o);
  const checklist = steps(o.steps);
  must(typeof o.routine === 'boolean' && (o.routine ? checklist.length > 0 : checklist.length === 0));
  must(Object.hasOwn(rank, o.status) && Array.isArray(o.checked));
  const checkedSet = new Set(o.checked);
  const checked = checklist.map(s => s.id).filter(k => checkedSet.has(k));
  must(checked.length === checkedSet.size && checked.length === o.checked.length);
  const id = key(o.id, 150), definitionId = key(o.definitionId);
  must(id.startsWith(definitionId + '_'));
  const suffix = id.slice(definitionId.length + 1);
  const scheduled = /^([1-9]\d*)_(\d{8})T([01]\d|2[0-3])[0-5]\d$/.exec(suffix);
  const localDate = day(o.localDate), dueAt = int(o.dueAt);
  must(scheduled ? scheduled[2] === localDate.replaceAll('-', '') && +scheduled[1] <= 2147483647 : o.routine && /^manual_[A-Za-z0-9-]+$/.test(suffix));
  must(o.status !== 'completed' || checked.length === checklist.length);
  must(o.status !== 'active' || !o.routine || checked.length !== checklist.length);
  const closedAt = o.status === 'active' ? 0 : int(o.closedAt, dueAt);
  return { id, definitionId, title: label(o.title), ...refs(o), localDate, dueAt, routine: o.routine, status: o.status, steps: checklist, checked, ...(o.status === 'active' ? {} : { closedAt }) };
}
const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
const revision = current => current == null ? 0 : int(current.rev, 1);
export function definitionWrite(current, proposal, expectedRev) {
  const b = definitionRecord(proposal);
  const rev = revision(current);
  int(expectedRev);
  const a = current == null ? null : definitionRecord(current);
  must(!a || a.id === b.id, 'identity-mismatch');
  // Advancing the local cursor is not a user edit and should not spend writes.
  const cursor = a && a.generation === b.generation ? a.cursor : b.cursor;
  const next = { ...b, cursor };
  if (a && same(a, next)) return null;
  must(rev === expectedRev, 'stale-definition');
  if (a) {
    const scheduleChanged = !same(a.schedule, b.schedule);
    must(scheduleChanged ? b.generation > a.generation : b.generation >= a.generation, 'invalid-generation');
    must(!a.archived || b.archived, 'archived-definition');
  }
  return { v: 1, rev: int(rev + 1, 1), ...next };
}
export function occurrenceWrite(current, proposal) {
  const b = occurrenceRecord(proposal), rev = revision(current);
  if (!current) return { v: 1, rev: 1, ...b };
  const a = occurrenceRecord(current);
  const stable = ({ status, checked, closedAt, ...fields }) => fields;
  must(same(stable(a), stable(b)), 'conflicting-occurrence-snapshot');
  const union = new Set([...a.checked, ...b.checked]);
  const checked = a.steps.map(s => s.id).filter(k => union.has(k));
  let status = rank[a.status] >= rank[b.status] ? a.status : b.status;
  if (a.routine && checked.length === a.steps.length) status = 'completed';
  else if (status === 'missed' && checked.length) status = 'incomplete';
  const times = [a,b].filter(x => x.status === status).map(x => x.closedAt);
  const closedAt = times.length ? Math.min(...times) : Math.max(a.closedAt ?? 0,b.closedAt ?? 0,a.dueAt);
  const next = occurrenceRecord({ ...stable(a), status, checked, ...(status === 'active' ? {} : { closedAt }) });
  if (same(a, next)) return null;
  return { v: 1, rev: int(rev + 1, 1), ...next };
}
