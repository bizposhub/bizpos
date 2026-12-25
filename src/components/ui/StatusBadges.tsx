import type { MemberRole, OrderStatus, PaymentStatus } from '../../types/pos';
import { ORDER_STATUS_META, PAYMENT_STATUS_META, ROLE_LABEL } from '../../lib/constants';

export function OrderStatusText({ status }: { status: OrderStatus }) {
  const meta = ORDER_STATUS_META[status];
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full border text-xs font-semibold whitespace-nowrap shrink-0 ${meta.colorClass}`}>
      {meta.label}
    </span>
  );
}

export function PaymentStatusText({ status }: { status: PaymentStatus }) {
  const meta = PAYMENT_STATUS_META[status];
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full border text-xs font-semibold whitespace-nowrap shrink-0 ${meta.colorClass}`}>
      {meta.label}
    </span>
  );
}

export function RoleLabel({ role }: { role: MemberRole }) {
  const cls =
    role === 'owner'
      ? 'text-[#00704A] font-semibold'
      : role === 'kasir'
        ? 'text-[#0E1512] font-medium'
        : 'text-[#52635B] font-medium';
  return <span className={`text-xs whitespace-nowrap ${cls}`}>{ROLE_LABEL[role]}</span>;
}
