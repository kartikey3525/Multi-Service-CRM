import { PartnerOrderDetail } from '../../../../../components/order-detail';

export default async function PartnerOrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <PartnerOrderDetail orderId={id} />;
}
